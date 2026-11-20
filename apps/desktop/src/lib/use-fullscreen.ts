import { useEffect, useState } from "react";

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

/** True while the Mac window is in full screen, where macOS hides the window buttons. */
export function useFullscreen() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!isTauri) return;
    let off: (() => void) | undefined;
    let live = true;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      const check = () => void w.isFullscreen().then((f) => live && setFull(f)).catch(() => {});
      check();
      off = await w.onResized(check);
    });
    return () => {
      live = false;
      off?.();
    };
  }, []);
  return full;
}
