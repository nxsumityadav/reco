import { Hono } from "hono";
import { cors } from "hono/cors";

// Vercel picks this up as a Hono app (zero-config). Routes are stubs until Supabase,
// LangGraph and Composio are wired in; see docs/ARCHITECTURE.md.
const app = new Hono();

app.use("*", cors({ origin: ["http://localhost:1420", "tauri://localhost", "http://tauri.localhost"] }));

app.get("/health", (c) => c.json({ ok: true, service: "reco-api", version: "0.1.0" }));

// POST /cases            start a case graph
// POST /actions/:id      approve / edit / skip a pending action, resumes the graph
// POST /hooks/composio   new email reply etc. resumes the waiting graph
// POST /hooks/cron       pg_cron wake-up for cases whose next_check_at has passed

export default app;
