import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { canVerify, FORUM_SITES, LEGAL_SOURCES, legalSourceOf } from "./legal";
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
  /** True when this call answers inside an existing thread (a reply, a comment, a DM conversation). */
  replyIn?: (args: Record<string, unknown>) => boolean;
}

/** Playbooks: next to the source in development, next to runner.mjs inside the app bundle. */
const SKILLS_DIR = [new URL("../skills/", import.meta.url), new URL("./skills/", import.meta.url)]
  .map((u) => fileURLToPath(u))
  .find((d) => existsSync(d)) ?? fileURLToPath(new URL("../skills/", import.meta.url));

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
        async ({ paths }) => {
          const all = await services.memory.list(userId);
          const files = paths?.length ? all.filter((f) => paths.includes(f.path)) : all;
          return files.map((f) => `## ${f.path}\n${f.content}`).join("\n\n") || (paths?.length ? `No memory files named ${paths.join(", ")}.` : "No memory yet.");
        },
        {
          name: "memory_view",
          description: "Read the user's memory files: the ones named in paths, or all of them. The prompt already has the index and the files that matter to this case.",
          schema: z.object({ paths: z.array(z.string()).max(20).optional() }),
        },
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
            "Create or replace one memory file. Keep files short. Paths: profile.md, preferences.md, playbook.md (lessons across brands), brands/<brand>.md (what works with that brand), cases/<case>.md. Also update MEMORY.md so it links every file.",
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
          description: "Load a playbook: india-escalation, grievance-letter, public-post, legal-research.",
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
          return (
            files
              .map((f) => `### ${f.name} [file_id: ${f.id}] (${f.origin === "you" ? "from the user" : "made by Reco"})${f.path ? `\nTo attach to an email: ${f.path}` : ""}\n${f.text}`)
              .join("\n\n") || "No files."
          );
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

    tools.push({
      effect: "read",
      untrustedOutput: "case law search",
      tool: tool(
        async ({ query, court }) => {
          const found = await Promise.all(
            court === "web"
              ? [search.query(`${query} judgment India court`).catch(() => [])]
              : (FORUM_SITES[court ?? "any"] ?? FORUM_SITES.any).map((d) => search.query(`${query} site:${d}`).catch(() => [])),
          );
          const seen = new Set<string>();
          const rows = found
            .flat()
            .filter((r) => !seen.has(r.url) && seen.add(r.url))
            .slice(0, 12)
            .map((r) => {
              const src = legalSourceOf(r.url);
              const label = { official: "official copy", fulltext: "full text", reporter: "news, find the judgment itself", other: "unknown site, find the judgment itself" }[src.kind];
              return `- ${r.title} (${r.url}) [${src.name}: ${label}]\n  ${r.snippet}`;
            });
          if (!rows.length) return "No judgments found. Try the parties' names, the statute section, or a narrower phrase.";
          return `${rows.join("\n")}\n\nBefore citing any of these, open the judgment on an official source and confirm it with legal_verify.`;
        },
        {
          name: "case_law_search",
          description:
            "Find Indian judgments, orders and statutes relevant to the case: Supreme Court, all High Courts, consumer commissions (NCDRC, state, district), tribunals (NCLT, NCLAT, TDSAT, NGT and others), on the courts' own sites, Indian Kanoon, AdvocateKhoj, CaseMine and LiveLaw, or the open web. Results are leads; verify each with legal_verify before relying on it.",
          schema: z.object({
            query: z.string().max(300).describe("Legal issue in plain words, e.g. 'refund defective television deficiency in service e-commerce'"),
            court: z.enum(["any", "supreme_court", "high_court", "consumer_commission", "tribunal", "statute", "databases", "web"]).optional(),
          }),
        },
      ),
    });
  }

  if (services.reader) {
    const reader = services.reader;
    tools.push({
      effect: "read",
      untrustedOutput: "court record",
      tool: tool(
        async ({ url, case_name, citation }) => {
          if (!canVerify(url)) {
            const ok = LEGAL_SOURCES.filter((s) => s.kind !== "reporter").map((s) => s.domain).join(", ");
            return `Not verified: ${legalSourceOf(url).name} reports on judgments but isn't the judgment itself. Find the same judgment on the court's own site or a full-text source (${ok}, or the court's .gov.in/.nic.in site) and verify that URL.`;
          }
          let page: { title: string; text: string };
          try {
            page = await reader.read(url);
          } catch (e) {
            return `Couldn't read ${url}: ${e instanceof Error ? e.message : String(e)}. Try the PDF link or another official copy.`;
          }
          const hay = page.text.toLowerCase().replace(/\s+/g, " ");
          const parties = case_name
            .split(/\s+(?:v(?:s|\.)?|versus)\.?\s+/i)
            .map((p) => p.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !["limited", "private", "others", "another", "india"].includes(w)))
            .filter((ws) => ws.length);
          const partyOk = parties.length > 0 && parties.every((ws) => ws.some((w) => hay.includes(w)));
          const citeOk = citation ? hay.includes(citation.toLowerCase().replace(/\s+/g, " ")) : undefined;
          const first = parties.flat().map((w) => hay.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
          const excerpt = page.text.replace(/\s+/g, " ").slice(Math.max(0, first - 400), first + 5600);
          const verdict = partyOk
            ? `VERIFIED on ${legalSourceOf(url).name} (${legalSourceOf(url).kind === "official" ? "official copy" : "full text; an official copy is better if you can find one"}): the parties match${citeOk === false ? ", but the citation you gave wasn't found in the text; cite the judgment by its parties, court and date instead" : ""}.`
            : "NOT VERIFIED: the parties' names weren't found on this page. Don't cite it until you find the matching judgment.";
          return `${verdict}\nTitle: ${page.title}\nURL: ${url}\n\n${excerpt}`;
        },
        {
          name: "legal_verify",
          description:
            "Open a judgment, order or statute on an official court or government site and check it is the case you mean. Returns VERIFIED or NOT VERIFIED and the text to quote from. Only cite verified judgments.",
          schema: z.object({
            url: z.string().url(),
            case_name: z.string().max(200).describe("Parties as 'A v. B'"),
            citation: z.string().max(80).optional().describe("Neutral or reporter citation, if known"),
          }),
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
export const COMPOSIO_ACTIONS: Record<string, { effect: Effect; to?: string; reply?: string }> = {
  // Email
  GMAIL_FETCH_EMAILS: { effect: "read" },
  GMAIL_FETCH_MESSAGE_BY_THREAD_ID: { effect: "read" },
  GMAIL_GET_ATTACHMENT: { effect: "read" },
  GMAIL_SEND_EMAIL: { effect: "private_send", to: "recipient_email" },
  GMAIL_REPLY_TO_THREAD: { effect: "private_send", to: "recipient_email", reply: "thread_id" },
  GMAIL_CREATE_EMAIL_DRAFT: { effect: "draft" },
  // X: posts, replies in a thread (reply__in__reply__to__tweet__id), replies found by search, DMs
  TWITTER_CREATION_OF_A_POST: { effect: "public_post", reply: "reply__in__reply__to__tweet__id" },
  TWITTER_RECENT_SEARCH: { effect: "read" },
  TWITTER_POST_LOOKUP_BY_POST_ID: { effect: "read" },
  TWITTER_USER_LOOKUP_ME: { effect: "read" },
  TWITTER_USER_LOOKUP_BY_USERNAME: { effect: "read" },
  TWITTER_GET_RECENT_DM_EVENTS: { effect: "read" },
  TWITTER_GET_DM_EVENTS_FOR_A_DM_CONVERSATION: { effect: "read" },
  TWITTER_SEND_A_NEW_MESSAGE_TO_A_USER: { effect: "private_send", to: "participant_id" },
  TWITTER_SEND_A_NEW_MESSAGE_TO_A_DM_CONVERSATION: { effect: "private_send", to: "dm_conversation_id", reply: "dm_conversation_id" },
  // LinkedIn: Composio offers posting only (no comments, comment reading or messages)
  LINKEDIN_CREATE_LINKED_IN_POST: { effect: "public_post" },
  // Reddit: posts and comment replies (Composio has no inbox or private messages)
  REDDIT_CREATE_REDDIT_POST: { effect: "public_post" },
  REDDIT_POST_REDDIT_COMMENT: { effect: "public_post", reply: "thing_id" },
  REDDIT_RETRIEVE_POST_COMMENTS: { effect: "read" },
  REDDIT_RETRIEVE_SPECIFIC_COMMENT: { effect: "read" },
};

/** Who a Composio send goes to, from its arguments (email address, X user or conversation, Reddit user). */
export function recipientsOf(toolName: string, args: Record<string, unknown>): string[] {
  const spec = COMPOSIO_ACTIONS[toolName];
  if (!spec?.to) return [];
  const v = args[spec.to];
  const extra = ["cc", "bcc", "extra_recipients"].flatMap((k) => (Array.isArray(args[k]) ? (args[k] as string[]) : []));
  return [...(typeof v === "string" || typeof v === "number" ? [String(v)] : []), ...extra];
}

/**
 * Loads the listed actions. If Composio rejects the batch (an action renamed or retired), loads
 * them one by one and leaves out only the ones it doesn't know, so one bad name can't take email
 * and social down with it.
 */
export async function loadEach<T>(slugs: string[], get: (slugs: string[]) => Promise<T[]>): Promise<T[]> {
  try {
    return await get(slugs);
  } catch {
    const each = await Promise.all(slugs.map((s) => get([s]).catch(() => [] as T[])));
    return each.flat();
  }
}

/**
 * `filesDir`: the only folder email attachments may come from (Reco's own case files). With it,
 * Composio takes a local path in file fields such as Gmail's `attachment` and uploads it at send
 * time; any other path on the Mac is refused by Composio's allowlist.
 */
/** Toolkits switched off for now (X needs Reco's own X developer app first). */
export const COMPOSIO_SOON = new Set(["TWITTER"]);

/** The Composio actions Reco loads (everything in COMPOSIO_ACTIONS except toolkits marked Soon). */
export const composioSlugs = () => Object.keys(COMPOSIO_ACTIONS).filter((k) => !COMPOSIO_SOON.has(k.split("_")[0]));

/** Classify a loaded Composio tool with Reco's policy effects. */
export function guardComposio(t: StructuredToolInterface): GuardedTool {
  const spec = COMPOSIO_ACTIONS[t.name] ?? { effect: "external" as const };
  return {
    tool: t,
    effect: spec.effect,
    untrustedOutput: spec.effect === "read" ? (t.name.startsWith("GMAIL") ? "email" : "social media") : undefined,
    target: spec.to ? (a: Record<string, unknown>) => ({ recipients: recipientsOf(t.name, a) }) : undefined,
    replyIn: spec.reply ? (a: Record<string, unknown>) => a[spec.reply!] != null && String(a[spec.reply!]).trim() !== "" : undefined,
  };
}

export async function composioTools(apiKey: string, userId: string, filesDir?: string): Promise<GuardedTool[]> {
  const { Composio } = await import("@composio/core");
  const { LangchainProvider } = await import("@composio/langchain");
  const composio = new Composio({
    apiKey,
    provider: new LangchainProvider(),
    ...(filesDir ? { dangerouslyAllowAutoUploadDownloadFiles: true, fileUploadDirs: [filesDir] } : {}),
  });
  const loaded = await loadEach(composioSlugs(), async (tools) => (await composio.tools.get(userId, { tools })) as unknown as StructuredToolInterface[]);
  return loaded.map(guardComposio);
}

/**
 * Reco's own Composio account, reached through the reco-composio function with the person's session:
 * the key stays on Reco's server and the person's apps are connected under their Reco account.
 */
export interface ComposioProxy {
  /** Tool definitions: slug, description and JSON-schema input. */
  tools(slugs: string[]): Promise<{ slug: string; description: string; input: Record<string, unknown> }[]>;
  execute(slug: string, args: Record<string, unknown>): Promise<unknown>;
}

export async function proxyComposioTools(proxy: ComposioProxy): Promise<GuardedTool[]> {
  const defs = await loadEach(composioSlugs(), (slugs) => proxy.tools(slugs));
  return defs.map((d) =>
    guardComposio(
      tool(async (args: Record<string, unknown>) => {
        const out = await proxy.execute(d.slug, args);
        return typeof out === "string" ? out : JSON.stringify(out);
      }, {
        name: d.slug,
        description: d.description.slice(0, 1024),
        schema: { type: "object", properties: {}, ...d.input } as Record<string, unknown>,
      }) as unknown as StructuredToolInterface,
    ),
  );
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
