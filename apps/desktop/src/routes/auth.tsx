import { ArrowLeft01Icon, Loading03Icon, Mail01Icon, ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authError, REDIRECT, supabase, useAuth } from "@/lib/auth";

type View =
  | { kind: "signin" }
  | { kind: "signup" }
  | { kind: "forgot" }
  | { kind: "check"; purpose: "signup" | "recovery"; email: string }
  | { kind: "newPassword" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Sign in, create an account, reset a forgotten password. Shown before onboarding. Verifying an
 * email and resetting a password happen through Supabase's email link, which opens Reco again.
 */
export function AuthScreen() {
  const { setRecovering, recovering, linkError } = useAuth();
  const [view, setView] = useState<View>({ kind: "signin" });
  // The reset link signed in and asked for a new password.
  useEffect(() => {
    if (recovering) setView({ kind: "newPassword" });
  }, [recovering]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  const go = (v: View) => {
    setError("");
    setNote("");
    setPassword("");
    setView(v);
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy || !supabase) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(authError(e));
    } finally {
      setBusy(false);
    }
  };

  const needEmail = () => {
    const e = email.trim().toLowerCase();
    if (!EMAIL.test(e)) throw new Error("Enter a valid email address.");
    return e;
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const sb = supabase!;
      if (view.kind === "signin") {
        const { error } = await sb.auth.signInWithPassword({ email: needEmail(), password });
        if (error && /email not confirmed/i.test(error.message)) {
          await sb.auth.resend({ type: "signup", email: needEmail(), options: { emailRedirectTo: REDIRECT } });
          return go({ kind: "check", purpose: "signup", email: needEmail() });
        }
        if (error) throw error;
      } else if (view.kind === "signup") {
        if (password.length < 8) throw new Error("Use a longer password: at least 8 characters.");
        const { data, error } = await sb.auth.signUp({ email: needEmail(), password, options: { emailRedirectTo: REDIRECT } });
        if (error) throw error;
        // Confirm email is on: a link is on its way. (If it were off, there'd be a session already.)
        if (!data.session) go({ kind: "check", purpose: "signup", email: needEmail() });
      } else if (view.kind === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(needEmail(), { redirectTo: REDIRECT });
        if (error) throw error;
        go({ kind: "check", purpose: "recovery", email: needEmail() });
      } else if (view.kind === "newPassword") {
        if (password.length < 8) throw new Error("Use a longer password: at least 8 characters.");
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw error;
        // Signed in already (the reset link did that): the app takes over from here.
        setRecovering(false);
      }
    });
  };

  if (!supabase) return null;

  return (
    <div data-tauri-drag-region className="relative flex h-svh flex-col items-center overflow-y-auto bg-background px-6">
      <div key={view.kind} className="arrive flex w-full max-w-[340px] flex-1 flex-col justify-center py-12">
        {view.kind === "check" ? (
          <CheckEmail purpose={view.purpose} email={view.email} onBack={() => go({ kind: "signin" })} />
        ) : (
          <form onSubmit={submit} noValidate>
            <Header
              title={
                view.kind === "signin"
                  ? "Welcome back"
                  : view.kind === "signup"
                    ? "Create your account"
                    : view.kind === "forgot"
                        ? "Reset your password"
                        : "Choose a new password"
              }
              sub={
                view.kind === "signin"
                  ? ""
                  : view.kind === "signup"
                    ? "Free to start. We'll email you a link to verify it."
                    : view.kind === "forgot"
                        ? ""
                        : "At least 8 characters."
              }
            />

            <div className="mt-6 grid gap-3">
              {view.kind !== "newPassword" && (
                <Field label="Email" htmlFor="auth-email">
                  <Input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-9 rounded-lg text-[14px]"
                  />
                </Field>
              )}
              {(view.kind === "signin" || view.kind === "signup" || view.kind === "newPassword") && (
                <Field
                  label={view.kind === "newPassword" ? "New password" : "Password"}
                  htmlFor="auth-password"
                  aside={
                    view.kind === "signin" ? (
                      <button type="button" onClick={() => go({ kind: "forgot" })} className="text-[12px] text-muted-foreground hover:text-foreground">
                        Forgot password?
                      </button>
                    ) : undefined
                  }
                >
                  <PasswordInput value={password} onChange={setPassword} autoComplete={view.kind === "signin" ? "current-password" : "new-password"} autoFocus={view.kind === "newPassword"} />
                </Field>
              )}
            </div>

            {(error || (view.kind === "signin" && linkError)) && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-[12.5px] leading-relaxed text-destructive">{error || linkError}</p>}
            {note && <p className="mt-3 text-[12.5px] text-muted-foreground">{note}</p>}

            <Button type="submit" size="lg" className="mt-4 h-9 w-full rounded-lg text-[14px]" disabled={busy}>
              {busy && <Icon icon={Loading03Icon} className="size-4 animate-spin" />}
              {view.kind === "signin"
                ? "Sign in"
                : view.kind === "signup"
                  ? "Create account"
                  : view.kind === "newPassword"
                    ? "Save password"
                    : "Send reset link"}
            </Button>

            {view.kind === "signin" && (
              <>
                <p className="mt-6 text-center text-[13px] text-muted-foreground">
                  New to Reco?{" "}
                  <button type="button" onClick={() => go({ kind: "signup" })} className="font-medium text-primary hover:opacity-80">
                    Create an account
                  </button>
                </p>
              </>
            )}
            {view.kind === "signup" && (
              <p className="mt-6 text-center text-[13px] text-muted-foreground">
                Already have an account?{" "}
                <button type="button" onClick={() => go({ kind: "signin" })} className="font-medium text-primary hover:opacity-80">
                  Sign in
                </button>
              </p>
            )}
            {view.kind === "forgot" && <BackLink onClick={() => go({ kind: "signin" })} />}
          </form>
        )}
      </div>
    </div>
  );
}

