import { useEffect, useState } from "react";
import { native, type ModelInfo } from "@/lib/native";
import { useRunner } from "@/lib/runner";

/** Model lists per saved provider, fetched once with the saved key and kept for the session. */
const cache = new Map<string, Promise<ModelInfo[]>>();

export function modelsFor(provider: string) {
  let p = cache.get(provider);
  if (!p) {
    p = native.listModels(provider).catch((e) => {
      cache.delete(provider);
      throw e;
    });
    cache.set(provider, p);
  }
  return p;
}

export function forgetModels(provider?: string) {
  if (provider) cache.delete(provider);
  else cache.clear();
}

export interface ModelGroup {
  provider: string;
  label: string;
  /** The model saved with this provider. */
  saved: string;
  models: ModelInfo[];
  loading: boolean;
}

/** Every model from every connected provider, default provider first. */
export function useAllModels(): ModelGroup[] {
  const { state } = useRunner();
  const saved = state?.runner.models ?? [];
  const key = saved.map((m) => `${m.provider}:${m.model}`).join(",");
  const [lists, setLists] = useState<Record<string, ModelInfo[] | "loading">>({});

  useEffect(() => {
    for (const m of saved) {
      setLists((l) => (l[m.provider] ? l : { ...l, [m.provider]: "loading" }));
      modelsFor(m.provider)
        .then((list) => setLists((l) => ({ ...l, [m.provider]: list })))
        .catch(() => setLists((l) => ({ ...l, [m.provider]: [] })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return saved.map((m) => {
    const got = lists[m.provider];
    const list = Array.isArray(got) ? got : [];
    // Always include the saved model, even if the list failed to load.
    const models = list.some((x) => x.id === m.model) ? list : [{ id: m.model, name: m.model }, ...list];
    return { provider: m.provider, label: m.label, saved: m.model, models, loading: got === "loading" };
  });
}

/** "provider/model" → parts. A bare "provider" (older cases) means that provider's saved model. */
export function parseChoice(value: string | undefined, groups: ModelGroup[]) {
  const [provider, ...rest] = (value ?? "").split("/");
  const g = groups.find((x) => x.provider === provider) ?? groups[0];
  if (!g) return null;
  const model = g.provider === provider && rest.length ? rest.join("/") : g.saved;
  return { provider: g.provider, label: g.label, model };
}
