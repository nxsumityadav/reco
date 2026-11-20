export const SUPPORT_EMAIL = "wrk.sumit@gmail.com";

export type FormState = { status: "idle" | "busy" | "done" | "error"; message?: string };

/** POSTs JSON to one of our API routes and returns the parsed body, or a friendly error. */
export async function post<T>(path: string, body: unknown): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) return { ok: false, error: data.error ?? "Something went wrong. Please try again." };
    return { ok: true, data };
  } catch {
    return { ok: false, error: "Couldn't reach Reco. Check your connection and try again." };
  }
}
