// Bridge to the Rust side. Keys go in, only metadata comes back.
import { invoke } from "@tauri-apps/api/core";

export const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export interface ModelInfo {
  id: string;
  name: string;
}

export interface SavedProvider {
  provider: string;
  label: string;
  baseUrl: string | null;
  model: string;
  last4: string;
  savedAt: number;
}

const notInApp = () =>
  Promise.reject(new Error("Testing keys works in the Reco Mac app. The browser preview can't store keys."));

// Browser preview fallback keeps metadata only, so the flow can still be clicked through.
const PREVIEW_KEY = "reco.preview.providers";
const previewList = (): SavedProvider[] => {
  try {
    return JSON.parse(localStorage.getItem(PREVIEW_KEY) ?? "[]");
  } catch {
    return [];
  }
};

export const native = {
  listModels: (provider: string, apiKey?: string, baseUrl?: string) =>
    isTauri ? invoke<ModelInfo[]>("list_models", { provider, apiKey, baseUrl }) : notInApp(),

  saveProvider: (args: { provider: string; label: string; apiKey?: string; baseUrl?: string; model: string }) =>
    isTauri ? invoke<SavedProvider>("save_provider", args) : notInApp(),

  listSavedProviders: async () => (isTauri ? invoke<SavedProvider[]>("list_saved_providers") : previewList()),

  openCodeModels: async () => (isTauri ? invoke<string[]>("opencode_models") : ["opencode/big-pickle", "opencode/deepseek-v4.1-flash-free", "opencode/glm-5.3-flash-free"]),
  detectOpenCode: async () => (isTauri ? invoke<string | null>("detect_opencode") : null),

  deleteProvider: (provider: string) => (isTauri ? invoke<void>("delete_provider", { provider }) : Promise.resolve()),
  /** The first saved provider is the default for new cases. */
  setDefaultProvider: (provider: string) => (isTauri ? invoke<void>("set_default_provider", { provider }) : notInApp()),
  /** Switch model with the key already saved. */
  setProviderModel: (provider: string, model: string) => (isTauri ? invoke<SavedProvider>("set_provider_model", { provider, model }) : notInApp()),

  saveServiceKey: (service: string, apiKey: string) =>
    isTauri ? invoke<string>("save_service_key", { service, apiKey }) : notInApp(),
  serviceKeyStatus: async (services: string[]) =>
    isTauri ? invoke<Record<string, string>>("service_key_status", { services }) : ({} as Record<string, string>),
  /** One reading from macOS Location Services: [latitude, longitude]. */
  /** Latitude, longitude and the PIN code there (null when Apple's geocoder doesn't know it). */
  locate: () => (isTauri ? invoke<[number, number, string | null]>("locate") : Promise.reject(new Error("Location works in the Reco Mac app."))),
  deleteServiceKey: (service: string) => (isTauri ? invoke<void>("delete_service_key", { service }) : Promise.resolve()),
};

export function errorText(e: unknown) {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

export const SUPPORT_EMAIL = "wrk.sumit@gmail.com";

/** Opens a URL (https or mailto) in the user's default app. */
export async function openExternal(url: string) {
  if (isTauri) {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(url);
  } else {
    window.open(url, "_blank", "noopener");
  }
}

/** "Download as": saves to Downloads and returns the saved file's path. */
export const exportMarkdown = (name: string, text: string) => invoke<string>("export_markdown", { name, text });
export const exportDocx = (name: string, html: string) => invoke<string>("export_docx", { name, html });
export const exportPdf = (name: string) => invoke<string>("export_pdf", { name });

/** Shows a file in Finder. */
export async function revealFile(path: string) {
  const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
  await revealItemInDir(path);
}
