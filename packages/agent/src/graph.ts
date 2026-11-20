import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, SystemMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { Annotation, END, interrupt, MessagesAnnotation, START, StateGraph, type BaseCheckpointSaver } from "@langchain/langgraph";
import { outgoingText } from "./guard";
import { decide, type Decision, type ToolCallInfo } from "./policy";
import { systemPrompt, untrusted } from "./prompt";
import type { Services } from "./services";
import { fillArgs, redact, type Vault } from "./vault";
import { wrapIfUntrusted, type GuardedTool } from "./tools";

/** What the graph pauses with. The API turns these into Approvals / questions in the app. */
export type Pause =
  | {
      type: "question";
      question: string;
      why: string;
      options: string[];
      acceptFiles?: boolean;
      /** Several questions asked together: the app shows them all at once. */
      batch?: { id: string; index: number; all: { question: string; why: string; options: string[]; acceptFiles?: boolean }[] };
    }
  | { type: "approval"; tool: string; args: Record<string, unknown>; reason: string }
  | { type: "handoff"; reason: string }
  | { type: "plan"; title: string; plan: string; steps: string[] }
  | { type: "connect"; toolkit: string; reason: string };

/** What the app sends back to resume. */
export type Resume =
  | { answer: string; fileIds?: string[] }
  | { approved: boolean; args?: Record<string, unknown> }
  | { handedBack: true };

export const CaseState = Annotation.Root({
  ...MessagesAnnotation.spec,
  userId: Annotation<string>,
  caseId: Annotation<string>,
  system: Annotation<string>({ reducer: (_, b) => b, default: () => "" }),
  sentThisRun: Annotation<number>({ reducer: (a, b) => a + b, default: () => 0 }),
  steps: Annotation<number>({ reducer: (a, b) => a + b, default: () => 0 }),
});
type S = typeof CaseState.State;

export const MAX_MODEL_STEPS = 24;

export interface BuildOptions {
  model: BaseChatModel;
  tools: GuardedTool[];
  services: Services;
  checkpointer: BaseCheckpointSaver;
  /** Testing phase: form submits always ask. */
  testingLocks?: boolean;
  today?: () => string;
  /** Encrypted personal fields. Placeholders are filled inside tools; outputs are masked. */
  vault?: Vault;
}

