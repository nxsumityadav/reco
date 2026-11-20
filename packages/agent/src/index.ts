export { buildCaseGraph, CaseState, MAX_MODEL_STEPS, type Pause, type Resume } from "./graph";
export { createModel, type ModelConfig } from "./model";
export { costInr, dailyAllowanceInr, RECO_CLOUD_MODELS, SARVAM_PRICES, tokensForInr, type Usage } from "./pricing";
export { ChatOpenCode, findOpenCode, localOpenCode, parseReply, renderPrompt, type OpenCodeClient } from "./opencode";
export { decide, LIMITS, type AutonomyMode, type Decision, type Effect, type PolicyContext } from "./policy";
export { systemPrompt, untrusted } from "./prompt";
export type { BrowserSession, CaseFileText, Services } from "./services";
export { BRAND_SEED, checkContact, NATIONAL_CHANNELS, type BrandRecord } from "./brands";
export { createSearch } from "./search";
export { indexWith, mergeFacts, parseUpdates, reflect, type MemoryUpdate } from "./reflect";
export { fillArgs, fillTokens, memoryVault, redact, remoteVault, vaultTokensIn, VAULT_FIELDS, type Vault, type VaultField } from "./vault";
export { builtInTools, composioTools, COMPOSIO_ACTIONS, COMPOSIO_SOON, composioSlugs, guardComposio, loadEach, mcpTools, proxyComposioTools, recipientsOf, type ComposioProxy, type GuardedTool } from "./tools";

/** Postgres checkpointer on the same Supabase database (graph state per case thread). */
export async function postgresCheckpointer(connectionString: string) {
  const { PostgresSaver } = await import("@langchain/langgraph-checkpoint-postgres");
  const saver = PostgresSaver.fromConnString(connectionString, { schema: "langgraph" });
  await saver.setup();
  return saver;
}
export * from "./legal";
export { researchTool } from "./subagents";
export type { HelperEvent } from "./subagents";
