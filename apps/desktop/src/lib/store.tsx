import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { applyAppearance, readAppearance, saveAppearance, type Appearance } from "@/lib/appearance";
import { useRunner, type Settings } from "@/lib/runner";

export type AutonomyMode = Settings["mode"];
type Theme = "system" | "light" | "dark";

interface Store {
  mode: AutonomyMode;
  setMode: (m: AutonomyMode) => void;
  paused: boolean;
  setPaused: (p: boolean) => void;
  memoryAuto: boolean;
  setMemoryAuto: (v: boolean) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  appearance: Appearance;
  setAppearance: (a: Partial<Appearance>) => void;
}

const Ctx = createContext<Store | null>(null);

function readTheme(): Theme {
  try {
    return (localStorage.getItem("reco.theme") as Theme) ?? "system";
  } catch {
    return "system";
  }
}

export const modeMeta: Record<AutonomyMode, { label: string; short: string; description: string }> = {
  ask: { label: "Ask first", short: "Ask first", description: "You approve everything Reco sends." },
  auto_private: { label: "Auto for emails", short: "Auto emails", description: "Emails go out. Posts and forms wait for you." },
  auto: { label: "Full auto", short: "Full auto", description: "Reco acts and reports back. Money always asks." },
};

/** App-wide settings. Autonomy, pause and memory live in the runner; theme is per device. */
export function StoreProvider({ children }: { children: ReactNode }) {
  const { api, state, refresh } = useRunner();
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const [appearance, setAppearanceState] = useState<Appearance>(readAppearance);
  const s = state?.settings;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      applyAppearance(appearance, dark);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme, appearance]);

  const value = useMemo<Store>(() => {
    const patch = (p: Partial<Settings>) => void api?.patchSettings(p).then(refresh);
    return {
      mode: s?.mode ?? "ask",
      setMode: (mode) => patch({ mode }),
      paused: s?.paused ?? false,
      setPaused: (paused) => patch({ paused }),
      memoryAuto: s?.memoryAuto ?? true,
      setMemoryAuto: (memoryAuto) => patch({ memoryAuto }),
      theme,
      setTheme: (t) => {
        setThemeState(t);
        try {
          localStorage.setItem("reco.theme", t);
        } catch {
          /* ignore */
        }
      },
      appearance,
      setAppearance: (p) => {
        const next = { ...appearance, ...p };
        setAppearanceState(next);
        saveAppearance(next);
      },
    };
  }, [api, s, theme, appearance, refresh]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}
