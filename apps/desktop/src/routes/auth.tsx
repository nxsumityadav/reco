import { ArrowLeft01Icon, Loading03Icon, ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authError, supabase, useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";

type View =
  | { kind: "signin" }
  | { kind: "signup" }
  | { kind: "forgot" }
  | { kind: "verify"; purpose: "signup" | "recovery"; email: string }
  | { kind: "newPassword" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Sign in, create an account, verify the email, reset a forgotten password. Shown before
 * onboarding. Every email step uses a code typed here, so it works inside the Mac app.
 */
export function AuthScreen() {
  const { setRecovering } = useAuth();
  const [view, setView] = useState<View>({ kind: "signin" });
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
          await sb.auth.resend({ type: "signup", email: needEmail() });
          return go({ kind: "verify", purpose: "signup", email: needEmail() });
        }
        if (error) throw error;
      } else if (view.kind === "signup") {
        if (password.length < 8) throw new Error("Use a longer password: at least 8 characters.");
        const { data, error } = await sb.auth.signUp({ email: needEmail(), password });
        if (error) throw error;
        // Confirm email is on: a code is on its way. (If it were off, there'd be a session already.)
        if (!data.session) go({ kind: "verify", purpose: "signup", email: needEmail() });
      } else if (view.kind === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(needEmail());
        if (error) throw error;
        go({ kind: "verify", purpose: "recovery", email: needEmail() });
      } else if (view.kind === "newPassword") {
        if (password.length < 8) throw new Error("Use a longer password: at least 8 characters.");
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw error;
        // Signed in already (the recovery code did that): the app takes over from here.
        setRecovering(false);
      }
    });
  };

  if (!supabase) return null;

  return (
    <div data-tauri-drag-region className="relative flex h-svh flex-col items-center overflow-y-auto bg-background px-6">
      <div key={view.kind} className="arrive flex w-full max-w-[340px] flex-1 flex-col justify-center py-12">
        {view.kind === "verify" ? (
          <VerifyCode
            purpose={view.purpose}
            email={view.email}
            onBack={() => go({ kind: view.purpose === "signup" ? "signup" : "forgot" })}
            onRecovering={() => setRecovering(true)}
            onRecovered={() => go({ kind: "newPassword" })}
          />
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
                    ? "Free to start. We'll send a code to verify your email."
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

            {error && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-[12.5px] leading-relaxed text-destructive">{error}</p>}
            {note && <p className="mt-3 text-[12.5px] text-muted-foreground">{note}</p>}

            <Button type="submit" size="lg" className="mt-4 h-9 w-full rounded-lg text-[14px]" disabled={busy}>
              {busy && <Icon icon={Loading03Icon} className="size-4 animate-spin" />}
              {view.kind === "signin"
                ? "Sign in"
                : view.kind === "signup"
                  ? "Create account"
                  : view.kind === "newPassword"
                    ? "Save password"
                    : "Send reset code"}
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

/** Six boxes for the emailed code. Paste fills them all; the last digit submits. */
function VerifyCode({
  purpose,
  email,
  onBack,
  onRecovering,
  onRecovered,
}: {
  purpose: "signup" | "recovery";
  email: string;
  onBack: () => void;
  onRecovering: () => void;
  onRecovered: () => void;
}) {
  const LEN = 6;
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(30);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const verify = async (code: string) => {
    if (busy || !supabase) return;
    setBusy(true);
    setError("");
    try {
      // A recovery code signs in too: hold the app back until the new password is saved.
      if (purpose === "recovery") onRecovering();
      const { error } = await supabase.auth.verifyOtp({ email, token: code, type: purpose === "recovery" ? "recovery" : "email" });
      if (error) throw error;
      if (purpose === "recovery") onRecovered();
    } catch (e) {
      if (purpose === "recovery") await supabase.auth.signOut().catch(() => {});
      setError(authError(e));
      setDigits(Array(LEN).fill(""));
      boxes.current[0]?.focus();
    } finally {
      setBusy(false);
    }
  };

  const set = (i: number, raw: string) => {
    const only = raw.replace(/\D/g, "");
    if (only.length > 1) {
      // Pasted the whole code.
      const next = only.slice(0, LEN).split("");
      const full = [...next, ...Array(LEN - next.length).fill("")];
      setDigits(full);
      boxes.current[Math.min(next.length, LEN - 1)]?.focus();
      if (next.length === LEN) void verify(next.join(""));
      return;
    }
    const next = [...digits];
    next[i] = only;
    setDigits(next);
    if (only && i < LEN - 1) boxes.current[i + 1]?.focus();
    if (next.every(Boolean)) void verify(next.join(""));
  };

  const resend = async () => {
    if (!supabase || wait > 0) return;
    setError("");
    try {
      const r = purpose === "signup" ? await supabase.auth.resend({ type: "signup", email }) : await supabase.auth.resetPasswordForEmail(email);
      if (r.error) throw r.error;
      setWait(30);
    } catch (e) {
      setError(authError(e));
    }
  };

  return (
    <div>
      <Header
        title={purpose === "signup" ? "Verify your email" : "Check your email"}
        sub={`We sent a ${LEN}-digit code to ${email}.`}
      />
      <div className="mt-6 flex justify-center gap-1.5" onPaste={(e) => (e.preventDefault(), set(0, e.clipboardData.getData("text")))}>
        {digits.map((d, i) => (
          <input
            key={i}
            ref={(el) => {
              boxes.current[i] = el;
            }}
            value={d}
            autoFocus={i === 0}
            inputMode="numeric"
            autoComplete={i === 0 ? "one-time-code" : "off"}
            aria-label={`Digit ${i + 1}`}
            disabled={busy}
            onChange={(e) => set(i, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
            }}
            className={cn(
              "h-11 w-10 rounded-lg bg-card text-center text-[18px] font-medium tabular-nums ring-1 ring-border outline-none transition-shadow focus:ring-2 focus:ring-primary",
              error && "ring-destructive/60",
            )}
          />
        ))}
      </div>
      {busy && (
        <p className="mt-4 flex items-center justify-center gap-2 text-[13px] text-muted-foreground">
          <Icon icon={Loading03Icon} className="size-4 animate-spin" /> Checking
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-center text-[12.5px] text-destructive">{error}</p>}
      <p className="mt-5 text-center text-[12.5px] text-muted-foreground">
        Didn't get it? Check spam, or{" "}
        <button type="button" disabled={wait > 0} onClick={() => void resend()} className="font-medium text-primary hover:opacity-80 disabled:text-muted-foreground disabled:opacity-100">
          {wait > 0 ? `send again in ${wait}s` : "send a new code"}
        </button>
      </p>
      <BackLink onClick={onBack} label="Back" />
    </div>
  );
}
