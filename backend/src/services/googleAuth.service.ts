import crypto from "node:crypto";
import { OAuth2Client, type TokenPayload } from "google-auth-library";
import { getConfig } from "../config/env.js";
import { AuthProvider, Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import {
  ApiError,
  ConflictError,
  ErrorCode,
  RateLimitError,
  UnauthorizedError,
} from "../utils/apiError.js";
import { toAccountView, type AccountView } from "./auth.service.js";
import {
  hashIdentifier,
  isBlocked,
  LOGIN_IP_POLICY,
  RateLimitIdentifierType,
  RateLimitScope,
  recordAttempt,
  REGISTRATION_EMAIL_POLICY,
  REGISTRATION_IP_POLICY,
} from "./rateLimit.service.js";
import { recordSecurityEvent, SecurityEventType } from "./securityAudit.service.js";
import { createSession } from "./session.service.js";

/**
 * Google Identity Services (OpenID Connect) authentication and account linking.
 *
 * Security properties:
 * - Verifies Google ID tokens server-side (signature, issuer, audience, expiry, nonce).
 * - Requires email_verified === true.
 * - Identifies Google accounts by stable (provider, sub), never by email alone.
 * - Never silently links existing password accounts by matching email.
 * - Protects against replay with single-use signed nonces and signup tokens.
 */

export const GOOGLE_NONCE_COOKIE_NAME = "tw_google_nonce";
const NONCE_TTL_MS = 5 * 60 * 1000;
const SIGNUP_TOKEN_TTL_MS = 10 * 60 * 1000;
const MAX_REPLAY_CACHE_SIZE = 10_000;

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
}

export type GoogleTokenVerifier = (
  idToken: string,
  audience: string,
) => Promise<TokenPayload | undefined>;

const oauthClient = new OAuth2Client();

const defaultVerifier: GoogleTokenVerifier = async (idToken, audience) => {
  const ticket = await oauthClient.verifyIdToken({
    idToken,
    audience,
  });
  return ticket.getPayload();
};

let activeVerifier: GoogleTokenVerifier = defaultVerifier;

/** Replaces the Google ID token verifier. Intended for automated tests. */
export function setGoogleTokenVerifier(verifier: GoogleTokenVerifier): void {
  activeVerifier = verifier;
}

/** Restores the default google-auth-library verifier. */
export function resetGoogleTokenVerifier(): void {
  activeVerifier = defaultVerifier;
}

const usedNonceJtis = new Map<string, number>();
const usedSignupJtis = new Map<string, number>();

