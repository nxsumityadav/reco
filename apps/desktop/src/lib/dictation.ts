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
  // Apple's recognizer starts a fresh segment after a pause. Keep what was already said and add the
  // new segment after it, instead of letting it replace the earlier words.
  const committed = useRef("");
  const segment = useRef("");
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
        const t = u.text.trim();
        const prev = segment.current;
        const head = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 6);
        if (prev && t && t.length < prev.length && head(t) !== head(prev)) {
          committed.current = [committed.current, prev].filter(Boolean).join(" ");
        }
        segment.current = t;
        const full = [committed.current, t].filter(Boolean).join(" ");
        textRef.current = full;
        onTextRef.current(full);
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
    committed.current = "";
    segment.current = "";
    cue("start");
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
    cue("stop");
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
    if (stateRef.current !== "idle") cue("stop");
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

/** Soft start/stop tones, like Claude's voice mode. Synthesized, so there are no sound files. */
let audio: AudioContext | null = null;
export function cue(kind: "start" | "stop") {
  try {
    audio ??= new AudioContext();
    const ctx = audio;
    const now = ctx.currentTime;
    const notes = kind === "start" ? [660, 990] : [880, 587];
    notes.forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  } catch {
    /* no audio: stay silent */
  }
}
