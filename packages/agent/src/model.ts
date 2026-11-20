import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import { ChatOpenCode, localOpenCode } from "./opencode";

/** The user's own provider, key and model. Decrypted from Vault only for the duration of a run. */
export interface ModelConfig {
  provider: "anthropic" | "openai" | "gemini" | "openrouter" | "deepseek" | "mistral" | "sarvam" | "opencode" | "opencode-local" | "custom";
  model: string;
  apiKey: string;
  baseUrl?: string;
  /** Extra request headers (custom providers), e.g. the person a server-side caller acts for. */
  headers?: Record<string, string>;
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
    case "opencode-local":
      // The user's own OpenCode install: no key, see opencode.ts.
      return new ChatOpenCode(localOpenCode(), c.model);
    default: {
      // Sarvam serves sarvam-105b* on v1 and its open-weight models on v2.
      const baseURL =
        c.provider === "custom"
          ? c.baseUrl
          : c.provider === "sarvam" && !c.model.startsWith("sarvam-105b")
            ? "https://api.sarvam.ai/v2"
            : openAiCompatible[c.provider];
      if (!baseURL) throw new Error("Custom providers need a base URL");
      // Sarvam also wants its own header alongside the Bearer token.
      const defaultHeaders = c.provider === "sarvam" ? { "api-subscription-key": c.apiKey } : c.headers;
      return new ChatOpenAI({ model: c.model, apiKey: c.apiKey, configuration: { baseURL, defaultHeaders }, ...common });
    }
  }
}
