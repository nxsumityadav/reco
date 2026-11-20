import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowUp02Icon,
  Brain02Icon,
  Cancel01Icon,
  CheckListIcon,
  Mic01Icon,
  PencilEdit01Icon,
  PencilEdit02Icon,
  Tick02Icon,
} from "@hugeicons/core-free-icons";
import type { ComponentProps } from "react";
import { Bar, Button, Check, Collapse, Field, Stage, Stream, Swap, Text, Window, type Act } from "@/kit";
import "./demo.css";

// A warranty case in the Reco Mac app. Beats: the person types what went
// wrong and sends it; Reco reads the invoice; its answer streams in with an
// email to Flipkart waiting for approval (the Approvals count goes to 1); the
// cursor approves it, Send goes busy then Sent; Flipkart's reply lands at the
// foot of the thread and the case status says the visit is booked.
// Plays once when it scrolls into view; the still is the payoff.
//
// Real strings: the message, Reco's answer, the email card (title, recipient,
// body, Send), Flipkart's reply, the case title and its status. The other
// cases in the sidebar are brand marks and placeholder lines.

const MESSAGE = "My Samsung TV from Flipkart won't turn on. It's 7 months old.";
const ANSWER =
  "Your invoice shows a 1 year warranty, so Flipkart has to repair or replace it. I drafted an email to their support team.";
const ANSWER_WORDS = ANSWER.split(" ").length;
const EMAIL =
  "Order OD43281907 · Samsung 43\" Crystal 4K. The TV stopped powering on 7 months after delivery, within warranty. Please book a technician visit or a replacement within 7 days.";

type Phase = "idle" | "reading" | "answer";
type Send = "ready" | "busy" | "sent";
type S = { draft: string; sent: boolean; phase: Phase; words: number; card: boolean; send: Send; reply: boolean };

const initial: S = { draft: "", sent: false, phase: "idle", words: 0, card: false, send: "ready", reply: false };
const poster: S = { draft: "", sent: true, phase: "answer", words: ANSWER_WORDS, card: true, send: "sent", reply: true };

async function script(a: Act<S>) {
  await a.wait(600);
  a.mark("type");
  await a.type("draft", MESSAGE, { interval: 30 });
  await a.wait(350);
  a.mark("send");
  a.put({ sent: true, draft: "" });
  await a.wait(400);
  a.put({ phase: "reading" });
  await a.wait(1300);
  a.mark("answer");
  a.put({ phase: "answer" });
  for (let i = 1; i <= ANSWER_WORDS; i++) {
    a.put({ words: i });
    await a.wait(42);
  }
  await a.wait(250);
  a.put({ card: true });
  await a.wait(1500);
  a.mark("approve");
  await a.click({ at: "send", x: 0.55, y: 0.55 });
  a.put({ send: "busy" });
  await a.wait(1000);
  a.put({ send: "sent" });
  await a.wait(1400);
  a.mark("reply");
  a.put({ reply: true });
  await a.move({ wide: { x: 990, y: 470 }, compact: { x: 330, y: 490 } });
  await a.wait(3000);
}

type IconData = ComponentProps<typeof HugeiconsIcon>["icon"];
const I = ({ icon, size = 16 }: { icon: IconData; size?: number }) => (
  <HugeiconsIcon icon={icon} size={size} strokeWidth={1.6} className="rd-icon" aria-hidden />
);

function Logo({ id, size = 20, ext = "png" }: { id: string; size?: number; ext?: string }) {
  return <img src={`/logos/${id}.${ext}`} alt="" width={size} height={size} className="rd-logo" draggable={false} />;
}

function Sidebar({ pending }: { pending: number }) {
  return (
    <div className="rd-side">
      <div className="rd-brand">
        <img src="/logo.svg" alt="" width={20} height={20} draggable={false} />
        <span>Reco</span>
      </div>
      <nav className="rd-nav">
        <span className="rd-nav__item">
          <I icon={PencilEdit02Icon} />
          New case
        </span>
        <span className="rd-nav__item">
          <I icon={CheckListIcon} />
          Approvals
          <span className="rd-count" data-on={pending > 0 || undefined}>
            {Math.max(pending, 1)}
          </span>
        </span>
        <span className="rd-nav__item">
          <I icon={Brain02Icon} />
          Memory
        </span>
      </nav>
      <div className="rd-cases">
        <span className="rd-cases__label">Cases</span>
        <span className="rd-case" data-selected>
          <Logo id="flipkart" size={18} />
          <span className="rd-case__title">Samsung TV replacement</span>
        </span>
        {[
          ["amazon", 92],
          ["swiggy", 74],
          ["airtel", 104],
          ["myntra", 66],
        ].map(([id, w]) => (
          <span className="rd-case" key={id}>
            <Logo id={String(id)} size={18} />
            <Bar w={Number(w)} h={6} r={3} tone={3} />
          </span>
        ))}
      </div>
    </div>
  );
}

