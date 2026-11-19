# Security policy

Reco acts on people's email, social accounts and personal details, so we take security reports seriously.

## Reporting a vulnerability

Email **wrk.sumit@gmail.com** with the subject `Security: <short summary>`.

Please include what you found, steps to reproduce, and the impact you think it has. Don't open a public issue for security problems, and don't access other people's data while testing.

We'll acknowledge within 2 working days and keep you updated until it's fixed.

## What's in scope

- The Mac app (`apps/desktop`), including the Rust layer that stores keys in the macOS Keychain
- The API (`apps/api`) and the agent harness (`packages/agent`)
- Database policies (`supabase/migrations`)

Of particular interest: anything that lets content from a brand's email, a web page or an MCP server make the agent act without the user's approval; anything that exposes vault fields (phone, address, PIN) or API keys to the model, the UI or logs; and row-level security gaps.

## How Reco protects users

- Model, Composio, browser and search keys are tested in native code and stored in the macOS Keychain; the web layer never reads them back.
- Personal details are placeholders to the model (`{{vault.phone}}`) and are filled in only inside tools; tool output is masked before the model reads it.
- Every tool call passes a policy check in code (`packages/agent/src/policy.ts`) that enforces the user's autonomy setting, pinned recipients, approved sites, rate limits and the global pause.
- Untrusted text is wrapped and treated as data. Actions shaped by it always need the user's OK.
