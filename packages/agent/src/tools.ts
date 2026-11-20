import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { BRAND_FIELDS, checkContact, findBrand, NATIONAL_CHANNELS } from "./brands";
import type { Effect } from "./policy";
import { untrusted } from "./prompt";
import type { BrowserSession, Services } from "./services";

/** A tool plus what it does to the world. Effects are assigned here, never by the model. */
export interface GuardedTool {
  tool: StructuredToolInterface;
  effect: Effect;
  /** Pulls recipients / URL out of the arguments so the policy can check them. */
  target?: (args: Record<string, unknown>) => { recipients?: string[]; url?: string };
  /** Output comes from outside the user's own words and must be wrapped as untrusted. */
  untrustedOutput?: string;
}

const SKILLS_DIR = fileURLToPath(new URL("../skills/", import.meta.url));

export interface RunScope {
  userId: string;
  caseId: string;
  services: Services;
  browser: { session: BrowserSession | null };
}

/** Tools Reco ships with: memory, skills, artifacts, clarifying questions, search, browser. */
export function builtInTools(s: RunScope): GuardedTool[] {
  const { services, userId, caseId } = s;

  const tools: GuardedTool[] = [
    {
      effect: "read",
      tool: tool(
        async () => {
          const files = await services.memory.list(userId);
          return files.map((f) => `## ${f.path}\n${f.content}`).join("\n\n") || "No memory yet.";
        },
        { name: "memory_view", description: "Read all of the user's memory files.", schema: z.object({}) },
      ),
    },
    {
      effect: "memory",
      tool: tool(
        async ({ path, content }) => {
          await services.memory.write(userId, path, content, "agent");
          return `Saved ${path}.`;
        },
        {
          name: "memory_write",
          description:
            "Create or replace one memory file. Keep files short. Paths: profile.md, preferences.md, brands/<brand>.md, cases/<case>.md. Also update MEMORY.md so it links every file.",
          schema: z.object({
            path: z.string().regex(/^(MEMORY\.md|[a-z0-9][a-z0-9_\-/]*\.md)$/, "lowercase path ending in .md"),
            content: z.string().max(4000),
          }),
        },
      ),
    },
    {
      effect: "memory",
      tool: tool(
        async ({ paths }) => {
          if (!services.memory.remove) return "Deleting memory isn't available here.";
          const done: string[] = [];
          for (const p of paths) {
            if (p === "MEMORY.md") continue;
            await services.memory.remove(userId, p);
            done.push(p);
          }
          return done.length ? `Deleted ${done.join(", ")}. Update MEMORY.md so it no longer links them.` : "Nothing deleted.";
        },
        {
          name: "memory_delete",
          description:
            "Delete memory files when the user asks you to forget something. Use memory_view first to find the paths. To forget one fact, rewrite the file with memory_write instead.",
          schema: z.object({ paths: z.array(z.string().regex(/^[a-z0-9][a-z0-9_\-/]*\.md$/)).min(1).max(50) }),
        },
      ),
    },
    {
      effect: "draft",
      tool: tool(async () => "(waiting for the user's OK on the plan)", {
        name: "propose_plan",
        description:
          "Show the user your plan for this case as a short document and wait for their OK before contacting anyone. They can edit it, approve it, or ask for changes. Propose again if the plan changes.",
        schema: z.object({
          title: z.string().max(80).describe("The outcome, e.g. 'Get the Thomson TV panel repaired under warranty'"),
          steps: z
            .array(z.string().max(90))
            .min(1)
            .max(8)
            .describe("The to-do list you'll tick off as you work: 3–6 short actions, e.g. 'Email Thomson consumer care', 'Follow up after 3 days'."),
          plan: z
            .string()
            .max(4000)
            .describe(
              "Markdown with these sections, each brief and specific: '## Goal' (the outcome and by when), '## What I know' (facts from the user, files and email, with dates and amounts), '## Approach' (numbered actions: who, which channel, what you'll ask for and cite), '## If they don't respond' (the escalation ladder with timings: grievance officer, public post, National Consumer Helpline, e-Daakhil), '## What I need from you' (only if anything), '## Done when' (what counts as resolved).",
            ),
        }),
      }),
    },
    {
      effect: "read",
      tool: tool(
        async ({ name }) => {
          const safe = name.replace(/[^a-z0-9-]/g, "");
          try {
            return await readFile(`${SKILLS_DIR}${safe}.md`, "utf8");
          } catch {
            const list = (await readdir(SKILLS_DIR)).map((f) => f.replace(/\.md$/, ""));
            return `No skill named "${safe}". Available: ${list.join(", ")}`;
          }
        },
        {
          name: "load_skill",
          description: "Load a playbook: india-escalation, grievance-letter, public-post.",
          schema: z.object({ name: z.string() }),
        },
      ),
    },
    {
      effect: "read",
      untrustedOutput: "case files",
      tool: tool(
        async () => {
          const files = await services.files.list(caseId);
          return files.map((f) => `### ${f.name} [file_id: ${f.id}] (${f.origin === "you" ? "from the user" : "made by Reco"})\n${f.text}`).join("\n\n") || "No files.";
        },
        { name: "case_files", description: "Read the text of every file attached to or produced in this case.", schema: z.object({}) },
      ),
    },
    {
      effect: "draft",
      tool: tool(
        async ({ name, kind, content }) => {
          const a = await services.artifacts.create(caseId, { name, kind, content });
          return `Artifact created (${a.id}). The user can see it in the case.`;
        },
        {
          name: "create_artifact",
          description: "Save a document the user can see and reuse: an email draft, a complaint letter, a post draft, a summary.",
          schema: z.object({
            name: z.string().max(120),
            kind: z.enum(["email", "doc", "post", "form"]),
            content: z.string().max(20000),
          }),
        },
      ),
    },
  ];

  tools.push(
    {
      effect: "read",
      tool: tool(
        async ({ name }) => {
          const b = findBrand(await services.brands.list(), name);
          if (!b) return `No record for "${name}". Find its official site with web_search, then save contacts with brand_update.`;
          const lines = BRAND_FIELDS.map((f) => {
            const c = b[f];
            return `- ${f}: ${c ? `${c.value} (source: ${c.sourceUrl}, checked ${c.verifiedAt})` : "unknown"}`;
          });
          return `${b.name} — ${b.sector}. Official domains: ${b.domains.join(", ")}\n${lines.join("\n")}\n\nNational channels: Consumer Helpline ${NATIONAL_CHANNELS.consumerHelpline.tollFree} / ${NATIONAL_CHANNELS.consumerHelpline.shortCode}, ${NATIONAL_CHANNELS.consumerHelpline.web}; e-Daakhil ${NATIONAL_CHANNELS.eDaakhil.web}`;
        },
        {
          name: "brand_lookup",
          description: "Get a brand's known contacts: support, grievance officer, nodal officer, X handle, LinkedIn, CIN, directors. Each comes with its source.",
          schema: z.object({ name: z.string().max(80) }),
        },
      ),
    },
    {
      effect: "memory",
      tool: tool(
        async ({ name, field, value, source_url }) => {
          const b = findBrand(await services.brands.list(), name);
          if (!b) return `No record for "${name}".`;
          const problem = checkContact(b, field, value, source_url);
          if (problem) return `Not saved: ${problem}`;
          await services.brands.update(b.name, field, { value, sourceUrl: source_url, verifiedAt: new Date().toISOString().slice(0, 10) });
          return `Saved ${field} for ${b.name}.`;
        },
        {
          name: "brand_update",
          description:
            "Save a contact you found for a brand. The source must be the brand's own site or a government registry (MCA, consumerhelpline.gov.in). Emails must be on the brand's own domain.",
          schema: z.object({
            name: z.string().max(80),
            field: z.enum(BRAND_FIELDS as [string, ...string[]]).transform((f) => f as (typeof BRAND_FIELDS)[number]),
            value: z.string().max(300),
            source_url: z.string().url(),
          }),
        },
      ),
    },
  );

  if (services.search) {
    const search = services.search;
    tools.push({
      effect: "read",
      untrustedOutput: "web search",
      tool: tool(
        async ({ query }) => {
          const r = await search.query(query);
          return r.map((x) => `- ${x.title} (${x.url})\n  ${x.snippet}`).join("\n") || "No results.";
        },
        {
          name: "web_search",
          description: "Search the web for brand policies, grievance officer contacts, consumer rules.",
          schema: z.object({ query: z.string().max(300) }),
        },
      ),
    });
  }

  if (services.browser) {
    const start = services.browser.start;
    const session = async () => (s.browser.session ??= await start(caseId));
    tools.push(
      {
        effect: "read",
        untrustedOutput: "web page",
        target: (a) => ({ url: String(a.url) }),
        tool: tool(async ({ url }) => (await session()).open(url), {
          name: "browser_open",
          description: "Open a URL in the case's isolated cloud browser. Returns an accessibility snapshot with refs like @e3.",
          schema: z.object({ url: z.string().url() }),
        }),
      },
      {
        effect: "read",
        untrustedOutput: "web page",
        tool: tool(async ({ ref, value }) => (await session()).fill(ref, value), {
          name: "browser_fill",
          description: "Type into a field by ref. Never use for passwords, OTPs, card, bank, Aadhaar or PAN.",
          schema: z.object({ ref: z.string(), value: z.string().max(2000) }),
        }),
      },
      {
        effect: "read",
        untrustedOutput: "web page",
        tool: tool(async ({ ref }) => (await session()).click(ref), {
          name: "browser_click",
          description: "Click a link, tab or option by ref. Not for Submit buttons: use browser_submit.",
          schema: z.object({ ref: z.string() }),
        }),
      },
      {
        // Sharing one of the user's files with a website counts as sending it.
        effect: "form_submit",
        untrustedOutput: "web page",
        target: (a) => ({ url: String(a.page_url) }),
        tool: tool(
          async ({ ref, file_id }) => {
            const f = (await services.files.list(caseId)).find((x) => x.id === file_id);
            if (!f?.path) return `No file ${file_id} in this case. Ask the user to upload it with ask_user.`;
            return (await session()).upload(ref, f.path);
          },
          {
            name: "browser_upload",
            description: "Attach one of this case's files to a file field on the page.",
            schema: z.object({ ref: z.string(), file_id: z.string(), page_url: z.string().url() }),
          },
        ),
      },
      {
        effect: "form_submit",
        untrustedOutput: "web page",
        target: (a) => ({ url: String(a.page_url) }),
        tool: tool(async ({ ref }) => (await session()).click(ref), {
          name: "browser_submit",
          description: "Press the Submit button of a form. Policy decides whether the user must approve.",
          schema: z.object({ ref: z.string(), page_url: z.string().url() }),
        }),
      },
    );
  }

  // Clarifying questions and handoffs are handled by the graph (interrupts), but the model
  // needs to see them as tools.
  tools.push(
    {
      effect: "read",
      tool: tool(async () => "(answered by the user)", {
        name: "ask_user",
        description:
          "Ask the user one short question with 2–4 short options. The user sees only the question and the options, so the question must stand on its own. Set accept_files when you need a document (invoice, receipt, photo, PDF); they can upload it with their answer.",
        schema: z.object({
          question: z.string().max(160).describe("Plain, specific, under 15 words. No preamble."),
          why: z.string().max(200).optional().describe("For the record only; not shown to the user."),
          options: z.array(z.string().max(80)).max(4),
          accept_files: z.boolean().optional(),
        }),
      }),
    },
    {
      effect: "draft",
      tool: tool(async () => "(waiting for the user to connect the app)", {
        name: "request_connector",
        description:
          "Ask the user to connect an app you need: gmail (read order emails, write to brands), twitter, linkedin, reddit, googledrive. Use it when an app tool fails because no account is connected, or before you start work that needs one. Reco pauses until they connect or decline.",
        schema: z.object({
          toolkit: z.enum(["gmail", "twitter", "linkedin", "reddit", "googledrive"]),
          why: z.string().max(140).describe("One short line the user sees, e.g. 'To find your Flipkart order email and write to Thomson from your Gmail.'"),
        }),
      }),
    },
    {
      effect: "account",
      tool: tool(async () => "(handed to the user)", {
        name: "request_handoff",
        description: "Hand the browser to the user for a login, OTP or CAPTCHA. Reco waits until they hand it back.",
        schema: z.object({ reason: z.string().max(200) }),
      }),
    },
  );

  return tools;
}

