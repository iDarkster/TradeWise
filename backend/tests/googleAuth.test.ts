import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import type { TokenPayload } from "google-auth-library";
import { app } from "../src/app.js";
import { getConfig, resetConfig, setConfig } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import {
  resetGoogleReplayCaches,
  resetGoogleTokenVerifier,
  setGoogleTokenVerifier,
} from "../src/services/googleAuth.service.js";
import {
  clearRateLimits,
  createUserDirect,
  registrationPayload,
  removeTrackedUsers,
  trackUserId,
  VALID_PASSWORD,
} from "./helpers/testData.js";

const TEST_GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";

function mockGooglePayload(
  overrides: Partial<TokenPayload> & { nonce: string },
): TokenPayload {
  return {
    iss: "https://accounts.google.com",
    aud: TEST_GOOGLE_CLIENT_ID,
    sub: `google-sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    email: `guser-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`,
    email_verified: true,
    name: "Google Test User",
    picture: "https://lh3.googleusercontent.com/a/avatar",
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides,
  };
}

async function trackByEmail(email: string): Promise<string | null> {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true },
  });
  if (user) {
    trackUserId(user.id);
    return user.id;
  }
  return null;
}

describe("Google Identity Services Authentication", () => {
  beforeEach(async () => {
    await clearRateLimits();
    resetGoogleReplayCaches();
    resetConfig();
    const baseConfig = getConfig();
    setConfig({
      ...baseConfig,
      googleClientId: TEST_GOOGLE_CLIENT_ID,
    });
  });

  afterEach(() => {
    resetGoogleTokenVerifier();
    resetGoogleReplayCaches();
    resetConfig();
  });

  afterAll(async () => {
    await removeTrackedUsers();
    await prisma.$disconnect();
  });

  async function fetchNonceWithAgent(agent: ReturnType<typeof request.agent>) {
    const res = await agent.get("/api/auth/google/nonce");
    expect(res.status).toBe(200);
    return res.body.data.nonce as string;
  }

  it("authenticates new Google identity, prefills email/name, and atomically creates User, Profile, OAuthAccount, and AuthSession", async () => {
    const agent = request.agent(app);
    const nonce = await fetchNonceWithAgent(agent);
    const sub = `sub-new-${Date.now()}`;
    const email = `new.google.${Date.now()}@example.com`;

    setGoogleTokenVerifier(async () =>
      mockGooglePayload({
        sub,
        email,
        name: "Aarav Mehta",
        nonce,
      }),
    );

    const authRes = await agent
      .post("/api/auth/google")
      .send({ idToken: "valid-google-id-token-12345" });

    expect(authRes.status).toBe(200);
    expect(authRes.body.data.status).toBe("NEEDS_USERNAME");
    expect(authRes.body.data.prefill).toEqual({
      email,
      fullName: "Aarav Mehta",
    });
    const signupToken = authRes.body.data.signupToken as string;
    expect(signupToken).toBeTruthy();

    const chosenUsername = `aarav_${Date.now().toString(36)}`;
    const completeRes = await agent
      .post("/api/auth/google/complete")
      .send({ signupToken, username: chosenUsername });

    expect(completeRes.status).toBe(201);
    expect(completeRes.body.data.status).toBe("AUTHENTICATED");
    expect(completeRes.body.data.user).toMatchObject({
      email,
      username: chosenUsername,
      fullName: "Aarav Mehta",
      role: "USER",
      status: "ACTIVE",
    });
    expect(completeRes.body.data.csrfToken).toBeTruthy();
    expect(completeRes.headers["set-cookie"]).toBeDefined();

    const userId = await trackByEmail(email);
    expect(userId).not.toBeNull();

    const dbUser = await prisma.user.findUnique({
      where: { id: userId! },
      include: { profile: true, oauthAccounts: true, authSessions: true },
    });
    expect(dbUser?.passwordHash).toBeNull();
    expect(dbUser?.oauthAccounts).toHaveLength(1);
    expect(dbUser?.oauthAccounts[0]).toMatchObject({
      provider: "GOOGLE",
      providerAccountId: sub,
      email,
    });
    expect(dbUser?.authSessions).toHaveLength(1);

    // Session & CSRF work on protected endpoints
    const meRes = await agent.get("/api/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(email);

    // Passwordless Google account cannot log in with password
    const pwLoginRes = await request(app)
      .post("/api/auth/login")
      .send({ identifier: email, password: "SomePassword1!" });
    expect(pwLoginRes.status).toBe(401);

    // Passwordless Google account cannot call change-password
    const changePwRes = await agent
      .post("/api/me/password")
      .set("X-CSRF-Token", completeRes.body.data.csrfToken)
      .send({ currentPassword: "SomePassword1!", newPassword: "NewPassword1!" });
    expect(changePwRes.status).toBe(401);
  });

  it("logs in an existing linked Google identity", async () => {
    const agent = request.agent(app);
    const nonce1 = await fetchNonceWithAgent(agent);
    const sub = `sub-existing-${Date.now()}`;
    const email = `existing.google.${Date.now()}@example.com`;
    const username = `exg_${Date.now().toString(36)}`;

    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub, email, nonce: nonce1 }),
    );
    const first = await agent
      .post("/api/auth/google")
      .send({ idToken: "valid-token-123456" });
    await agent
      .post("/api/auth/google/complete")
      .send({ signupToken: first.body.data.signupToken, username });
    await trackByEmail(email);

    // Second login with a fresh agent & fresh nonce
    const agent2 = request.agent(app);
    const nonce2 = await fetchNonceWithAgent(agent2);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub, email, nonce: nonce2 }),
    );

    const loginRes = await agent2
      .post("/api/auth/google")
      .send({ idToken: "valid-token-654321" });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.status).toBe("AUTHENTICATED");
    expect(loginRes.body.data.user.username).toBe(username);
    expect(loginRes.body.data.csrfToken).toBeTruthy();
  });

  it("rejects invalid token/signature, wrong audience, expired token, invalid nonce, and unverified email", async () => {
    const agent = request.agent(app);

    // 1. Invalid token / signature
    let nonce = await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () => {
      throw new Error("Wrong number of segments in token");
    });
    const invalidSig = await agent
      .post("/api/auth/google")
      .send({ idToken: "tampered-invalid-token" });
    expect(invalidSig.status).toBe(401);

    // 2. Wrong audience
    nonce = await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ aud: "other-client-id", nonce }),
    );
    const wrongAud = await agent
      .post("/api/auth/google")
      .send({ idToken: "wrong-aud-token-12345" });
    expect(wrongAud.status).toBe(401);

    // 3. Expired token
    nonce = await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ exp: Math.floor(Date.now() / 1000) - 60, nonce }),
    );
    const expired = await agent
      .post("/api/auth/google")
      .send({ idToken: "expired-token-12345" });
    expect(expired.status).toBe(401);

    // 4. Invalid nonce
    await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ nonce: "wrong-nonce-value" }),
    );
    const badNonce = await agent
      .post("/api/auth/google")
      .send({ idToken: "bad-nonce-token-12345" });
    expect(badNonce.status).toBe(401);

    // 5. Replaying already-consumed nonce cookie fails
    const replay = await agent
      .post("/api/auth/google")
      .send({ idToken: "replay-token-12345" });
    expect(replay.status).toBe(401);

    // 6. Unverified email
    nonce = await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ email_verified: false, nonce }),
    );
    const unverified = await agent
      .post("/api/auth/google")
      .send({ idToken: "unverified-email-token" });
    expect(unverified.status).toBe(401);
  });

  it("handles username collision on Google signup and allows retry with a different username", async () => {
    const existing = await createUserDirect({
      email: `taken.owner.${Date.now()}@example.com`,
      username: `taken_${Date.now().toString(36)}`,
    });
    trackUserId(existing.id);

    const agent = request.agent(app);
    const nonce = await fetchNonceWithAgent(agent);
    const email = `google.retry.${Date.now()}@example.com`;
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: `sub-retry-${Date.now()}`, email, nonce }),
    );

    const authRes = await agent
      .post("/api/auth/google")
      .send({ idToken: "valid-token-retry-123" });
    const signupToken = authRes.body.data.signupToken as string;

    const collisionRes = await agent
      .post("/api/auth/google/complete")
      .send({ signupToken, username: existing.username });
    expect(collisionRes.status).toBe(409);

    const retryRes = await agent
      .post("/api/auth/google/complete")
      .send({ signupToken, username: `free_${Date.now().toString(36)}` });
    expect(retryRes.status).toBe(201);
    await trackByEmail(email);
  });

  it("does not silently link an existing password account with matching email, but allows explicit CSRF-protected linking", async () => {
    const pwPayload = registrationPayload();
    const regRes = await request(app).post("/api/auth/register").send(pwPayload);
    expect(regRes.status).toBe(201);
    await trackByEmail(pwPayload.email);

    // Attempting Google sign-in with matching email must NOT silently link
    const anonAgent = request.agent(app);
    const nonce1 = await fetchNonceWithAgent(anonAgent);
    const googleSub = `sub-link-${Date.now()}`;
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: googleSub, email: pwPayload.email, nonce: nonce1 }),
    );

    const silentAttempt = await anonAgent
      .post("/api/auth/google")
      .send({ idToken: "matching-email-token-123" });
    expect(silentAttempt.status).toBe(409);

    // Password login still works
    const authAgent = request.agent(app);
    const loginRes = await authAgent
      .post("/api/auth/login")
      .send({ identifier: pwPayload.email, password: VALID_PASSWORD });
    expect(loginRes.status).toBe(200);
    const csrfToken = loginRes.body.data.csrfToken as string;

    // Explicit link without CSRF fails with 403
    const nonce2 = await fetchNonceWithAgent(authAgent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: googleSub, email: pwPayload.email, nonce: nonce2 }),
    );
    const noCsrfRes = await authAgent
      .post("/api/auth/google/link")
      .send({ idToken: "link-token-no-csrf-123" });
    expect(noCsrfRes.status).toBe(403);

    // Explicit link WITH CSRF succeeds
    const nonce3 = await fetchNonceWithAgent(authAgent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: googleSub, email: pwPayload.email, nonce: nonce3 }),
    );
    const linkRes = await authAgent
      .post("/api/auth/google/link")
      .set("X-CSRF-Token", csrfToken)
      .send({ idToken: "link-token-with-csrf-123" });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.data.linked).toEqual({
      provider: "GOOGLE",
      email: pwPayload.email,
    });

    // Now Google sign-in logs into that linked account
    const nonce4 = await fetchNonceWithAgent(anonAgent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: googleSub, email: pwPayload.email, nonce: nonce4 }),
    );
    const googleLoginRes = await anonAgent
      .post("/api/auth/google")
      .send({ idToken: "linked-login-token-123" });
    expect(googleLoginRes.status).toBe(200);
    expect(googleLoginRes.body.data.status).toBe("AUTHENTICATED");
    expect(googleLoginRes.body.data.user.email).toBe(pwPayload.email);
  });

  it("rejects suspended and deleted Google-linked accounts", async () => {
    const suspendedUser = await createUserDirect({
      email: `susp.g.${Date.now()}@example.com`,
      username: `suspg_${Date.now().toString(36)}`,
      isActive: false,
    });
    trackUserId(suspendedUser.id);
    const suspSub = `sub-susp-${Date.now()}`;
    await prisma.oAuthAccount.create({
      data: {
        userId: suspendedUser.id,
        provider: "GOOGLE",
        providerAccountId: suspSub,
        email: suspendedUser.email,
      },
    });

    const agent = request.agent(app);
    let nonce = await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: suspSub, email: suspendedUser.email, nonce }),
    );
    const suspRes = await agent
      .post("/api/auth/google")
      .send({ idToken: "suspended-google-token" });
    expect(suspRes.status).toBe(401);

    const deletedUser = await createUserDirect({
      email: `del.g.${Date.now()}@example.com`,
      username: `delg_${Date.now().toString(36)}`,
      deletedAt: new Date(),
    });
    trackUserId(deletedUser.id);
    const delSub = `sub-del-${Date.now()}`;
    await prisma.oAuthAccount.create({
      data: {
        userId: deletedUser.id,
        provider: "GOOGLE",
        providerAccountId: delSub,
        email: deletedUser.email,
      },
    });

    nonce = await fetchNonceWithAgent(agent);
    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub: delSub, email: deletedUser.email, nonce }),
    );
    const delRes = await agent
      .post("/api/auth/google")
      .send({ idToken: "deleted-google-token" });
    expect(delRes.status).toBe(401);
  });

  it("prevents duplicate Google identity creation under concurrent signup race conditions", async () => {
    const agent = request.agent(app);
    const nonce = await fetchNonceWithAgent(agent);
    const sub = `sub-race-${Date.now()}`;
    const email = `race.g.${Date.now()}@example.com`;

    setGoogleTokenVerifier(async () =>
      mockGooglePayload({ sub, email, nonce }),
    );
    const authRes = await agent
      .post("/api/auth/google")
      .send({ idToken: "race-google-token-123" });
    const signupToken = authRes.body.data.signupToken as string;

    const [r1, r2] = await Promise.all([
      agent.post("/api/auth/google/complete").send({
        signupToken,
        username: `race1_${Date.now().toString(36)}`,
      }),
      agent.post("/api/auth/google/complete").send({
        signupToken,
        username: `race2_${Date.now().toString(36)}`,
      }),
    ]);

    await trackByEmail(email);

    const statuses = [r1.status, r2.status].sort();
    expect(statuses[0]).toBe(201);
    expect([401, 409]).toContain(statuses[1]);

    const accounts = await prisma.oAuthAccount.findMany({
      where: { provider: "GOOGLE", providerAccountId: sub },
    });
    expect(accounts).toHaveLength(1);
  });
});
