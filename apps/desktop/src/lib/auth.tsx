/**
 * Reco accounts, on Supabase Auth: email and password. The email is verified once with a code,
 * and a forgotten password is reset with a code too. Codes instead of links, so nothing has to
 * bounce back into the app from a browser. Temporary email addresses are refused by Supabase itself (see supabase/migrations).
 *
 * The session lives in this app's own storage. Its access token is handed to the local runner,
 * which uses it to call Reco Cloud; Reco's own AI key never leaves Supabase.
 */
import { createClient, type Session } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRunner } from "@/lib/runner";
import { useStore } from "@/lib/store";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabase = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }) : null;
/** Where Reco Cloud answers, as an OpenAI-compatible base URL. */
export const CLOUD_URL = url ? `${url.replace(/\/$/, "")}/functions/v1/reco-cloud/v1` : "";

interface AuthState {
  /** False until the saved session has been read. */
  ready: boolean;
  session: Session | null;
  /** Sign-in isn't set up in this build (no Supabase URL/key): the app runs local-only. */
  disabled: boolean;
  /** A password reset is mid-way: signed in by the code, new password not saved yet. */
  recovering: boolean;
  setRecovering: (on: boolean) => void;
}

const Ctx = createContext<AuthState>({ ready: false, session: null, disabled: !supabase, recovering: false, setRecovering: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(!supabase);
  const [session, setSession] = useState<Session | null>(null);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  const value = useMemo(() => ({ ready, session, disabled: !supabase, recovering, setRecovering }), [ready, session, recovering]);
  return (
    <Ctx.Provider value={value}>
      <CloudBridge token={session?.access_token ?? null} />
      <ResumeOnSignIn signedIn={!!session} />
      {children}
    </Ctx.Provider>
  );
}

/** Keeps the runner holding the current session token (it refreshes about hourly), for Reco Cloud. */
function CloudBridge({ token }: { token: string | null }) {
  const { api } = useRunner();
  useEffect(() => {
    if (!api || !CLOUD_URL) return;
    void api.setCloud(token ? { url: CLOUD_URL, token } : null).catch(() => {});
  }, [api, token]);
  return null;
}

/** Shows sign-in until there's an account session; then the app (onboarding or home). */
export function AuthGate({ signIn, children }: { signIn: ReactNode; children: ReactNode }) {
  const { ready, session, disabled, recovering } = useAuth();
  if (disabled) return <>{children}</>;
  if (!ready) return <div className="h-svh bg-background" />;
  return <>{!session || recovering ? signIn : children}</>;
}

export const useAuth = () => useContext(Ctx);

/** Plain words for Supabase's errors. */
export function authError(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e);
  if (/temporary email/i.test(m)) return m;
  if (/invalid login credentials/i.test(m)) return "That email and password don't match. Try again, or reset your password.";
  if (/email not confirmed/i.test(m)) return "Verify your email first: enter the code we sent you.";
  if (/user already registered/i.test(m)) return "There's already an account with this email. Sign in instead.";
  if (/token has expired|invalid.*(otp|token)|otp.*(expired|invalid)/i.test(m)) return "That code is wrong or has expired. Ask for a new one.";
  if (/password.*(at least|short|weak)/i.test(m)) return "Use a longer password: at least 8 characters.";
  if (/rate limit|too many|security purposes/i.test(m)) return "Too many tries. Wait a minute, then try again.";
  if (/fetch|network/i.test(m)) return "Couldn't reach Reco. Check your internet connection.";
  return m;
}

export const signOut = async () => {
  await supabase?.auth.signOut();
};

// Signing out pauses the agents; signing back in resumes them (only if sign-out paused them).
const PAUSED_KEY = "reco.pausedBySignOut";
export function markPausedBySignOut() {
  try {
    localStorage.setItem(PAUSED_KEY, "1");
  } catch {
    /* private mode */
  }
}
function ResumeOnSignIn({ signedIn }: { signedIn: boolean }) {
  const { setPaused } = useStore();
  useEffect(() => {
    if (!signedIn) return;
    try {
      if (localStorage.getItem(PAUSED_KEY)) {
        localStorage.removeItem(PAUSED_KEY);
        setPaused(false);
      }
    } catch {
      /* private mode */
    }
  }, [signedIn, setPaused]);
  return null;
}

/** The current access token, refreshed when needed. */
export function useAccessToken(): string | null {
  const { session } = useAuth();
  return useMemo(() => session?.access_token ?? null, [session]);
}