function Header({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="flex flex-col items-center text-center">
      <Logo className="pop size-9" />
      <h1 className="mt-4 font-serif text-[22px] leading-tight font-medium tracking-[-0.01em]">{title}</h1>
      {sub && <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Field({ label, htmlFor, aside, children }: { label: string; htmlFor: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={htmlFor} className="text-[13px]">
          {label}
        </Label>
        {aside}
      </div>
      {children}
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, autoFocus }: { value: string; onChange: (v: string) => void; autoComplete: string; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id="auth-password"
        type={show ? "text" : "password"}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 rounded-lg pr-10 text-[14px]"
      />
      <button
        type="button"
        aria-label={show ? "Hide password" : "Show password"}
        onClick={() => setShow((s) => !s)}
        className="absolute top-1/2 right-1 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
      >
        <Icon icon={show ? ViewOffSlashIcon : ViewIcon} className="size-3.5" />
      </button>
    </div>
  );
}

function BackLink({ onClick, label = "Back to sign in" }: { onClick: () => void; label?: string }) {
  return (
    <button type="button" onClick={onClick} className="mx-auto mt-5 flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
      <Icon icon={ArrowLeft01Icon} className="size-4" />
      {label}
    </button>
  );
}

/** After sign-up or "forgot password": the email link does the rest and opens Reco again. */
function CheckEmail({ purpose, email, onBack }: { purpose: "signup" | "recovery"; email: string; onBack: () => void }) {
  const [wait, setWait] = useState(30);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    if (!supabase || wait > 0) return;
    setError("");
    try {
      const r =
        purpose === "signup"
          ? await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: REDIRECT } })
          : await supabase.auth.resetPasswordForEmail(email, { redirectTo: REDIRECT });
      if (r.error) throw r.error;
      setSent(true);
      setWait(30);
    } catch (e) {
      setError(authError(e));
    }
  };

  return (
    <div className="flex flex-col items-center text-center">
      <span className="pop inline-flex size-11 items-center justify-center rounded-2xl bg-secondary">
        <Icon icon={Mail01Icon} className="size-5" />
      </span>
      <h1 className="mt-4 font-serif text-[22px] leading-tight font-medium tracking-[-0.01em]">Check your email</h1>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
        We sent a link to <span className="text-foreground">{email}</span>.{" "}
        {purpose === "signup" ? "Open it to verify your email, and Reco signs you in." : "Open it to choose a new password."}
      </p>
      {error && <p className="mt-3 w-full rounded-lg bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">{error}</p>}
      <p className="mt-5 text-[12.5px] text-muted-foreground">
        {sent ? "Sent again. " : "Didn't get it? Check spam, or "}
        <button type="button" disabled={wait > 0} onClick={() => void resend()} className="font-medium text-primary hover:opacity-80 disabled:text-muted-foreground disabled:opacity-100">
          {wait > 0 ? `send again in ${wait}s` : "send it again"}
        </button>
      </p>
      <BackLink onClick={onBack} />
    </div>
  );
}
