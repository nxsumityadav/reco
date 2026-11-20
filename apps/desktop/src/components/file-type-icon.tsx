import type { FileMeta } from "@/lib/runner";
import { cn } from "@/lib/utils";

type Kind = FileMeta["kind"] | "text" | "plan";

/** Colors and marks per kind, in the spirit of Google Drive and ChatGPT file chips. */
const STYLE: Record<Kind, { bg: string; fold: string }> = {
  pdf: { bg: "#E5483B", fold: "#F3A49C" },
  doc: { bg: "#3B7BF6", fold: "#A4C3FB" },
  email: { bg: "#F2A33A", fold: "#F9D4A0" },
  image: { bg: "#1F9D63", fold: "#93D3B4" },
  post: { bg: "#1D1D1F", fold: "#8E8E93" },
  form: { bg: "#0F9FA6", fold: "#90D5D8" },
  text: { bg: "#8A8F98", fold: "#C9CCD1" },
  plan: { bg: "#6E56F5", fold: "#B9ADFB" },
};

/** The mark drawn on the page: a word for PDF, a small glyph for the rest. */
function Mark({ kind }: { kind: Kind }) {
  switch (kind) {
    case "pdf":
      return (
        <text x="12" y="24.2" textAnchor="middle" fontSize="7.4" fontWeight="800" fill="#fff" fontFamily="Inter, system-ui, sans-serif" letterSpacing="0.2">
          PDF
        </text>
      );
    case "doc":
      return (
        <g stroke="#fff" strokeWidth="1.6" strokeLinecap="round">
          <path d="M6.5 16h11M6.5 19.5h11M6.5 23h7" />
        </g>
      );
    case "email":
      return (
        <g fill="none" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round">
          <rect x="5.5" y="15" width="13" height="9.5" rx="1.6" />
          <path d="m6 16 6 4.4 6-4.4" />
        </g>
      );
    case "image":
      return (
        <g fill="#fff">
          <circle cx="9" cy="16.2" r="1.7" />
          <path d="M5.5 24.5 10 19.6l2.6 2.7 2.2-2.2 3.7 4.4z" />
        </g>
      );
    case "post":
      return (
        <path d="m7.2 15.2 9.6 9.6m0-9.6-9.6 9.6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
      );
    case "form":
      return (
        <g fill="none" stroke="#fff" strokeWidth="1.5">
          <rect x="5.5" y="14.8" width="13" height="3.6" rx="1.2" />
          <rect x="5.5" y="20.6" width="13" height="3.6" rx="1.2" />
        </g>
      );
    case "plan":
      return (
        <g fill="none" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m5.6 15.6 1.2 1.2 2.1-2.2M5.6 21.1l1.2 1.2 2.1-2.2" />
          <path d="M11.2 16h7M11.2 21.5h7" />
        </g>
      );
    default:
      return (
        <g stroke="#fff" strokeWidth="1.6" strokeLinecap="round">
          <path d="M6.5 17h11M6.5 21h8" />
        </g>
      );
  }
}

/** A colored page with a folded corner. Size it with `className` (it keeps a 3:4 ratio). */
export function FileTypeIcon({ kind, name, className }: { kind?: FileMeta["kind"] | "plan"; name?: string; className?: string }) {
  const k: Kind = kind ?? guessKind(name);
  const s = STYLE[k];
  return (
    <svg viewBox="0 0 24 32" aria-hidden className={cn("h-8 w-6 flex-none drop-shadow-[0_1px_1px_rgb(0_0_0/0.08)]", className)}>
      <path d="M4 0h11.5L24 8.5V28a4 4 0 0 1-4 4H4a4 4 0 0 1-4-4V4a4 4 0 0 1 4-4Z" fill={s.bg} />
      <path d="M15.5 0v5.5a3 3 0 0 0 3 3H24Z" fill={s.fold} />
      <Mark kind={k} />
    </svg>
  );
}

export function guessKind(name = ""): Kind {
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "pdf";
  if (/\.(png|jpe?g|webp|gif|heic)$/.test(n)) return "image";
  if (/\.(eml|msg)$/.test(n)) return "email";
  if (/\.(docx?|md|rtf|pages)$/.test(n)) return "doc";
  return "text";
}
