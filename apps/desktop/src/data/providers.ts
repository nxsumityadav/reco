import { ApiIcon, ChatGptIcon, ClaudeIcon, DeepseekIcon, GoogleGeminiIcon, MistralIcon, Route02Icon } from "@hugeicons/core-free-icons";
import type { IconData } from "@/components/icon";

export interface ProviderDef {
  id: string;
  name: string;
  icon: IconData;
  keyHint: string;
  keyUrl?: string;
  note?: string;
  custom?: boolean;
  /** Runs on this Mac with no key (OpenCode). */
  noKey?: boolean;
}

export const providers: ProviderDef[] = [
  { id: "opencode-local", name: "OpenCode on this Mac", icon: ApiIcon, keyHint: "", keyUrl: "opencode.ai", note: "Free · no key", noKey: true },
  { id: "anthropic", name: "Anthropic", icon: ClaudeIcon, keyHint: "sk-ant-…", keyUrl: "console.anthropic.com", note: "Claude models" },
  { id: "openai", name: "OpenAI", icon: ChatGptIcon, keyHint: "sk-…", keyUrl: "platform.openai.com", note: "GPT models" },
  { id: "gemini", name: "Gemini", icon: GoogleGeminiIcon, keyHint: "AIza…", keyUrl: "aistudio.google.com", note: "Google's models" },
  { id: "sarvam", name: "Sarvam", icon: ApiIcon, keyHint: "sk_…", keyUrl: "dashboard.sarvam.ai", note: "Indian languages" },
  { id: "opencode", name: "OpenCode", icon: ApiIcon, keyHint: "sk-…", keyUrl: "opencode.ai/console", note: "OpenCode Console models" },
  { id: "openrouter", name: "OpenRouter", icon: Route02Icon, keyHint: "sk-or-…", keyUrl: "openrouter.ai", note: "Many models, one key" },
  { id: "deepseek", name: "DeepSeek", icon: DeepseekIcon, keyHint: "sk-…", keyUrl: "platform.deepseek.com", note: "DeepSeek models" },
  { id: "mistral", name: "Mistral", icon: MistralIcon, keyHint: "…", keyUrl: "console.mistral.ai", note: "Mistral models" },
  { id: "custom", name: "Custom", icon: ApiIcon, keyHint: "Your key", note: "OpenAI-compatible", custom: true },
];

export const providerById = (id: string) => providers.find((p) => p.id === id) ?? providers[providers.length - 1];
