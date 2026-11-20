/**
 * What AI calls cost, so Reco Cloud can give each user a daily allowance in rupees rather than a
 * raw token count (Sarvam's models differ up to 9x in price). Prices are Sarvam's published rates
 * in ₹ per 1M tokens, excluding GST: https://docs.sarvam.ai/api/getting-started/pricing
 * Reasoning tokens bill as output.
 */
export interface Price {
  input: number;
  cached: number;
  output: number;
}

export const SARVAM_PRICES: Record<string, Price> = {
  "glm5.3": { input: 126, cached: 20, output: 390 },
  "glm5.3-flash": { input: 13.5, cached: 2.5, output: 45 },
  gemma4: { input: 35, cached: 10, output: 90 },
  "deepseekv4.1-flash-1017": { input: 14, cached: 0.25, output: 55 },
  "deepseekv4.1-flash-1017-interactive": { input: 25, cached: 0.5, output: 105 },
  "deepseekv4-pro": { input: 115, cached: 4, output: 350 },
  "sarvam-105b": { input: 10, cached: 0.25, output: 25 },
  "sarvam-105b-conversations": { input: 10, cached: 0.25, output: 25 },
};

/** The models Reco Cloud offers on Reco's own Sarvam key. */
/** Reco's own models: the best value on Sarvam for this work (tools, Indian languages, photos), cheapest first. */
export const RECO_CLOUD_MODELS = ["glm5.3-flash", "deepseekv4.1-flash-1017"];

export interface Usage {
  input: number;
  /** Part of `input` served from the provider's cache. */
  cached?: number;
  output: number;
}

/** ₹ for one call. Unknown models (the user's own keys) cost Reco nothing: returns 0. */
export function costInr(model: string, u: Usage): number {
  const p = SARVAM_PRICES[model];
  if (!p) return 0;
  const cached = Math.min(u.cached ?? 0, u.input);
  return ((u.input - cached) * p.input + cached * p.cached + u.output * p.output) / 1_000_000;
}

/**
 * A daily allowance from a monthly budget per user. ₹100 a month is about ₹3.33 a day: on GLM 5.3
 * Flash or DeepSeek V4.1 Flash that is roughly 180–200k tokens, about one full case step (an agent
 * run reads its instructions and context on every call, so most tokens are input).
 */
export function dailyAllowanceInr(monthlyBudgetInr: number) {
  return Math.round((monthlyBudgetInr / 30) * 100) / 100;
}

/** Tokens a day's allowance buys on a model, for a typical agent mix (90% input, 10% output). */
export function tokensForInr(model: string, inr: number, inputShare = 0.9): number {
  const p = SARVAM_PRICES[model];
  if (!p) return Infinity;
  const perMillion = inputShare * p.input + (1 - inputShare) * p.output;
  return Math.floor((inr / perMillion) * 1_000_000);
}
