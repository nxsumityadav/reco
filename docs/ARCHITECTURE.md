# Reco architecture

Reco is a personal agent that works on one kind of job only: getting a brand to honour a
warranty, refund, cancellation or replacement. The user describes the problem once; the
agent keeps at it 24/7, escalating step by step, until it is resolved.

## Shape

```
 Mac app (Tauri 2)                  Vercel (API + agent)                 Supabase
 ───────────────────                ─────────────────────                ─────────
 React + shadcn UI      ── HTTPS ─▶ Hono API                 ◀── SQL ──▶ Postgres + RLS
 Approvals, memory,                  LangGraph.js case graph               cases, events,
 settings, chat                      ├─ Composio tools (Gmail, X,          actions, memories,
                                     │   LinkedIn, Reddit)                 graph checkpoints
 Holds only the user's               ├─ Browser: agent-browser in          Auth (email code)
 Supabase session                    │   Vercel Sandbox                    Vault (BYO keys)
                                     └─ Memory tools (markdown files)
                                                   ▲
                       wake-ups ── pg_cron (timers) / Composio triggers (new reply)
```

The agent never runs inside the desktop app. It runs server-side so it keeps working when
the laptop is closed. The app is the control panel: start cases, approve actions, edit memory.

## Stack

| Concern | Choice | Notes |
|---|---|---|
| Desktop | Tauri 2, React 19, Vite, TypeScript | DMG via GitHub Releases; `tauri-plugin-updater` for updates |
| UI | shadcn/ui (Radix, customized tokens), Lucide icons | Inter for UI, Source Serif 4 for display and agent replies |
| API | Hono on Vercel | Thin: auth check, start/resume graphs, webhooks |
| Agent | LangGraph.js (on LangChain.js) | State graph per case, `interrupt()` for approvals, Postgres checkpointer |
| Models | User's own key (Anthropic, OpenAI, Google, OpenRouter) | Encrypted in Supabase Vault, decrypted only inside the run |
| Actions | Composio (`@composio/langchain`) | Per-user connected accounts; tokens stay with Composio |
| Browser | `agent-browser` in Vercel Sandbox (`remote-agent-browser`) | One sandbox per task, wiped after; locally runs `agent-browser` directly |
| Memory | Markdown files per user in Postgres | `MEMORY.md` index loaded every run; view/create/edit tools |
| Search | Firecrawl (keyless default), or the user's key for TinyFish, Tavily, Exa and others | `packages/agent/src/search.ts` |
| Personal data | Vault fields (`{{vault.phone}}`) filled inside tools, masked in output | The model never sees phone, address, PIN |
| Brand directory | Official domains seeded; contacts saved only from the brand's site or MCA / NCH, with source URL | `packages/agent/src/brands.ts` |
| Wake-ups | Supabase `pg_cron` + Composio triggers | No extra queue vendor; works on self-hosted Supabase too |
| Telemetry | PostHog | Disclosed, anonymous, toggle in Settings; never case content |

Why LangGraph rather than a hand-rolled loop: a case is a long-lived state machine
(draft → approve → send → wait days → read reply → decide). LangGraph's checkpointer and
`interrupt()` model this directly, and the graph state lives in our own Postgres.

Why not Langbase: it is a hosted platform, which conflicts with self-hosting production on
our own VPS and with open-sourcing the project.

Vercel's Agent Bridge / UI SDK (Nov 2026) was considered: it only drives apps built with
its own components, so it cannot fill a brand's warranty form. `agent-browser` can.

## Environments

| | Desktop | API | DB / Auth |
|---|---|---|---|
| Local | `pnpm desktop` | `pnpm api` | Supabase cloud project `reco-dev` (no Docker) |
| Staging | staging build | Vercel preview | Supabase cloud `reco-staging` |
| Production | DMG release | Vercel production | Self-hosted Supabase on our VPS |

Same migrations (`supabase/migrations`) everywhere. Only env vars change.

## Autonomy modes

| Mode | Private (emails to brands) | Public (posts) | Form submit | Money / settlement |
|---|---|---|---|---|
| Ask every time (default) | ask | ask | ask | ask |
| Auto private | auto | ask | ask | ask |
| Full auto | auto | auto | auto* | ask |

\* During testing, form submission is locked to "ask". Logins, OTPs and CAPTCHAs are
always handed to the user; the agent never sees passwords.

## Security rules

- Every table has row-level security keyed on `auth.uid()`.
- The desktop app holds only the user's Supabase session (in the macOS keychain). No service
  keys, no Composio key, no model keys ship in the app.
- Brand replies, web pages and emails are untrusted input. They cannot change recipients,
  autonomy mode or memory on their own; recipients are pinned per case.
- Every outgoing action is written to `case_events` before and after it runs (audit log).
- One sandbox per browser task, egress-restricted, destroyed afterwards.
- A global "pause all agents" switch is checked before every side effect.

## Escalation ladder (India)

1. Brand support (email / chat form)
2. Grievance officer (required for e-commerce entities under the Consumer Protection
   (E-Commerce) Rules, 2020)
3. Public post (X, LinkedIn, Reddit)
4. National Consumer Helpline (drafted; user submits)
5. e-Daakhil consumer commission filing (drafted; user submits)

## Agent harness (`packages/agent`)

```
START → intake → agent ⇄ tools → END
          │        │       │
          │        │       └─ policy.decide() on every call → allow / ask (interrupt) / deny
          │        └─ model with the user's own key, system prompt with guardrails
          └─ memory, past cases, files, brief, vault field names — before any planning
```

- **Intake first.** Every run starts by loading memory, past cases, case files and the timeline. Files and brand text are wrapped as `<untrusted>`.
- **Clarifying questions.** `ask_user` pauses the graph with a question and options; the answer resumes it.
- **Approvals.** `policy.ts` decides per call from the autonomy mode, pause switch, pinned recipients, approved sites, rate limits and taint. Pauses happen before any tool runs, so resuming never repeats a side effect.
- **Vault.** Placeholders are filled inside tools; every tool result is masked before the model sees it.
- **Citations.** The prompt requires `[n]` markers and a source list for every factual claim; the app renders them as clickable chips.
- **Tests.** `pnpm --filter @reco/agent test` covers policy, interrupts, edits, declines, pause, prompt injection, vault masking and brand-contact checks.

## Local mode (what ships today)

```
Reco.app (Tauri)
 ├─ Rust: reads keys from the Keychain, starts the runner with a per-launch token
 │        RECO_SECRETS (env only) · RECO_TOKEN · RECO_PORT · RECO_DATA_DIR
 └─ node Resources/runner.mjs  (apps/runner, bundled with esbuild)
      ├─ Hono API on 127.0.0.1, bearer token on every request, SSE for live updates
      ├─ LangGraph agent from packages/agent, checkpoints in checkpoints.json
      ├─ Files: ~/Library/Application Support/app.reco.desktop/
      │    cases.json · threads/ · files/ · memory/*.md · brands.json · audit/
      ├─ Browser: agent-browser (headed Chrome on this Mac), screenshots for the app
      ├─ Search: TinyFish / Tavily / Exa / Brave / Firecrawl, first one with a key
      └─ Apps: Composio (connect flow opens the provider's sign-in page)
```

- No Supabase or Vercel in local mode. They come with Reco Cloud (sign-in, sync, 24/7).
- Needs Node.js on the Mac and `brew install agent-browser && agent-browser install` for the browser.
- Every key is verified with a real request before it's saved (`save_service_key`, `save_provider`).
- Tests: `pnpm --filter @reco/agent test`, `pnpm --filter @reco/runner build && pnpm --filter @reco/runner test`.
