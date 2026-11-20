# Reco

A personal agent that gets brands to honour warranties, refunds, cancellations and replacements. You describe the problem once; Reco gathers the evidence, writes to the brand, escalates step by step and keeps at it, around the clock, until it's sorted.

> Early testing with a small group. Expect rough edges.

## What's here

| Path | What |
|---|---|
| `apps/desktop` | Mac app: Tauri 2, React, shadcn/ui, Hugeicons |
| `apps/api` | API on Vercel (Hono) |
| `packages/agent` | Agent harness: LangGraph.js, policy layer, tools, vault |
| `supabase/migrations` | Database schema with row-level security |
| `docs/ARCHITECTURE.md` | How it fits together |

## Run it locally

Needs Node 22+, pnpm 10, Rust (stable) and Xcode command line tools.

```bash
pnpm install
pnpm desktop          # Mac app in dev mode
pnpm --filter @reco/agent test
```

Copy `.env.example` to `.env.local` and fill in your Supabase dev project.

## Help and support

Questions, feedback or anything not working: **wrk.sumit@gmail.com**

Security issues: see [SECURITY.md](SECURITY.md).

## Data credits

- Indian states and cities: [GeoNames](https://www.geonames.org), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Bundled in `apps/desktop/src/data/india-places.json`.
