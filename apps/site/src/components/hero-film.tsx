import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon, VolumeHighIcon, VolumeOffIcon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";

const FILM = {
  small: "/film/reco-hero-720.mp4",
  large: "/film/reco-hero-1080.mp4",
  poster: "/film/reco-hero-poster.jpg",
};

const glass =
  "inline-flex items-center justify-center rounded-full bg-white/85 text-ink shadow-[0_0_0_1px_rgb(31_29_26/0.08),0_8px_24px_-10px_rgb(31_29_26/0.35)] backdrop-blur transition hover:bg-white active:scale-[0.97]";

/**
 * The launch film. Plays muted and looping, like a moving poster, until the
 * viewer asks for sound; then it starts over from the top so the narration is
 * heard from its first line. Phones get the 720p cut. With reduced motion it
 * waits on its poster for a tap. Ambient playback pauses off screen.
 */
export function HeroFilm() {
  const ref = useRef<HTMLVideoElement>(null);
  const ambient = useRef(true); // may play muted on its own
  const [src, setSrc] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [heard, setHeard] = useState(false);
  const [settled, setSettled] = useState(false); // autoplay ran, failed or was skipped

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      ambient.current = false;
      setSettled(true);
    }
    setSrc(matchMedia("(max-width: 767px)").matches ? FILM.small : FILM.large);
  }, []);

  useEffect(() => {
    const v = ref.current;
    if (!v || !src) return;
    v.muted = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!v.muted || !ambient.current) return;
        if (e?.isIntersecting) v.play().catch(() => setSettled(true));
        else v.pause();
      },
      { threshold: 0.25 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [src]);

  const soundOn = () => {
    const v = ref.current;
    if (!v) return;
    if (!heard) {
      v.currentTime = 0;
      setHeard(true);
    }
    v.muted = false;
    v.play().catch(() => {});
  };

  const toggleSound = () => {
    const v = ref.current;
    if (!v) return;
    if (v.muted) soundOn();
    else v.muted = true;
  };

  const togglePlay = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) {
      ambient.current = true;
      v.play().catch(() => {});
    } else {
      ambient.current = false;
      v.pause();
    }
  };

  // Before autoplay has had its go, show just the poster; no flash of a button
  const idle = !playing && !heard && settled;

  return (
    <div className="rounded-[26px] bg-white/70 p-1.5 shadow-[0_0_0_1px_rgb(31_29_26/0.06),0_40px_80px_-30px_rgb(60_50_120/0.4)] backdrop-blur-sm sm:rounded-[34px] sm:p-2">
      <div className="relative aspect-video overflow-hidden rounded-[20px] bg-[#f4f4f6] sm:rounded-[26px]">
        <video
          ref={ref}
          src={src}
          poster={FILM.poster}
          muted
          loop
          playsInline
          preload="auto"
          aria-label="Reco launch film, one minute, narrated in Hinglish"
          className="absolute inset-0 size-full cursor-pointer object-cover"
          onClick={() => (muted ? soundOn() : togglePlay())}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            setSettled(true);
          }}
          onVolumeChange={(e) => setMuted(e.currentTarget.muted)}
        />

        {!playing && !heard && !settled ? null : idle ? (
          <button type="button" onClick={soundOn} className="absolute inset-0 flex items-end justify-center pb-3 sm:pb-6" aria-label="Play the film with sound">
            <span className={`${glass} h-12 gap-2.5 pr-5 pl-2 text-[15px] font-medium sm:h-14 sm:pr-6 sm:text-[16px]`}>
              <span className="inline-flex size-9 items-center justify-center rounded-full bg-ink text-white sm:size-10">
                <Icon icon={PlayIcon} className="size-4 translate-x-px" strokeWidth={2.2} />
              </span>
              Watch the film
              <span className="text-muted">1 min</span>
            </span>
          </button>
        ) : (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5 sm:p-4">
            {muted ? (
              <button type="button" onClick={soundOn} className={`${glass} pointer-events-auto h-9 gap-2 pr-3.5 pl-2.5 text-[13px] font-medium sm:h-10 sm:pr-4 sm:pl-3 sm:text-[14px]`}>
                <Icon icon={VolumeOffIcon} className="size-4" strokeWidth={2} />
                Sound on
              </button>
            ) : (
              <button type="button" onClick={toggleSound} aria-label="Mute" className={`${glass} pointer-events-auto size-9 sm:size-10`}>
                <Icon icon={VolumeHighIcon} className="size-4" strokeWidth={2} />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? "Pause the film" : "Play the film"}
              className={`${glass} pointer-events-auto size-9 sm:size-10`}
            >
              <Icon icon={playing ? PauseIcon : PlayIcon} className={`size-4 ${playing ? "" : "translate-x-px"}`} strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