const STATUS: Record<string, { label: string; tone: "warn" | "wait" | "ok" }> = {
  new: { label: "New", tone: "wait" },
  approve: { label: "Needs your approval", tone: "warn" },
  waiting: { label: "Waiting on Flipkart", tone: "wait" },
  booked: { label: "Visit booked", tone: "ok" },
};

export default function RecoDemo() {
  return (
    <Stage
      width={1040}
      height={500}
      compact={{ below: 760, width: 358, height: 520 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      cursor={{ at: { wide: { x: 990, y: 470 }, compact: { x: 330, y: 490 } } }}
      tokens={{
        "--ss-font": "'Inter Variable', ui-sans-serif, system-ui, sans-serif",
        "--ss-accent": "#5048e5",
        "--ss-text-strong": "#2a2724",
        "--ss-text": "#7b756e",
        "--ss-icon": "#7b756e",
        "--ss-canvas": "#f4f2ee",
        "--ss-surface": "#fcfbf9",
      }}
      className="rd"
    >
      {(s, _rect, layout) => {
        const status = s.reply ? "booked" : s.send === "sent" ? "waiting" : s.card ? "approve" : "new";
        const st = STATUS[status]!;
        const pending = s.card && s.send !== "sent" ? 1 : 0;
        return (
          <Window
            className="rd-win"
            sidebar={layout === "wide" ? <Sidebar pending={pending} /> : undefined}
            sidebarWidth={232}
            title={layout === "wide" ? "Samsung TV replacement" : undefined}
            toolbar={
              <span className="rd-status" data-tone={st.tone}>
                <Swap id={status}>{st.label}</Swap>
              </span>
            }
          >
            <div className="rd-body">
              <div className="rd-thread">
                {/* An earlier exchange, as placeholder: it is pushed up and
                    out as the case grows */}
                <div className="rd-past">
                  <Bar w={170} h={30} r={15} tone={1} className="rd-past__q" />
                  <Bar w="72%" h={7} r={4} tone={2} />
                  <Bar w="64%" h={7} r={4} tone={2} />
                  <Bar w="38%" h={7} r={4} tone={2} />
                </div>
                <div className="rd-past">
                  <Bar w={210} h={30} r={15} tone={1} className="rd-past__q" />
                  <Bar w="78%" h={7} r={4} tone={2} />
                  <Bar w="54%" h={7} r={4} tone={2} />
                </div>

                <Collapse open={s.sent} reveal="drop" from="below">
                  <div className="rd-me">
                    <Text wrap>{MESSAGE}</Text>
                  </div>
                </Collapse>

                <Collapse open={s.phase === "reading"}>
                  <span className="rd-reading">Reading your invoice</span>
                </Collapse>

                <Collapse open={s.phase === "answer"}>
                  <Stream className="rd-answer" text={ANSWER} count={s.words} />
                </Collapse>

                <Collapse open={s.card} reveal="drop">
                  <div className="rd-card" data-done={s.send === "sent" || undefined}>
                    <div className="rd-card__head">
                      <Logo id="gmail" ext="svg" size={22} />
                      <div className="rd-card__who">
                        <span className="rd-card__title">Email Flipkart support</span>
                        <span className="rd-card__to">From your Gmail</span>
                      </div>
                    </div>
                    <p className="rd-card__body">{EMAIL}</p>
                    <div className="rd-card__actions">
                      <Button
                        variant="primary"
                        data-target="send"
                        className="rd-send"
                        data-state={s.send}
                        icon={s.send === "busy" ? <Check on={false} pending size={14} /> : <I icon={Tick02Icon} size={14} />}
                      >
                        {s.send === "sent" ? "Sent" : s.send === "busy" ? "Sending" : "Send"}
                      </Button>
                      <span className="rd-ghost" data-hide={s.send !== "ready" || undefined}>
                        <I icon={PencilEdit01Icon} />
                      </span>
                      <span className="rd-ghost" data-hide={s.send !== "ready" || undefined}>
                        <I icon={Cancel01Icon} />
                      </span>
                    </div>
                  </div>
                </Collapse>

                <Collapse open={s.reply} reveal="drop" from="below">
                  <div className="rd-reply">
                    <Logo id="flipkart" size={24} />
                    <div className="rd-reply__text">
                      <span className="rd-reply__title">Flipkart replied</span>
                      <span className="rd-reply__line">Technician visit booked for Saturday, 10 am to 2 pm.</span>
                    </div>
                    <Check on={s.reply} size={18} className="rd-reply__check" />
                  </div>
                </Collapse>
              </div>

              <Field
                className="rd-composer"
                value={s.draft}
                placeholder="Tell Reco what went wrong"
                focused={!s.sent}
                trailing={
                  <span className="rd-composer__tools">
                    <I icon={Mic01Icon} />
                    <span className="rd-composer__send" data-ready={s.draft ? true : undefined}>
                      <I icon={ArrowUp02Icon} size={14} />
                    </span>
                  </span>
                }
              />
            </div>
          </Window>
        );
      }}
    </Stage>
  );
}
