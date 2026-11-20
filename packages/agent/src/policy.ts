/**
 * The policy layer. Every tool call passes through `decide()` before it runs.
 *
 * The system prompt asks the model to behave; this file makes sure it does. A tool call the
 * model was talked into by a brand's email or a web page still hits these rules, because they
 * run in code, outside the model, on every call.
 */

import { screenOutgoing, sensitiveValue } from "./guard";

export type AutonomyMode = "ask" | "auto_private" | "auto";

/** What a tool can do to the world. Assigned per tool by us, never by the model. */
export type Effect =
  | "read" //          search Gmail, read a file, search the web, view memory
  | "draft" //         write an artifact or draft that nobody else sees
  | "memory" //        change the user's memory files
  | "private_send" //  email or DM a brand
  | "public_post" //   post on X / LinkedIn / Reddit
  | "form_submit" //   press Submit on a website
  | "money" //         accept a settlement, pay, agree to a refund amount
  | "account" //       log in, change account settings, delete anything
  | "external"; //     a tool from a user-added MCP server, or one we can't classify

export type Decision =
  | { kind: "allow" }
  | { kind: "ask"; reason: string }
  | { kind: "deny"; reason: string };

export interface PolicyContext {
  mode: AutonomyMode;
  paused: boolean;
  /** Hard lock during the testing phase; see docs/ARCHITECTURE.md. */
  testingLocks: boolean;
  /** Recipients the user approved for this case. Brands can't add to it. */
  allowedRecipients: string[];
  /** Domains the browser may open for this case. */
  allowedDomains: string[];
  /** Side effects already taken in this run, for rate limits. */
  sentThisRun: number;
  /** Counts toward the per-case daily cap. */
  sentToday: number;
  memoryAuto: boolean;
  /** The user's onboarding answer. False blocks every public post, in every mode. */
  publicPosts?: boolean;
}

export interface ToolCallInfo {
  name: string;
  effect: Effect;
  /** Present for sends: who it goes to. */
  recipients?: string[];
  /** Present for browser navigation and form submits. */
  url?: string;
  /** True when the arguments were built from untrusted content (brand reply, web page). */
  taintedArgs?: boolean;
  /** The text this call would send or type (message body, post, field value). */
  text?: string;
  /** Answers inside an existing thread or conversation (a reply, a comment, a DM back). */
  reply?: boolean;
}

export const LIMITS = {
  sendsPerRun: 3,
  sendsPerCasePerDay: 6,
} as const;

const SIDE_EFFECTS: Effect[] = ["memory", "private_send", "public_post", "form_submit", "money", "account", "external"];

function domainOf(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function emailDomain(addr: string): string {
  return addr.trim().toLowerCase().split("@").pop() ?? "";
}

function recipientAllowed(r: string, allowed: string[]): boolean {
  const x = r.trim().toLowerCase();
  return allowed.some((a) => {
    const y = a.trim().toLowerCase();
    // "@flipkart.com" allows the whole domain; anything else must match exactly.
    return y.startsWith("@") ? emailDomain(x) === y.slice(1) : x === y;
  });
}

export function decide(call: ToolCallInfo, ctx: PolicyContext): Decision {
  // Content guards run first, for every tool, in every mode: no setting turns them off.
  if (["private_send", "public_post", "form_submit"].includes(call.effect)) {
    const bad = screenOutgoing(call.text);
    if (bad) return { kind: "deny", reason: bad };
  }
  if (call.name === "browser_fill") {
    const secret = sensitiveValue(call.text);
    if (secret) return { kind: "deny", reason: `Reco never types ${secret} into a web page. Hand this field to the user.` };
  }

  // Reading and drafting never leave the user's account, so they always run.
  if (call.effect === "read" || call.effect === "draft") return { kind: "allow" };

  if (ctx.paused && SIDE_EFFECTS.includes(call.effect)) {
    return { kind: "deny", reason: "All agents are paused." };
  }

  if (call.effect === "public_post" && ctx.publicPosts === false) {
    return { kind: "deny", reason: "You chose never to post publicly. Change it in Settings → Autonomy." };
  }

  // Never automatic, in any mode.
  if (call.effect === "money") return { kind: "ask", reason: "Accepting money or a settlement always needs you." };
  if (call.effect === "account") return { kind: "ask", reason: "Logins and account changes always need you." };
  if (call.effect === "external") return { kind: "ask", reason: "Tools from MCP servers always ask before they run." };

  if (call.effect === "memory") {
    if (call.taintedArgs) return { kind: "ask", reason: "This memory came from a brand or website, so it needs your OK." };
    return ctx.memoryAuto ? { kind: "allow" } : { kind: "ask", reason: "Memory auto-update is off." };
  }

  // Sends, posts and submits from here on.
  if (ctx.sentThisRun >= LIMITS.sendsPerRun || ctx.sentToday >= LIMITS.sendsPerCasePerDay) {
    return { kind: "deny", reason: "Rate limit reached for this case. Reco will continue later." };
  }

  if (call.effect === "private_send") {
    const bad = (call.recipients ?? []).filter((r) => !recipientAllowed(r, ctx.allowedRecipients));
    if (!call.recipients?.length) return { kind: "deny", reason: "No recipient." };
    if (bad.length) return { kind: "ask", reason: `New recipient not approved for this case: ${bad.join(", ")}` };
  }

  if (call.effect === "form_submit" || call.url) {
    const d = call.url ? domainOf(call.url) : null;
    if (call.url && (!d || !ctx.allowedDomains.some((a) => d === a || d.endsWith(`.${a}`)))) {
      return { kind: "ask", reason: `Site not approved for this case: ${d ?? call.url}` };
    }
  }

  // Replies shaped by a brand's own message: in Full auto, answering that brand in the same thread
  // (to recipients already approved for this case) goes ahead; everything else still asks.
  const sameThreadReply = call.reply && (call.effect === "public_post" || call.effect === "private_send");
  if (call.taintedArgs && !(ctx.mode === "auto" && sameThreadReply)) {
    return { kind: "ask", reason: "This action was shaped by text from a brand or website, so it needs your OK." };
  }

  switch (call.effect) {
    case "private_send":
      return ctx.mode === "ask" ? { kind: "ask", reason: "Your setting: ask every time." } : { kind: "allow" };
    case "public_post":
      return ctx.mode === "auto" ? { kind: "allow" } : { kind: "ask", reason: "Public posts need your OK in this mode." };
    case "form_submit":
      if (ctx.testingLocks) return { kind: "ask", reason: "Form submits always ask during testing." };
      return ctx.mode === "auto" ? { kind: "allow" } : { kind: "ask", reason: "Form submits need your OK in this mode." };
  }
  return { kind: "deny", reason: "Unknown effect." };
}
