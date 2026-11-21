/**
 * Stand-ins for the outside world in the cloud tests: an OpenAI-compatible model that follows a
 * script, the person's Gmail through Composio, and api.telegram.org. No network needed.
 */
import { createServer, type Server } from "node:http";
import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { guardComposio } from "@reco/agent";

const servers: Server[] = [];
export const closeAll = () => servers.forEach((s) => s.close());

export type Msg = { content?: string; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] };
export const call = (id: string, name: string, args: unknown): Msg => ({ tool_calls: [{ id, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}

/** A scripted model. Records who called (bearer, x-reco-user). */
export async function fakeModel(script: Msg[]) {
  const seen: { auth?: string; user?: string; tools: boolean }[] = [];
  let i = 0;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const parsed = JSON.parse(body || "{}");
      seen.push({ auth: req.headers.authorization, user: req.headers["x-reco-user"] as string | undefined, tools: !!parsed.tools });
      // Calls without tools are memory learning / thread folding: nothing to learn.
      const msg: Msg = parsed.tools ? (script[i++] ?? { content: "Done for now." }) : { content: JSON.stringify({ updates: [] }) };
      const reply = { id: `r${i}`, object: "chat.completion", created: 0, model: "glm5.3-flash", choices: [{ index: 0, finish_reason: msg.tool_calls ? "tool_calls" : "stop", message: { role: "assistant", content: msg.content ?? null, tool_calls: msg.tool_calls } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } };
      if (!parsed.stream) {
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify(reply));
      }
      res.setHeader("content-type", "text/event-stream");
      const send = (delta: unknown, finish: string | null = null) => res.write(`data: ${JSON.stringify({ id: reply.id, object: "chat.completion.chunk", created: 0, model: "m", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      send({ role: "assistant", content: msg.content ?? "" });
      (msg.tool_calls ?? []).forEach((t, index) => send({ tool_calls: [{ index, ...t }] }));
      send({}, reply.choices[0].finish_reason);
      res.end("data: [DONE]\n\n");
    });
  });
  return { url: `${await listen(server)}/v1`, seen, served: () => i };
}

/** The person's Gmail, through Composio: the same tool names and policy classes as the real ones. */
export function fakeGmail(inbox: Record<string, unknown>[] = []) {
  const executed: { slug: string; args: Record<string, unknown> }[] = [];
  const schema = (props: Record<string, unknown>) => ({ type: "object", properties: props });
  const defs = [
    { slug: "GMAIL_FETCH_EMAILS", description: "Search Gmail", input: schema({ query: { type: "string" } }) },
    { slug: "GMAIL_FETCH_MESSAGE_BY_THREAD_ID", description: "Read a thread", input: schema({ thread_id: { type: "string" } }) },
    { slug: "GMAIL_REPLY_TO_THREAD", description: "Reply in a Gmail thread", input: schema({ thread_id: { type: "string" }, recipient_email: { type: "string" }, message_body: { type: "string" } }) },
    { slug: "GMAIL_SEND_EMAIL", description: "Send an email", input: schema({ recipient_email: { type: "string" }, subject: { type: "string" }, body: { type: "string" } }) },
  ];
  const execute = async (slug: string, args: Record<string, unknown>) => {
    executed.push({ slug, args });
    if (slug === "GMAIL_FETCH_EMAILS") return { successful: true, data: { messages: inbox.length ? inbox : [{ threadId: "t1", from: "support@samsung.com", subject: "Re: TV repair", body: "We can send a technician on Monday. Please confirm." }] } };
    if (slug === "GMAIL_FETCH_MESSAGE_BY_THREAD_ID") return { successful: true, data: { messages: [{ from: "support@samsung.com", body: "Please share your invoice number." }] } };
    return { successful: true, data: { id: "sent1" } };
  };
  const load = async () =>
    defs.map((d) =>
      guardComposio(tool(async (args: Record<string, unknown>) => JSON.stringify(await execute(d.slug, args)), { name: d.slug, description: d.description, schema: d.input as Record<string, unknown> } as never) as unknown as StructuredToolInterface),
    );
  /** For the mail watcher (no AI): the client's tools.execute. */
  const client = async () => ({ tools: { execute: async (slug: string, body: Record<string, unknown>) => execute(slug, (body.arguments ?? {}) as Record<string, unknown>) } });
  return { load, client, executed };
}

/** api.telegram.org: records every method call the bot makes. */
export async function fakeTelegram() {
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  let id = 1000;
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const method = req.url!.split("/").pop()!;
      calls.push({ method, body: JSON.parse(body || "{}") });
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ ok: true, result: method === "getMe" ? { username: "reco_test_bot" } : { message_id: id++ } }));
    });
  });
  const base = await listen(server);
  return { base, calls, sent: () => calls.filter((c) => c.method === "sendMessage").map((c) => String(c.body.text)) };
}
