import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";

/** The user's own provider, key and model. Decrypted from Vault only for the duration of a run. */
export interface ModelConfig {
  provider: "anthropic" | "openai" | "gemini" | "openrouter" | "deepseek" | "mistral" | "sarvam" | "opencode" | "custom";
  model: string;
  apiKey: string;
  baseUrl?: string;
}

const openAiCompatible: Record<string, string> = {
  openrouter: "https://openrouter.ai/api/v1",
  deepseek: "https://api.deepseek.com",
  mistral: "https://api.mistral.ai/v1",
  sarvam: "https://api.sarvam.ai/v1",
  opencode: "https://opencode.ai/inference/openai/v1",
};

export function createModel(c: ModelConfig): BaseChatModel {
  const common = { temperature: 0.2, maxRetries: 2 };
  switch (c.provider) {
    case "anthropic":
      return new ChatAnthropic({ model: c.model, apiKey: c.apiKey, ...common });
    case "gemini":
      return new ChatGoogleGenerativeAI({ model: c.model, apiKey: c.apiKey, ...common });
    case "openai":
      return new ChatOpenAI({ model: c.model, apiKey: c.apiKey, ...common });
    default: {
      const baseURL = c.provider === "custom" ? c.baseUrl : openAiCompatible[c.provider];
      if (!baseURL) throw new Error("Custom providers need a base URL");
      // Sarvam also wants its own header alongside the Bearer token.
      const defaultHeaders = c.provider === "sarvam" ? { "api-subscription-key": c.apiKey } : undefined;
      return new ChatOpenAI({ model: c.model, apiKey: c.apiKey, configuration: { baseURL, defaultHeaders }, ...common });
    }
  }
}
