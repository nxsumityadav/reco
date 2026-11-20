import { useId, useState, type FormEvent } from "react";
import { AlertCircleIcon, ArrowRight01Icon, Loading03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { post, type FormState } from "@/lib";
import { AppleLogo } from "@/components/ui";

function Note({ state, id, center }: { state: FormState; id: string; center?: boolean }) {
  const shown = state.status === "error" || state.status === "done";
  const bad = state.status === "error";
  return (
    <p
      id={id}
      aria-live="polite"
      className={`mt-3 flex min-h-5 items-start gap-2 text-[14px] ${center ? "justify-center text-center" : ""} ${bad ? "text-bad" : "text-ok"}`}
    >
      {shown && (
        <>
          <Icon icon={bad ? AlertCircleIcon : Tick02Icon} className="mt-0.5 size-4" strokeWidth={bad ? 1.6 : 2} />
          {state.message}
        </>
      )}
    </p>
  );
}

/** Email only. The hidden `company` field is a honeypot for bots. */
export function WaitlistForm({ center }: { center?: boolean }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<FormState>({ status: "idle" });
  const id = useId();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const company = String(new FormData(e.currentTarget).get("company") ?? "");
    setState({ status: "busy" });
    const res = await post<{ ok: true }>("/api/waitlist", { email, company });
    if (res.ok) {
      setState({ status: "done", message: "You're on the list. We'll email your invite." });
      setEmail("");
    } else setState({ status: "error", message: res.error });
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md" noValidate>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">
          Email
        </label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-describedby={`${id}-note`}
          className="field"
        />
        <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
        <button type="submit" disabled={state.status === "busy"} className="btn btn-dark">
          {state.status === "busy" && <Icon icon={Loading03Icon} className="size-4 animate-spin" />}
          Join the waitlist
        </button>
      </div>
      <Note state={state} id={`${id}-note`} center={center} />
    </form>
  );
}

/** Invite code in, DMG link out. The codes and the link live only on the server. */
export function DownloadForm() {
  const [code, setCode] = useState("");
  const [state, setState] = useState<FormState>({ status: "idle" });
  const [url, setUrl] = useState<string | null>(null);
  const id = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return setState({ status: "error", message: "Enter the invite code you were sent." });
    setState({ status: "busy" });
    const res = await post<{ url: string }>("/api/download", { code });
    if (res.ok) {
      setUrl(res.data.url);
      setState({ status: "idle" });
    } else setState({ status: "error", message: res.error });
  }

  if (url) {
    return (
      <div className="grid justify-items-center gap-4">
        <a href={url} className="btn btn-dark" rel="noopener">
          <AppleLogo className="size-[17px]" />
          Download for Mac
        </a>
        <p className="text-[14px] text-muted">Your download is ready. Setup steps are below.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md" noValidate>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-code`} className="sr-only">
          Invite code
        </label>
        <input
          id={`${id}-code`}
          name="code"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Invite code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-describedby={`${id}-note`}
          aria-invalid={state.status === "error" || undefined}
          className="field"
        />
        <button type="submit" disabled={state.status === "busy"} className="btn btn-dark">
          {state.status === "busy" ? <Icon icon={Loading03Icon} className="size-4 animate-spin" /> : null}
          Unlock
          {state.status !== "busy" && <Icon icon={ArrowRight01Icon} className="size-4" />}
        </button>
      </div>
      <Note state={state} id={`${id}-note`} center />
    </form>
  );
}
