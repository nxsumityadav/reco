import { Cancel01Icon, PencilEdit01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { BrandLogo, channelIcon } from "@/components/reco";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { errorText } from "@/lib/native";
import { useRunner, type Row } from "@/lib/runner";
import { cn } from "@/lib/utils";

type Approval = Extract<Row, { type: "approval" }>;

const channelLogo: Partial<Record<Approval["channel"], string>> = { x: "x", linkedin: "linkedin", reddit: "reddit", email: "gmail" };

// Which argument holds the text the user would want to edit, per tool family.
const BODY_KEYS = ["body", "text", "commentary", "content", "message"];
const TO_KEYS = ["recipient_email", "to", "page_url", "url"];

/** A step waiting for the user: who it goes to, what it says, approve / edit / skip. */
export function ActionCard({ caseId, row, bare }: { caseId: string; row: Approval; bare?: boolean }) {
  const { api } = useRunner();
  const bodyKey = BODY_KEYS.find((k) => typeof row.args[k] === "string");
  const toKey = TO_KEYS.find((k) => typeof row.args[k] === "string");
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(bodyKey ? String(row.args[bodyKey]) : "");
  const [busy, setBusy] = useState(false);
  const isPublic = row.channel === "x" || row.channel === "linkedin" || row.channel === "reddit";
  const over = row.channel === "x" && body.length > 280;
  const pending = row.status === "pending";

  const decide = async (approved: boolean) => {
    if (!api) return;
    setBusy(true);
    try {
      const args = approved && bodyKey && body !== row.args[bodyKey] ? { ...row.args, [bodyKey]: body } : undefined;
      await api.decide(caseId, row.id, approved, args);
      toast(approved ? (row.channel === "browser" ? "Submitting" : isPublic ? "Posting" : "Sending") : "Skipped");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const details = Object.entries(row.args).filter(([k, v]) => k !== bodyKey && k !== toKey && (typeof v === "string" || typeof v === "number") && String(v).length < 200);

  return (
    <div className={cn(!bare && "rounded-card bg-card p-4 ring-1 ring-border/70", !pending && "opacity-70")}>
      <div className="flex items-center gap-2.5">
        {channelLogo[row.channel] ? (
          <BrandLogo id={channelLogo[row.channel]} className="size-6 rounded-lg" />
        ) : (
          <span className="inline-flex size-6 items-center justify-center rounded-lg bg-secondary">
            <Icon icon={channelIcon[row.channel]} className="size-3.5" />
          </span>
        )}
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[13px] font-medium">{row.title}</div>
          {toKey && <div className="truncate text-[12px] text-muted-foreground">{String(row.args[toKey])}</div>}
        </div>
        {row.channel === "x" && pending && (
          <span className={cn("text-[11px] tabular-nums", over ? "text-destructive" : "text-muted-foreground")}>{280 - body.length}</span>
        )}
        {!pending && <span className="text-[12px] text-muted-foreground">{row.status === "approved" ? "Approved" : "Skipped"}</span>}
      </div>

      {pending && <p className="mt-2 text-[12px] text-muted-foreground">{row.reason}</p>}

      {bodyKey &&
        (editing ? (
          <textarea
            autoFocus
            value={body}
            onChange={(e) => setBody(e.target.value)}
            rows={6}
            className="mt-3 block w-full resize-none rounded-inner bg-secondary/60 p-3 text-[14px] leading-relaxed outline-none focus:ring-2 focus:ring-ring"
          />
        ) : (
          <p className="selectable mt-3 text-[14px] leading-relaxed whitespace-pre-wrap">{body}</p>
        ))}

      {details.length > 0 && (
        <dl className="mt-3 grid gap-1.5 rounded-inner bg-secondary/50 p-3 text-[13px] sm:grid-cols-[110px_1fr]">
          {details.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k.replace(/_/g, " ")}</dt>
              <dd className="selectable min-w-0 truncate font-medium">{String(v)}</dd>
            </div>
          ))}
        </dl>
      )}

      {pending && (
        <div className="mt-4 flex items-center gap-1">
          <Button disabled={over || busy} onClick={() => decide(true)}>
            <Icon icon={Tick02Icon} strokeWidth={2} />
            {row.channel === "browser" ? "Approve" : isPublic ? "Post" : row.channel === "email" ? "Send" : "Approve"}
          </Button>
          {bodyKey && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" className={cn("text-muted-foreground", editing && "bg-muted text-foreground")} onClick={() => setEditing(!editing)} aria-label="Edit">
                  <Icon icon={editing ? Tick02Icon : PencilEdit01Icon} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{editing ? "Done" : "Edit"}</TooltipContent>
            </Tooltip>
          )}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="icon" className="text-muted-foreground" disabled={busy} onClick={() => decide(false)} aria-label="Skip">
                <Icon icon={Cancel01Icon} />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Skip</TooltipContent>
          </Tooltip>
        </div>
      )}
    </div>
  );
}
