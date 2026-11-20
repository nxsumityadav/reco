import type { SearchResult, Services } from "./services";

/**
 * Web search adapters. Firecrawl works keyless (rate-limited per IP), so it is the default
 * when the user hasn't added any search key. Others are used when the user adds their key.
 */
export function createSearch(
  opts: { provider?: "firecrawl" | "tinyfish" | "tavily" | "exa" | "brave" | "reco"; apiKey?: string; baseUrl?: string } = {},
): NonNullable<Services["search"]> {
  const provider = opts.provider ?? "firecrawl";
  return {
    async query(q: string): Promise<SearchResult[]> {
      const signal = AbortSignal.timeout(15_000);
      if (provider === "reco") {
        // Reco Cloud: Reco's TinyFish key, behind the reco-connect function and the person's sign-in.
        const res = await fetch(`${opts.baseUrl}/search?q=${encodeURIComponent(q)}`, { signal, headers: { authorization: `Bearer ${opts.apiKey}` } });
        if (!res.ok) {
          const e = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
          throw new Error(e.error?.message ?? `Search failed (HTTP ${res.status})`);
        }
        const j = (await res.json()) as { results?: Item[] };
        return (j.results ?? []).map(norm);
      }
      if (provider === "firecrawl") {
        const res = await fetch("https://api.firecrawl.dev/v2/search", {
          method: "POST",
          signal,
          headers: { "content-type": "application/json", ...(opts.apiKey ? { authorization: `Bearer ${opts.apiKey}` } : {}) },
          body: JSON.stringify({ query: q, limit: 6 }),
        });
        if (!res.ok) {
          const e = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(e.error ? `Firecrawl: ${e.error.split(". ")[0]}. Add a search key in Settings → Connectors.` : `Search failed (HTTP ${res.status})`);
        }
        const j = (await res.json()) as { data?: { web?: Item[] } | Item[] };
        const items = Array.isArray(j.data) ? j.data : (j.data?.web ?? []);
        return items.map(norm);
      }
      if (provider === "tinyfish") {
        if (!opts.apiKey) throw new Error("TinyFish needs a free API key");
        const res = await fetch(`https://api.search.tinyfish.ai?query=${encodeURIComponent(q)}`, { signal, headers: { "X-API-Key": opts.apiKey } });
        if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
        const j = (await res.json()) as { results?: Item[] };
        return (j.results ?? []).map(norm);
      }
      if (provider === "exa") {
        if (!opts.apiKey) throw new Error("Exa needs an API key");
        const res = await fetch("https://api.exa.ai/search", {
          method: "POST",
          signal,
          headers: { "content-type": "application/json", "x-api-key": opts.apiKey },
          body: JSON.stringify({ query: q, numResults: 6, contents: { text: { maxCharacters: 400 } } }),
        });
        if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
        const j = (await res.json()) as { results?: (Item & { text?: string })[] };
        return (j.results ?? []).map((x) => norm({ ...x, snippet: x.text }));
      }
      if (provider === "brave") {
        if (!opts.apiKey) throw new Error("Brave needs an API key");
        const res = await fetch(`https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=6`, {
          signal,
          headers: { "X-Subscription-Token": opts.apiKey, accept: "application/json" },
        });
        if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
        const j = (await res.json()) as { web?: { results?: Item[] } };
        return (j.web?.results ?? []).map(norm);
      }
      if (!opts.apiKey) throw new Error("Tavily needs an API key");
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${opts.apiKey}` },
        body: JSON.stringify({ query: q, max_results: 6 }),
      });
      if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
      const j = (await res.json()) as { results?: Item[] };
      return (j.results ?? []).map(norm);
    },
  };
}

type Item = { title?: string; url?: string; description?: string; snippet?: string; content?: string };
const norm = (x: Item): SearchResult => ({ title: x.title ?? x.url ?? "", url: x.url ?? "", snippet: (x.description ?? x.snippet ?? x.content ?? "").slice(0, 400) });
