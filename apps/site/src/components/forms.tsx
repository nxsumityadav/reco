import { useId, useState, type FormEvent } from "react";
import { AlertCircleIcon, ArrowRight02Icon, Download04Icon, Loading03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { post, type FormState } from "@/lib";

const field =
  "h-12 w-full min-w-0 rounded-2xl bg-sand-2/70 px-4 text-[15px] text-ink placeholder:text-muted outline-none transition-colors focus:bg-sand-2 focus-visible:outline-2 focus-visible:outline-accent/50";
const primary =
  "inline-flex h-12 flex-none items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-[15px] font-medium text-white transition-colors hover:bg-accent-deep disabled:opacity-70";

function Note({ state, id }: { state: FormState; id: string }) {
  if (state.status !== "error" && state.status !== "done") return <p id={id} className="sr-only" aria-live="polite" />;
  const bad = state.status === "error";
  return (
    <p id={id} aria-live="polite" className={`mt-3 flex items-start gap-2 text-[14px] ${bad ? "text-bad" : "text-ok"}`}>
      <Icon icon={bad ? AlertCircleIcon : Tick02Icon} className="mt-0.5 size-4" strokeWidth={bad ? 1.6 : 2} />
      {state.message}
    </p>
  );
}

/** Email only. The hidden `company` field is a honeypot for bots. */
export function WaitlistForm({ id: formId }: { id?: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<FormState>({ status: "idle" });
  const id = useId();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const company = String(new FormData(e.currentTarget).get("company") ?? "");
    setState({ status: "busy" });
    const res = await post<{ ok: true }>("/api/waitlist", { email, company });
    if (res.ok) {
      setState({ status: "done", message: "You're on the list. We'll write when there's a spot for you." });
      setEmail("");
    } else setState({ status: "error", message: res.error });
  }

  return (
    <form id={formId} onSubmit={submit} className="w-full max-w-md" noValidate>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-email`} className="sr-only">Email</label>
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
          className={field}
        />
        <input type="text" name="company" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
        <button type="submit" disabled={state.status === "busy"} className={primary}>
          {state.status === "busy" ? <Icon icon={Loading03Icon} className="size-4 animate-spin" /> : null}
          Join the waitlist
        </button>
      </div>
      <Note state={state} id={`${id}-note`} />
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
      <div className="grid gap-5">
        <a href={url} className={`${primary} w-fit`} rel="noopener">
          <Icon icon={Download04Icon} className="size-[18px]" />
          Download Reco for Mac
        </a>
        <ol className="grid max-w-lg gap-2 text-[14px] leading-relaxed text-ink-soft">
          <li>1. Open the downloaded file and drag Reco into Applications.</li>
          <li>
            2. Open Reco. Test builds aren't notarized by Apple yet, so macOS stops it the first time: go to System Settings,
            Privacy &amp; Security, and click Open Anyway. On macOS 14 or earlier, right-click Reco and choose Open instead.
          </li>
          <li>3. Add an AI key, or pick OpenCode to start without one.</li>
        </ol>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full max-w-md" noValidate>
      <div className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`${id}-code`} className="sr-only">Invite code</label>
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
          className={field}
        />
        <button type="submit" disabled={state.status === "busy"} className={primary}>
          {state.status === "busy" ? <Icon icon={Loading03Icon} className="size-4 animate-spin" /> : null}
          Unlock download
          {state.status !== "busy" && <Icon icon={ArrowRight02Icon} className="size-4" />}
        </button>
      </div>
      <Note state={state} id={`${id}-note`} />
    </form>
  );
}
