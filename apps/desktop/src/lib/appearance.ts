
/** Interface typefaces the user can pick. Inter is Reco's own. */
export const FONTS = {
  inter: { label: "Inter", stack: "'Inter Variable', ui-sans-serif, system-ui, sans-serif" },
  system: { label: "SF Pro", stack: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif" },
  geist: { label: "Geist", stack: "'Geist Variable', ui-sans-serif, system-ui, sans-serif" },
  manrope: { label: "Manrope", stack: "'Manrope Variable', ui-sans-serif, system-ui, sans-serif" },
  jakarta: { label: "Plus Jakarta Sans", stack: "'Plus Jakarta Sans Variable', ui-sans-serif, system-ui, sans-serif" },
} as const;
type BuiltIn = keyof typeof FONTS;
/** A built-in font id, or "g:<Family>" for a Google Fonts family loaded on demand. */
export type FontId = BuiltIn | `g:${string}`;

/** Popular Google Fonts families offered from the cloud, loaded only when chosen. */
export const GOOGLE_FONTS = [
  "Roboto", "Open Sans", "Lato", "Poppins", "Montserrat", "Nunito", "Nunito Sans", "Raleway", "Work Sans", "DM Sans",
  "Figtree", "Outfit", "Onest", "Sora", "Urbanist", "Lexend", "Rubik", "Karla", "Mulish", "Public Sans",
  "IBM Plex Sans", "Source Sans 3", "Noto Sans", "Hanken Grotesk", "Schibsted Grotesk", "Instrument Sans", "Albert Sans",
  "Red Hat Display", "Space Grotesk", "Bricolage Grotesque", "Mona Sans", "Hubot Sans", "Atkinson Hyperlegible Next",
  "Noto Sans Devanagari", "Hind", "Mukta", "Baloo 2", "Tiro Devanagari Hindi",
];

export const isFontId = (v: unknown): v is FontId => typeof v === "string" && (v in FONTS || (v.startsWith("g:") && GOOGLE_FONTS.includes(v.slice(2))));
export const fontLabel = (id: FontId) => (id.startsWith("g:") ? id.slice(2) : FONTS[id as BuiltIn].label);
export const fontStack = (id: FontId) => (id.startsWith("g:") ? `'${id.slice(2)}', ui-sans-serif, system-ui, sans-serif` : FONTS[id as BuiltIn].stack);

/** Adds the Google Fonts stylesheet for a family once. */
export function loadGoogleFont(family: string) {
  const id = `gf-${family.replace(/\s+/g, "-").toLowerCase()}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@300;400;500;600;700&display=swap`;
  document.head.appendChild(link);
}

/** How Reco's replies and headings read: a book serif, or the interface font. */
export const READING = {
  serif: { label: "Serif", stack: "'Source Serif 4 Variable', ui-serif, Georgia, serif" },
  sans: { label: "Sans", stack: "" },
} as const;
export type ReadingId = keyof typeof READING;

/** Accent colours, each tuned separately for light and dark so contrast holds in both. */
export const ACCENTS = {
  indigo: { label: "Indigo", light: "0.535 0.215 274", dark: "0.66 0.17 274", swatch: "oklch(0.6 0.2 274)" },
  blue: { label: "Blue", light: "0.55 0.19 255", dark: "0.68 0.15 255", swatch: "oklch(0.6 0.18 255)" },
  teal: { label: "Teal", light: "0.55 0.1 195", dark: "0.72 0.1 195", swatch: "oklch(0.62 0.1 195)" },
  green: { label: "Green", light: "0.55 0.14 152", dark: "0.7 0.14 152", swatch: "oklch(0.62 0.14 152)" },
  orange: { label: "Orange", light: "0.62 0.18 45", dark: "0.72 0.16 50", swatch: "oklch(0.68 0.17 48)" },
  rose: { label: "Rose", light: "0.58 0.2 12", dark: "0.7 0.17 12", swatch: "oklch(0.64 0.19 12)" },
} as const;
export type AccentId = keyof typeof ACCENTS;

export interface Appearance {
  font: FontId;
  reading: ReadingId;
  accent: AccentId | "custom";
  /** The colour picked with the custom swatch, as #rrggbb. */
  customAccent: string;
}

export const DEFAULT_APPEARANCE: Appearance = { font: "inter", reading: "serif", accent: "indigo", customAccent: "#5b55f0" };

export function readAppearance(): Appearance {
  try {
    const v = JSON.parse(localStorage.getItem("reco.appearance") ?? "{}");
    return {
      font: isFontId(v.font) ? v.font : DEFAULT_APPEARANCE.font,
      reading: v.reading in READING ? v.reading : DEFAULT_APPEARANCE.reading,
      accent: v.accent === "custom" || v.accent in ACCENTS ? v.accent : DEFAULT_APPEARANCE.accent,
      customAccent: /^#[0-9a-f]{6}$/i.test(v.customAccent ?? "") ? v.customAccent : DEFAULT_APPEARANCE.customAccent,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function saveAppearance(a: Appearance) {
  try {
    localStorage.setItem("reco.appearance", JSON.stringify(a));
  } catch {
    /* private mode: it still applies for this session */
  }
}

/** Writes the choice onto <html> as CSS variables the theme reads. */
export function applyAppearance(a: Appearance, dark: boolean) {
  const root = document.documentElement.style;
  if (a.font.startsWith("g:")) loadGoogleFont(a.font.slice(2));
  const ui = fontStack(a.font);
  root.setProperty("--app-font-sans", ui);
  root.setProperty("--app-font-reading", READING[a.reading].stack || ui);
  // A custom colour is used as picked in light mode and lifted a little toward white in dark mode,
  // so buttons stay readable on the dark ground.
  const primary =
    a.accent === "custom"
      ? dark
        ? `color-mix(in oklch, ${a.customAccent} 78%, white)`
        : a.customAccent
      : `oklch(${ACCENTS[a.accent][dark ? "dark" : "light"]})`;
  root.setProperty("--primary", primary);
  root.setProperty("--ring", `color-mix(in oklch, ${primary} ${dark ? "50%" : "45%"}, transparent)`);
  root.setProperty("--sidebar-primary", primary);
}
