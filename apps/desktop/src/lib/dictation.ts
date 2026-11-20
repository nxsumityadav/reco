import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { errorText, isTauri } from "@/lib/native";

type Update = { text?: string | null; done: boolean; level?: number | null; error?: string | null };
export type DictationState = "idle" | "listening" | "finishing";

/**
 * Live dictation through Apple's Speech framework. `onText` gets everything heard so far,
 * many times a second, so the words appear as you speak.
 */
export function useDictation(onText: (text: string) => void) {
  const [state, setState] = useState<DictationState>("idle");
  const [level, setLevel] = useState(0);
  const stateRef = useRef<DictationState>("idle");
  const textRef = useRef("");
  const waiter = useRef<((t: string) => void) | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const set = (s: DictationState) => {
    stateRef.current = s;
    setState(s);
    if (s === "idle") setLevel(0);
  };

  useEffect(() => {
    if (!isTauri) return;
    const off = listen<Update>("dictation", ({ payload: u }) => {
      if (stateRef.current === "idle") return; // another composer's session
      if (u.level != null) setLevel((l) => l * 0.35 + u.level! * 0.65);
      if (u.text != null) {
        textRef.current = u.text;
        onTextRef.current(u.text);
      }
      if (u.error) toast(u.error);
      if (u.done) {
        set("idle");
        waiter.current?.(textRef.current);
        waiter.current = null;
      }
    });
    return () => void off.then((f) => f());
  }, []);

  const start = useCallback(async (locale?: string) => {
    textRef.current = "";
    set("listening");
    try {
      await invoke("dictation_start", { locale });
    } catch (e) {
      set("idle");
      toast(errorText(e));
    }
  }, []);

  /** Stop and wait (briefly) for the final text. */
  const stop = useCallback(() => {
    if (stateRef.current === "idle") return Promise.resolve(textRef.current);
    set("finishing");
    void invoke("dictation_stop", { cancel: false });
    return new Promise<string>((resolve) => {
      waiter.current = resolve;
      setTimeout(() => {
        if (waiter.current !== resolve) return;
        waiter.current = null;
        set("idle");
        resolve(textRef.current);
      }, 1500);
    });
  }, []);

  const cancel = useCallback(() => {
    void invoke("dictation_stop", { cancel: true });
    waiter.current = null;
    set("idle");
  }, []);

  // Never leave the mic on when the composer goes away.
  useEffect(() => () => void (stateRef.current !== "idle" && invoke("dictation_stop", { cancel: true })), []);

  return { state, level, start, stop, cancel };
}

/** Apple locale for the user's language choice. */
export function dictationLocale(language?: string) {
  return language === "Hindi" ? "hi-IN" : "en-IN";
}