function pruneReplayCache(cache: Map<string, number>, nowMs: number): void {
  if (cache.size === 0) return;
  for (const [key, exp] of cache.entries()) {
    if (exp <= nowMs) {
      cache.delete(key);
    }
  }
  while (cache.size > MAX_REPLAY_CACHE_SIZE) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

export function resetGoogleReplayCaches(): void {
  usedNonceJtis.clear();
  usedSignupJtis.clear();
}

function signPayload(purpose: string, payload: object): string {
  const secret = getConfig().sessionSecret;
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", `${purpose}:${secret}`)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifySignedPayload<T>(purpose: string, token: string): T | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const secret = getConfig().sessionSecret;
  const expectedSig = crypto
    .createHmac("sha256", `${purpose}:${secret}`)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    return JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

interface NonceCookiePayload {
  nonce: string;
  jti: string;
  exp: number;
}

export function issueGoogleNonce(): {
  nonce: string;
  signedCookieValue: string;
  maxAgeMs: number;
} {
  if (!getConfig().googleClientId) {
    throw new ApiError(
      503,
      ErrorCode.SERVICE_UNAVAILABLE,
      "Google authentication is not configured.",
    );
  }

  const nonce = crypto.randomBytes(32).toString("base64url");
  const jti = crypto.randomBytes(16).toString("hex");
  const payload: NonceCookiePayload = {
    nonce,
    jti,
    exp: Date.now() + NONCE_TTL_MS,
  };

  return {
    nonce,
    signedCookieValue: signPayload("google-nonce", payload),
    maxAgeMs: NONCE_TTL_MS,
  };
}

export function consumeGoogleNonceCookie(cookieValue: string | undefined): string {
  if (!cookieValue) {
    throw new UnauthorizedError(
      "Missing Google authentication nonce. Please try again.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  const parsed = verifySignedPayload<NonceCookiePayload>("google-nonce", cookieValue);
  const now = Date.now();
  pruneReplayCache(usedNonceJtis, now);

  if (
    !parsed ||
    typeof parsed.nonce !== "string" ||
    typeof parsed.jti !== "string" ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= now ||
    usedNonceJtis.has(parsed.jti)
  ) {
    throw new UnauthorizedError(
      "Expired or invalid Google authentication nonce. Please try again.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  usedNonceJtis.set(parsed.jti, parsed.exp);
  return parsed.nonce;
}

interface GoogleSignupTokenPayload extends VerifiedGoogleIdentity {
  jti: string;
  exp: number;
}

function issueGoogleSignupToken(identity: VerifiedGoogleIdentity): string {
  const payload: GoogleSignupTokenPayload = {
    ...identity,
    jti: crypto.randomBytes(16).toString("hex"),
    exp: Date.now() + SIGNUP_TOKEN_TTL_MS,
  };
  return signPayload("google-signup", payload);
}

function verifyGoogleSignupToken(token: string): GoogleSignupTokenPayload {
  const parsed = verifySignedPayload<GoogleSignupTokenPayload>("google-signup", token);
  const now = Date.now();
  pruneReplayCache(usedSignupJtis, now);

  if (
    !parsed ||
    typeof parsed.sub !== "string" ||
    typeof parsed.email !== "string" ||
    typeof parsed.jti !== "string" ||
    typeof parsed.exp !== "number" ||
    parsed.exp <= now ||
    usedSignupJtis.has(parsed.jti)
  ) {
    throw new UnauthorizedError(
      "Your Google sign-up session expired. Please continue with Google again.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  return parsed;
}

export async function verifyGoogleIdToken(
  idToken: string,
  expectedNonce: string,
): Promise<VerifiedGoogleIdentity> {
  const clientId = getConfig().googleClientId;
  if (!clientId) {
    throw new ApiError(
      503,
      ErrorCode.SERVICE_UNAVAILABLE,
      "Google authentication is not configured.",
    );
  }

  let payload: TokenPayload | undefined;
  try {
    payload = await activeVerifier(idToken, clientId);
  } catch {
    throw new UnauthorizedError(
      "Invalid Google ID token.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  if (!payload) {
    throw new UnauthorizedError(
      "Invalid Google ID token.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  const validIssuer =
    payload.iss === "accounts.google.com" ||
    payload.iss === "https://accounts.google.com";
  if (!validIssuer) {
    throw new UnauthorizedError(
      "Invalid Google token issuer.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  if (payload.aud !== clientId) {
    throw new UnauthorizedError(
      "Google token audience mismatch.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) {
    throw new UnauthorizedError(
      "Google token has expired.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  if (
    typeof payload.nonce !== "string" ||
    !timingSafeEqualString(payload.nonce, expectedNonce)
  ) {
    throw new UnauthorizedError(
      "Invalid Google token nonce.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  if (payload.email_verified !== true) {
    throw new UnauthorizedError(
      "Your Google account email must be verified.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const email =
    typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";

  if (!sub || !email) {
    throw new UnauthorizedError(
      "Google token is missing required identity claims.",
      ErrorCode.INVALID_CREDENTIALS,
    );
  }

  const rawName = typeof payload.name === "string" ? payload.name.trim() : "";
  const fullName = rawName.length > 0 ? rawName.slice(0, 100) : email.split("@")[0]!;
  const avatarUrl =
    typeof payload.picture === "string" && payload.picture.startsWith("https://")
      ? payload.picture
      : null;

  return { sub, email, fullName, avatarUrl };
}

export interface GoogleAuthContext {
  ip: string;
  userAgent?: string | null | undefined;
}

export type GoogleAuthResult =
  | {
      status: "AUTHENTICATED";
      user: AccountView;
      rawToken: string;
      csrfToken: string;
    }
  | {
      status: "NEEDS_USERNAME";
      signupToken: string;
      prefill: {
        email: string;
        fullName: string;
      };
    };

export async function authenticateWithGoogle(
  input: { idToken: string; expectedNonce: string },
  context: GoogleAuthContext,
): Promise<GoogleAuthResult> {
  const ipBucket = await isBlocked(
    RateLimitScope.LOGIN,
    RateLimitIdentifierType.IP,
    context.ip,
  );

  if (ipBucket.blocked) {
    throw new RateLimitError(
      "Too many authentication attempts. Please try again later.",
      ipBucket.blockedUntil
        ? {
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((ipBucket.blockedUntil.getTime() - Date.now()) / 1000),
            ),
          }
        : undefined,
    );
  }

  let verified: VerifiedGoogleIdentity;
  try {
    verified = await verifyGoogleIdToken(input.idToken, input.expectedNonce);
  } catch (err) {
    await recordAttempt(
      RateLimitScope.LOGIN,
      RateLimitIdentifierType.IP,
      context.ip,
      LOGIN_IP_POLICY,
    );
    await recordSecurityEvent({
      userId: null,
      sessionId: null,
      eventType: SecurityEventType.SUSPICIOUS_ACTIVITY,
      metadata: {
        method: "google",
        ipHash: hashIdentifier(
          RateLimitScope.LOGIN,
          RateLimitIdentifierType.IP,
          context.ip,
        ),
        reason: err instanceof Error ? err.message : "GOOGLE_TOKEN_INVALID",
      },
    });
    throw err;
  }

  const linkedAccount = await prisma.oAuthAccount.findUnique({
    where: {
      provider_providerAccountId: {
        provider: AuthProvider.GOOGLE,
        providerAccountId: verified.sub,
      },
    },
    include: {
      user: {
        include: { profile: true },
      },
    },
  });

  if (linkedAccount) {
    const user = linkedAccount.user;
    if (!user.isActive || user.deletedAt !== null) {
      await recordAttempt(
        RateLimitScope.LOGIN,
        RateLimitIdentifierType.IP,
        context.ip,
        LOGIN_IP_POLICY,
      );
      await recordSecurityEvent({
        userId: user.id,
        sessionId: null,
        eventType: SecurityEventType.LOGIN_FAILED,
        metadata: {
          method: "google",
          reason: !user.isActive ? "ACCOUNT_SUSPENDED" : "ACCOUNT_DELETED",
        },
      });
      throw new UnauthorizedError(
        "This account is suspended or closed.",
        ErrorCode.INVALID_CREDENTIALS,
      );
    }

    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const session = await createSession({
        userId: user.id,
        userAgent: context.userAgent,
        db: tx,
      });

      const updated = await tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now, lastActivityAt: now },
        include: { profile: true },
      });

      return { session, updated };
    });

    return {
      status: "AUTHENTICATED",
      user: toAccountView(created.updated),
      rawToken: created.session.rawToken,
      csrfToken: created.session.csrfToken,
    };
  }

  // Never silently link an existing password account by email alone.
  const existingEmailUser = await prisma.user.findUnique({
    where: { email: verified.email },
    select: { id: true },
  });

  if (existingEmailUser) {
    await recordSecurityEvent({
      userId: existingEmailUser.id,
      sessionId: null,
      eventType: SecurityEventType.LOGIN_FAILED,
      metadata: {
        method: "google",
        reason: "EMAIL_EXISTS_WITHOUT_GOOGLE_LINK",
      },
    });
    throw new ConflictError(
      "An account with this email already exists. Log in with your password and link Google from your profile settings.",
    );
  }

  const signupToken = issueGoogleSignupToken(verified);

  return {
    status: "NEEDS_USERNAME",
    signupToken,
    prefill: {
      email: verified.email,
      fullName: verified.fullName,
    },
  };
}

export async function completeGoogleSignup(
  input: {
    signupToken: string;
    username: string;
    fullName?: string | undefined;
  },
  context: GoogleAuthContext,
): Promise<{ user: AccountView; rawToken: string; csrfToken: string }> {
  const tokenPayload = verifyGoogleSignupToken(input.signupToken);

  const [ipBucket, emailBucket] = await Promise.all([
    isBlocked(RateLimitScope.REGISTRATION, RateLimitIdentifierType.IP, context.ip),
    isBlocked(
      RateLimitScope.REGISTRATION,
      RateLimitIdentifierType.EMAIL,
      tokenPayload.email,
    ),
  ]);

  if (ipBucket.blocked || emailBucket.blocked) {
    const blockedUntil = ipBucket.blockedUntil ?? emailBucket.blockedUntil;
    throw new RateLimitError(
      "Too many registration attempts. Please try again later.",
      blockedUntil
        ? {
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((blockedUntil.getTime() - Date.now()) / 1000),
            ),
          }
        : undefined,
    );
  }

  const username = input.username.trim().toLowerCase();
  const fullName =
    input.fullName && input.fullName.trim().length > 0
      ? input.fullName.trim()
      : tokenPayload.fullName;

  try {
    const now = new Date();
    const created = await prisma.$transaction(async (tx) => {
      const existingOAuth = await tx.oAuthAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: AuthProvider.GOOGLE,
            providerAccountId: tokenPayload.sub,
          },
        },
        select: { id: true },
      });

      if (existingOAuth) {
        throw new ConflictError("This Google account is already registered.");
      }

      const existingEmail = await tx.user.findUnique({
        where: { email: tokenPayload.email },
        select: { id: true },
      });

      if (existingEmail) {
        throw new ConflictError(
          "An account with this email already exists. Log in with your password and link Google from your profile settings.",
        );
      }

      const user = await tx.user.create({
        data: {
          email: tokenPayload.email,
          passwordHash: null,
          role: "USER",
          lastLoginAt: now,
          lastActivityAt: now,
          profile: {
            create: {
              username,
              fullName,
              avatarUrl: tokenPayload.avatarUrl,
            },
          },
          oauthAccounts: {
            create: {
              provider: AuthProvider.GOOGLE,
              providerAccountId: tokenPayload.sub,
              email: tokenPayload.email,
            },
          },
        },
        include: { profile: true },
      });

      const session = await createSession({
        userId: user.id,
        userAgent: context.userAgent,
        db: tx,
      });

      await recordSecurityEvent(
        {
          userId: user.id,
          sessionId: session.session.id,
          eventType: SecurityEventType.USER_REGISTERED,
          metadata: {
            method: "google",
            role: user.role,
          },
        },
        tx,
      );

      return { user, session };
    });

    usedSignupJtis.set(tokenPayload.jti, tokenPayload.exp);
    await recordAttempt(
      RateLimitScope.REGISTRATION,
      RateLimitIdentifierType.IP,
      context.ip,
      REGISTRATION_IP_POLICY,
    );

    return {
      user: toAccountView(created.user),
      rawToken: created.session.rawToken,
      csrfToken: created.session.csrfToken,
    };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      await recordAttempt(
        RateLimitScope.REGISTRATION,
        RateLimitIdentifierType.EMAIL,
        tokenPayload.email,
        REGISTRATION_EMAIL_POLICY,
      );
      const target = (err.meta?.target as string[] | undefined) ?? [];
      if (target.includes("username")) {
        throw new ConflictError("That username is already taken.");
      }
      throw new ConflictError(
        "An account with this email, username, or Google identity already exists.",
      );
    }
    throw err;
  }
}

export async function linkGoogleAccount(input: {
  userId: string;
  sessionId: string;
  idToken: string;
  expectedNonce: string;
}): Promise<{ provider: "GOOGLE"; email: string }> {
  const verified = await verifyGoogleIdToken(input.idToken, input.expectedNonce);

  try {
    await prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: input.userId },
        select: { id: true, isActive: true, deletedAt: true },
      });

      if (!user || !user.isActive || user.deletedAt !== null) {
        throw new UnauthorizedError();
      }

      const existingSub = await tx.oAuthAccount.findUnique({
        where: {
          provider_providerAccountId: {
            provider: AuthProvider.GOOGLE,
            providerAccountId: verified.sub,
          },
        },
        select: { userId: true },
      });

      if (existingSub) {
        if (existingSub.userId === input.userId) {
          throw new ConflictError(
            "This Google account is already linked to your TradeWise account.",
          );
        }
        throw new ConflictError(
          "This Google account is already linked to another TradeWise account.",
        );
      }

      const existingUserLink = await tx.oAuthAccount.findUnique({
        where: {
          userId_provider: {
            userId: input.userId,
            provider: AuthProvider.GOOGLE,
          },
        },
        select: { id: true },
      });

      if (existingUserLink) {
        throw new ConflictError(
          "Your TradeWise account is already linked to a Google account.",
        );
      }

      await tx.oAuthAccount.create({
        data: {
          userId: input.userId,
          provider: AuthProvider.GOOGLE,
          providerAccountId: verified.sub,
          email: verified.email,
        },
      });

      await recordSecurityEvent(
        {
          userId: input.userId,
          sessionId: input.sessionId,
          eventType: SecurityEventType.GOOGLE_ACCOUNT_LINKED,
          metadata: {
            provider: "GOOGLE",
          },
        },
        tx,
      );
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      throw new ConflictError(
        "This Google account or TradeWise account is already linked.",
      );
    }
    throw err;
  }

  return { provider: "GOOGLE", email: verified.email };
}