export function buildCaseGraph(o: BuildOptions) {
  const byName = new Map(o.tools.map((t) => [t.tool.name, t]));
  if (!o.model.bindTools) throw new Error("This model doesn't support tool calling");
  const model = o.model.bindTools(o.tools.map((t) => t.tool));

  /** 1. Intake: gather everything before the model plans anything. Runs every time a case starts or resumes. */
  async function intake(state: S): Promise<Partial<S>> {
    const { services: sv, userId, caseId } = { services: o.services, ...state };
    const [settings, memory, past, brief, files, record] = await Promise.all([
      sv.settings.get(userId),
      sv.memory.list(userId),
      sv.cases.pastSummaries(userId, caseId),
      sv.cases.brief(caseId),
      sv.files.list(caseId),
      sv.cases.get(caseId),
    ]);
    const index = memory.find((m) => m.path === "MEMORY.md")?.content ?? "";
    const rest = memory.filter((m) => m.path !== "MEMORY.md").map((m) => `## ${m.path}\n${m.content}`).join("\n\n");
    const mask = (t: string) => (o.vault ? redact(t, o.vault) : Promise.resolve(t));
    const fileText = files.length
      ? untrusted("case files", await mask(files.map((f) => `### ${f.name}\n${f.text.slice(0, 6000)}`).join("\n\n")))
      : "No files attached yet.";
    const safeBrief = await mask(brief);

    const system = systemPrompt({
      today: o.today?.() ?? new Date().toDateString(),
      userName: settings.userName,
      mode: settings.mode,
      memoryIndex: index,
      memoryFiles: rest,
      pastCases: past,
      caseBrief: `${record.title} — ${record.brand} (${record.kind}), stage ${record.stage}.\nOrder: ${record.orderRef ?? "unknown"}\nApproved recipients: ${record.allowedRecipients.join(", ") || "none yet"}${record.activePlan ? `\n\n${record.activePlan}` : ""}\n\n${safeBrief}\n\nFiles:\n${fileText}`,
      tools: o.tools.map((t) => t.tool.name),
      vaultFields: o.vault ? await o.vault.available() : [],
    });
    await sv.events.log(caseId, "run_started", { mode: settings.mode });
    return { system };
  }

  /** 2. The model decides the next step. */
  async function agent(state: S): Promise<Partial<S>> {
    if (state.steps >= MAX_MODEL_STEPS) {
      return {
        messages: [new AIMessage("I've reached the step limit for this run. I'll pick this up on the next check.")],
      };
    }
    const reply = await model.invoke([new SystemMessage(state.system), ...state.messages]);
    // Some OpenAI-compatible servers reuse or omit response ids; the messages reducer merges
    // messages with the same id, which would silently overwrite an earlier turn. Make each unique.
    reply.id = crypto.randomUUID();
    return { messages: [reply], steps: 1 };
  }

  /**
   * 3. Guarded tool execution.
   * Every call is checked by the policy first. All pauses (questions, approvals, handoffs) happen
   * BEFORE any tool runs, so resuming a paused node never repeats a side effect.
   */
  async function tools(state: S): Promise<Partial<S>> {
    const last = state.messages.at(-1) as AIMessage;
    const calls = last.tool_calls ?? [];
    const [settings, record, sentToday] = await Promise.all([
      o.services.settings.get(state.userId),
      o.services.cases.get(state.caseId),
      o.services.cases.sentToday(state.caseId),
    ]);
    const tainted = state.messages.slice(-6).some((m) => typeof m.content === "string" && m.content.includes("<untrusted"));

    type Planned = { id: string; name: string; args: Record<string, unknown>; g?: GuardedTool; d: Decision; resume?: Resume };
    let sends = 0;
    const planned: Planned[] = calls.map((c) => {
      const g = byName.get(c.name);
      if (!g) return { id: c.id!, name: c.name, args: c.args, d: { kind: "deny", reason: "Unknown tool." } };
      const info: ToolCallInfo = {
        name: c.name,
        effect: g.effect,
        ...g.target?.(c.args),
        taintedArgs: tainted && g.effect !== "read" && g.effect !== "draft",
        text: outgoingText(c.args),
      };
      const d = decide(info, {
        mode: settings.mode,
        paused: settings.paused,
        memoryAuto: settings.memoryAuto,
        publicPosts: settings.publicPosts,
        testingLocks: o.testingLocks ?? true,
        allowedRecipients: record.allowedRecipients,
        allowedDomains: record.allowedDomains,
        sentThisRun: state.sentThisRun + sends,
        sentToday,
      });
      if (["private_send", "public_post", "form_submit"].includes(g.effect)) sends++;
      return { id: c.id!, name: c.name, args: c.args, g, d };
    });

    // Pause for everything that needs the user, in order. On resume, interrupt() returns the
    // stored answers and execution continues below.
    // Models sometimes name the field differently; never show "undefined" as a question.
    const asQuestion = (a: Record<string, unknown>) => ({
      question: String(a.question ?? a.title ?? a.text ?? a.prompt ?? "").trim(),
      why: String(a.why ?? ""),
      options: (a.options as string[]) ?? [],
      acceptFiles: Boolean(a.accept_files),
    });
    const asks = planned.filter((p) => p.name === "ask_user" && asQuestion(p.args).question);
    const batch = asks.length > 1 ? { id: asks[0].id, all: asks.map((a) => asQuestion(a.args)) } : undefined;
    for (const p of planned) {
      if (p.name === "ask_user") {
        if (!asks.includes(p)) continue; // no question text: sent back to the model below
        p.resume = interrupt<Pause, Resume>({
          type: "question",
          ...asQuestion(p.args),
          ...(batch ? { batch: { ...batch, index: asks.indexOf(p) } } : {}),
        });
      } else if (p.name === "request_handoff") {
        p.resume = interrupt<Pause, Resume>({ type: "handoff", reason: String(p.args.reason) });
      } else if (p.name === "request_connector") {
        p.resume = interrupt<Pause, Resume>({ type: "connect", toolkit: String(p.args.toolkit), reason: String(p.args.why ?? "") });
      } else if (p.name === "propose_plan") {
        const legacy = Array.isArray(p.args.steps) ? (p.args.steps as unknown[]).map((s, i) => `${i + 1}. ${String(s)}`).join("\n") : "";
        const steps = Array.isArray(p.args.steps) ? (p.args.steps as unknown[]).map(String).filter(Boolean).slice(0, 8) : [];
        p.resume = interrupt<Pause, Resume>({ type: "plan", title: String(p.args.title ?? "Plan"), plan: String(p.args.plan ?? legacy), steps });
      } else if (p.d.kind === "ask") {
        p.resume = interrupt<Pause, Resume>({ type: "approval", tool: p.name, args: p.args, reason: p.d.reason });
      }
    }

    const out: BaseMessage[] = [];
    let sent = 0;
    for (const p of planned) {
      const reply = (content: string) => out.push(new ToolMessage({ tool_call_id: p.id, content }));

      if (p.name === "ask_user") {
        if (!p.resume) {
          reply('ask_user needs a "question": the short text to show the user. Call it again with one.');
          continue;
        }
        const r = p.resume as { answer: string; fileIds?: string[] };
        reply(
          `The user answered: ${r.answer}` +
            (r.fileIds?.length ? `\nThey uploaded ${r.fileIds.length} file(s): ${r.fileIds.join(", ")}. Read them with case_files.` : ""),
        );
        continue;
      }
      if (p.name === "request_handoff") {
        reply("The user finished and handed the browser back. Take a fresh snapshot before continuing.");
        continue;
      }
      if (p.name === "request_connector") {
        const r = p.resume as { approved: boolean };
        reply(
          r?.approved
            ? `The user connected ${p.args.toolkit}. Go ahead with the step that needed it.`
            : `The user chose not to connect ${p.args.toolkit}. Continue without it: draft the message for them to send themselves, or ask what they'd prefer.`,
        );
        continue;
      }
      if (p.name === "propose_plan") {
        const r = p.resume as { approved: boolean; args?: { plan?: string; note?: string } };
        const plan = r?.args?.plan ?? String(p.args.plan ?? "");
        if (r?.approved) reply(`The user approved the plan${r.args?.plan ? " (with their edits)" : ""}. Follow it:\n\n${plan}`);
        else reply(`The user wants a different plan${r?.args?.note ? `: ${r.args.note}` : ""}. Revise it and propose it again.`);
        continue;
      }
      if (p.d.kind === "deny") {
        reply(`Not done: ${p.d.reason}`);
        await o.services.events.log(state.caseId, "tool_denied", { tool: p.name, reason: p.d.reason });
        continue;
      }
      let args = p.args;
      if (p.d.kind === "ask") {
        const r = p.resume as { approved: boolean; args?: Record<string, unknown> };
        if (!r?.approved) {
          reply("The user declined this action. Suggest a different next step or ask what they'd prefer.");
          await o.services.events.log(state.caseId, "tool_declined", { tool: p.name });
          continue;
        }
        args = r.args ?? args; // the user may have edited the draft
      }

      await o.services.events.log(state.caseId, "tool_started", { tool: p.name, effect: p.g!.effect });
      try {
        const realArgs = o.vault ? await fillArgs(args, o.vault) : args;
        const result = await p.g!.tool.invoke(realArgs);
        if (["private_send", "public_post", "form_submit"].includes(p.g!.effect)) sent++;
        await o.services.events.log(state.caseId, "tool_finished", { tool: p.name, effect: p.g!.effect });
        const text = wrapIfUntrusted(p.g!, result);
        reply(o.vault ? await redact(text, o.vault) : text);
      } catch (e) {
        await o.services.events.log(state.caseId, "tool_failed", { tool: p.name, error: String(e) });
        const msg = e instanceof Error ? e.message : String(e);
        reply(`The tool failed: ${o.vault ? await redact(msg, o.vault) : msg}. Don't retry the same call more than once.`);
      }
    }
    return { messages: out, sentThisRun: sent };
  }

  const route = (state: S) => {
    const last = state.messages.at(-1);
    return last instanceof AIMessage && last.tool_calls?.length && state.steps < MAX_MODEL_STEPS ? "tools" : END;
  };

  return new StateGraph(CaseState)
    .addNode("intake", intake)
    .addNode("agent", agent)
    .addNode("tools", tools)
    .addEdge(START, "intake")
    .addEdge("intake", "agent")
    .addConditionalEdges("agent", route, ["tools", END])
    .addEdge("tools", "agent")
    .compile({ checkpointer: o.checkpointer });
}
