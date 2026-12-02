import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "../../../components/ui/Button.js";
import { Input } from "../../../components/ui/Input.js";
import { ApiError } from "../../../lib/api/errors.js";
import type { AccountView } from "../../../types/auth.js";
import { authApi } from "../api/authApi.js";

interface GoogleAccountsId {
  initialize: (options: {
    client_id: string;
    nonce?: string;
    callback: (response: { credential?: string }) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      width?: number;
      text?: "continue_with" | "signin_with" | "signup_with";
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

const GIS_SCRIPT_SRC = "https://accounts.google.com/gsi/client";
const USERNAME_PATTERN = /^[A-Za-z0-9_]{3,20}$/;

function loadGisScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();

  const existing = document.querySelector<HTMLScriptElement>(
    `script[src="${GIS_SCRIPT_SRC}"]`,
  );
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Google Sign-In script.")),
        { once: true },
      );
    });
  }

  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Failed to load Google Sign-In script."));
    document.head.appendChild(script);
  });
}

interface PendingGoogleSignup {
  signupToken: string;
  email: string;
  fullName: string;
}

interface GoogleAuthSectionProps {
  mode: "login" | "register";
  onAuthenticated: (user: AccountView) => void;
  onError: (message: string | null) => void;
}

export function GoogleAuthSection({
  mode,
  onAuthenticated,
  onError,
}: GoogleAuthSectionProps) {
  const clientId = (
    import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
  )?.trim();

  const buttonHostRef = useRef<HTMLDivElement>(null);
  const renderedWidthRef = useRef<number | null>(null);
  const renderedDarkModeRef = useRef<boolean | null>(null);
  const [gisReady, setGisReady] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(() =>
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("data-theme") === "dark"
      : false,
  );
  const [isVerifying, setIsVerifying] = useState(false);
  const [pendingSignup, setPendingSignup] = useState<PendingGoogleSignup | null>(
    null,
  );
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [isCompleting, setIsCompleting] = useState(false);

  const handleGoogleCredential = useCallback(
    async (credential: string) => {
      onError(null);
      setIsVerifying(true);
      try {
        const result = await authApi.googleAuth(credential);
        if (result.status === "AUTHENTICATED") {
          onAuthenticated(result.user);
          return;
        }
        setPendingSignup({
          signupToken: result.signupToken,
          email: result.prefill.email,
          fullName: result.prefill.fullName,
        });
        setFullName(result.prefill.fullName);
        setUsername("");
        setUsernameError(null);
      } catch (err) {
        if (err instanceof ApiError) {
          onError(err.message);
        } else {
          onError("Google authentication failed. Please try again.");
        }
      } finally {
        setIsVerifying(false);
      }
    },
    [onAuthenticated, onError],
  );

  const renderGisButton = useCallback(
    (darkMode: boolean) => {
      const gis = window.google?.accounts?.id;
      const host = buttonHostRef.current;
      if (!gis || !host) return;

      const width = Math.max(200, Math.min(Math.floor(host.clientWidth || 360), 400));
      renderedWidthRef.current = width;
      renderedDarkModeRef.current = darkMode;
      host.innerHTML = "";
      gis.renderButton(host, {
        theme: darkMode ? "filled_black" : "outline",
        size: "large",
        text: mode === "register" ? "signup_with" : "continue_with",
        width,
      });
    },
    [mode],
  );

  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") {
      return;
    }
    const syncTheme = () => {
      setIsDarkMode(document.documentElement.getAttribute("data-theme") === "dark");
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!clientId || pendingSignup) return;

    let cancelled = false;

    async function initGis() {
      try {
        const [nonce] = await Promise.all([
          authApi.getGoogleNonce(),
          loadGisScript(),
        ]);
        if (cancelled) return;

        const gis = window.google?.accounts?.id;
        const host = buttonHostRef.current;
        if (!gis || !host) return;

        gis.initialize({
          client_id: clientId!,
          nonce,
          callback: (resp) => {
            if (resp.credential) {
              void handleGoogleCredential(resp.credential);
            }
          },
        });
        renderGisButton(
          document.documentElement.getAttribute("data-theme") === "dark",
        );
        setGisReady(true);
      } catch {
        if (!cancelled) {
          setGisReady(false);
        }
      }
    }

    void initGis();

    return () => {
      cancelled = true;
    };
  }, [clientId, handleGoogleCredential, pendingSignup, renderGisButton]);

  useEffect(() => {
    if (!gisReady || pendingSignup) return;
    if (renderedDarkModeRef.current === isDarkMode) return;
    renderGisButton(isDarkMode);
  }, [gisReady, isDarkMode, pendingSignup, renderGisButton]);

  useEffect(() => {
    if (!gisReady || pendingSignup || typeof ResizeObserver === "undefined") return;
    const host = buttonHostRef.current;
    if (!host) return;

    const observer = new ResizeObserver(() => {
      const nextWidth = Math.max(200, Math.min(Math.floor(host.clientWidth || 360), 400));
      if (nextWidth !== renderedWidthRef.current) {
        renderGisButton(isDarkMode);
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, [gisReady, isDarkMode, pendingSignup, renderGisButton]);

  const handleCompleteSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSignup) return;

    const trimmedUsername = username.trim();
    if (!USERNAME_PATTERN.test(trimmedUsername)) {
      setUsernameError(
        "Username must be 3-20 characters using only letters, numbers, or underscores.",
      );
      return;
    }

    setUsernameError(null);
    onError(null);
    setIsCompleting(true);

    try {
      const user = await authApi.completeGoogleSignup({
        signupToken: pendingSignup.signupToken,
        username: trimmedUsername,
        fullName: fullName.trim() || pendingSignup.fullName,
      });
      onAuthenticated(user);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "CONFLICT") {
          setUsernameError(err.message);
        } else if (err.code === "INVALID_CREDENTIALS") {
          onError(err.message);
          setPendingSignup(null);
        } else {
          onError(err.message);
        }
      } else {
        onError("Failed to complete Google sign-up. Please try again.");
      }
    } finally {
      setIsCompleting(false);
    }
  };

  if (pendingSignup) {
    return (
      <div
        data-testid="google-complete-signup"
        style={{
          marginTop: "var(--space-4)",
          padding: "var(--space-4)",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--border-subtle)",
          backgroundColor: "var(--bg-surface-raised, rgba(0, 0, 0, 0.02))",
        }}
      >
        <h2
          style={{
            fontSize: "var(--font-size-base)",
            fontWeight: 600,
            margin: "0 0 var(--space-1) 0",
          }}
        >
          Choose your TradeWise username
        </h2>
        <p
          style={{
            fontSize: "var(--font-size-xs)",
            color: "var(--text-secondary)",
            margin: "0 0 var(--space-3) 0",
          }}
        >
          Your Google email is verified. Pick a unique username to finish creating your account.
        </p>

        <form
          onSubmit={handleCompleteSignup}
          style={{ display: "flex", flexDirection: "column", gap: "var(--space-3)" }}
          noValidate
        >
          <Input
            label="Verified Email"
            value={pendingSignup.email}
            disabled
            readOnly
          />
          <Input
            label="Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <Input
            label="Username"
            placeholder="3-20 characters (letters, numbers, _)"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              if (usernameError) setUsernameError(null);
            }}
            error={usernameError ?? undefined}
            required
          />
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => {
                setPendingSignup(null);
                onError(null);
              }}
              disabled={isCompleting}
            >
              Back
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              isLoading={isCompleting}
            >
              Complete Sign Up
            </Button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div style={{ marginTop: "var(--space-4)" }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "var(--space-3)",
          marginBottom: "var(--space-3)",
          color: "var(--text-secondary)",
          fontSize: "var(--font-size-xs)",
        }}
      >
        <div style={{ flex: 1, height: 1, backgroundColor: "var(--border-subtle)" }} />
        <span>or</span>
        <div style={{ flex: 1, height: 1, backgroundColor: "var(--border-subtle)" }} />
      </div>

      {clientId ? (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "var(--space-2)" }}>
          <div
            ref={buttonHostRef}
            data-testid="google-signin-button-host"
            style={{
              width: "100%",
              maxWidth: "100%",
              overflow: "hidden",
              borderRadius: "4px",
              colorScheme: "light",
              display: "flex",
              justifyContent: "center",
              minHeight: 40,
            }}
          />
          {!gisReady && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              fullWidth
              isLoading={isVerifying}
              disabled
            >
              Continue with Google
            </Button>
          )}
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="lg"
          fullWidth
          disabled
          title="Set VITE_GOOGLE_CLIENT_ID to enable Google Sign-In"
        >
          Continue with Google
        </Button>
      )}
    </div>
  );
}