/**
 * Composio tools. We list the exact actions Reco may use and classify each one; anything
 * else the toolkit offers is not loaded.
 */
export const COMPOSIO_ACTIONS: Record<string, { effect: Effect; to?: string }> = {
  GMAIL_FETCH_EMAILS: { effect: "read" },
  GMAIL_FETCH_MESSAGE_BY_THREAD_ID: { effect: "read" },
  GMAIL_GET_ATTACHMENT: { effect: "read" },
  GMAIL_SEND_EMAIL: { effect: "private_send", to: "recipient_email" },
  GMAIL_REPLY_TO_THREAD: { effect: "private_send", to: "recipient_email" },
  GMAIL_CREATE_EMAIL_DRAFT: { effect: "draft" },
  TWITTER_CREATION_OF_A_POST: { effect: "public_post" },
  LINKEDIN_CREATE_LINKED_IN_POST: { effect: "public_post" },
  REDDIT_CREATE_REDDIT_POST: { effect: "public_post" },
};

export async function composioTools(apiKey: string, userId: string): Promise<GuardedTool[]> {
  const { Composio } = await import("@composio/core");
  const { LangchainProvider } = await import("@composio/langchain");
  const composio = new Composio({ apiKey, provider: new LangchainProvider() });
  const loaded = (await composio.tools.get(userId, { tools: Object.keys(COMPOSIO_ACTIONS) })) as unknown as StructuredToolInterface[];

  return loaded.map((t) => {
    const spec = COMPOSIO_ACTIONS[t.name] ?? { effect: "external" as const };
    return {
      tool: t,
      effect: spec.effect,
      untrustedOutput: spec.effect === "read" ? "email" : undefined,
      target: spec.to
        ? (a: Record<string, unknown>) => {
            const v = a[spec.to!];
            const extra = ["cc", "bcc", "extra_recipients"].flatMap((k) => (Array.isArray(a[k]) ? (a[k] as string[]) : []));
            return { recipients: [...(typeof v === "string" ? [v] : []), ...extra] };
          }
        : undefined,
    };
  });
}

/** Tools from user-added MCP servers. Always treated as external: they ask before running. */
export async function mcpTools(servers: { name: string; url: string; token?: string }[]): Promise<GuardedTool[]> {
  if (!servers.length) return [];
  const { MultiServerMCPClient } = await import("@langchain/mcp-adapters");
  const client = new MultiServerMCPClient({
    mcpServers: Object.fromEntries(
      servers.map((s) => [s.name, { url: s.url, headers: s.token ? { Authorization: `Bearer ${s.token}` } : undefined }]),
    ),
  });
  const loaded = await client.getTools();
  return loaded.map((t) => ({ tool: t, effect: "external" as const, untrustedOutput: "MCP server" }));
}

export function wrapIfUntrusted(g: GuardedTool, output: unknown): string {
  const text = typeof output === "string" ? output : JSON.stringify(output);
  return g.untrustedOutput ? untrusted(g.untrustedOutput, text) : text;
}
