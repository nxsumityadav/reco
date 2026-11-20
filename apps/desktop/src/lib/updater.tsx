import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isTauri } from "@/lib/native";

/**
 * Signed auto-updates. The app checks GitHub Releases on launch and every 6 hours. When a new
 * version is out it downloads and installs quietly in the background, then offers one button:
 * Restart. Updates are verified against the public key in tauri.conf.json before they install,
 * so only releases signed with Reco's private key can replace the app.
 */

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "downloading"; version: string; progress: number }
  | { kind: "ready"; version: string; notes?: string }
  | { kind: "error"; message: string };

interface Updater {
  state: UpdateState;
  current: string;
  /** Resolves to the new version, or null when up to date. Starts the background download. */
  check: (manual?: boolean) => Promise<string | null>;
  restart: () => Promise<void>;
  /** Hide the Restart card until the next launch. */
  dismiss: () => void;
}

const Ctx = createContext<Updater | null>(null);
const SIX_HOURS = 6 * 60 * 60 * 1000;
type TauriUpdate = NonNullable<Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>>>;

export function UpdaterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const [current, setCurrent] = useState("0.1.0");
  const busy = useRef<string | null>(null); // version being downloaded or already installed
  const hidden = useRef(false);

  // Download and install in the background; only "ready" is shown to the user.
  const fetchAndInstall = useCallback(async (u: TauriUpdate) => {
    if (busy.current === u.version) return;
    busy.current = u.version;
    let total = 0;
    let got = 0;
    try {
      setState({ kind: "downloading", version: u.version, progress: 0 });
      await u.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          setState({ kind: "downloading", version: u.version, progress: total ? got / total : 0.5 });
        }
      });
      setState({ kind: "ready", version: u.version, notes: u.body ?? undefined });
    } catch (e) {
      busy.current = null; // try again on the next check
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  const check = useCallback(
    async (manual = false) => {
      // Browser preview: simulate a release so the flow can be seen.
      if (!isTauri) {
        if (import.meta.env.DEV) setState({ kind: "ready", version: "0.2.0", notes: "Faster replies and a new browser view." });
        return import.meta.env.DEV ? "0.2.0" : null;
      }
      if (busy.current) return busy.current;
      try {
        if (manual) setState({ kind: "checking" });
        const { check } = await import("@tauri-apps/plugin-updater");
        const u = await check();
        if (!u) {
          setState({ kind: "idle" });
          return null;
        }
        if (manual) hidden.current = false;
        void fetchAndInstall(u);
        return u.version;
      } catch (e) {
        // Offline or no release feed yet: stay quiet unless the user asked.
        setState(manual ? { kind: "error", message: e instanceof Error ? e.message : String(e) } : { kind: "idle" });
        if (manual) throw e;
        return null;
      }
    },
    [fetchAndInstall],
  );

  const restart = useCallback(async () => {
    if (!isTauri) return setState({ kind: "idle" });
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  }, []);

  useEffect(() => {
    if (isTauri) {
      void import("@tauri-apps/api/app").then(({ getVersion }) => getVersion().then(setCurrent)).catch(() => {});
    }
    const first = setTimeout(() => void check(), 4000);
    const every = setInterval(() => void check(), SIX_HOURS);
    return () => {
      clearTimeout(first);
      clearInterval(every);
    };
  }, [check]);

  const [, force] = useState(0);
  return (
    <Ctx.Provider
      value={{
        state: hidden.current && state.kind === "ready" ? { kind: "idle" } : state,
        current,
        check,
        restart,
        dismiss: () => {
          hidden.current = true;
          force((n) => n + 1);
        },
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useUpdater() {
  const u = useContext(Ctx);
  if (!u) throw new Error("useUpdater outside UpdaterProvider");
  return u;
}
