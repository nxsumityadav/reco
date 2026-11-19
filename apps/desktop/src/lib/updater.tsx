import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { isTauri } from "@/lib/native";

/**
 * Signed auto-updates. The app checks GitHub Releases on launch and every 6 hours. Updates are
 * verified against the public key in tauri.conf.json before they install, so only releases
 * signed with Reco's private key can replace the app.
 */

export type UpdateState =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "available"; version: string; notes?: string }
  | { kind: "downloading"; version: string; progress: number }
  | { kind: "ready"; version: string }
  | { kind: "error"; message: string };

interface Updater {
  state: UpdateState;
  current: string;
  /** Resolves to the new version, or null when up to date. */
  check: (manual?: boolean) => Promise<string | null>;
  install: () => Promise<void>;
  restart: () => Promise<void>;
  dismiss: () => void;
}

const Ctx = createContext<Updater | null>(null);
const SIX_HOURS = 6 * 60 * 60 * 1000;
type TauriUpdate = Awaited<ReturnType<typeof import("@tauri-apps/plugin-updater").check>>;

export function UpdaterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const [current, setCurrent] = useState("0.1.0");
  const update = useRef<TauriUpdate>(null);
  const dismissed = useRef<string | null>(null);

  const check = useCallback(async (manual = false) => {
    // Browser preview: simulate a release so the flow can be seen.
    if (!isTauri) {
      if (import.meta.env.DEV) {
        setState({ kind: "available", version: "0.2.0", notes: "Faster replies and a new browser view." });
        return "0.2.0";
      }
      return null;
    }
    try {
      if (manual) setState({ kind: "checking" });
      const { check } = await import("@tauri-apps/plugin-updater");
      const u = await check();
      update.current = u;
      if (u && (manual || dismissed.current !== u.version)) setState({ kind: "available", version: u.version, notes: u.body ?? undefined });
      else setState({ kind: "idle" });
      return u?.version ?? null;
    } catch (e) {
      // Offline or no release feed yet: stay quiet unless the user asked.
      setState(manual ? { kind: "error", message: e instanceof Error ? e.message : String(e) } : { kind: "idle" });
      if (manual) throw e;
      return null;
    }
  }, []);

  const install = useCallback(async () => {
    if (state.kind !== "available") return;
    const version = state.version;
    setState({ kind: "downloading", version, progress: 0 });

    if (!isTauri) {
      let p = 0;
      const t = setInterval(() => {
        p = Math.min(1, p + 0.08);
        setState(p >= 1 ? { kind: "ready", version } : { kind: "downloading", version, progress: p });
        if (p >= 1) clearInterval(t);
      }, 120);
      return;
    }

    const u = update.current;
    if (!u) return;
    let total = 0;
    let got = 0;
    try {
      await u.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") {
          got += ev.data.chunkLength;
          setState({ kind: "downloading", version, progress: total ? got / total : 0.5 });
        }
        if (ev.event === "Finished") setState({ kind: "ready", version });
      });
      setState({ kind: "ready", version });
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }, [state]);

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

  return (
    <Ctx.Provider
      value={{
        state,
        current,
        check,
        install,
        restart,
        dismiss: () => {
          if (state.kind === "available") dismissed.current = state.version;
          setState({ kind: "idle" });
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
