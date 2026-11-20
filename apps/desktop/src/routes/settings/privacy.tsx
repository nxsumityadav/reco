import { Folder01Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { toast } from "sonner";
import { useNavigate } from "react-router";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { errorText, isTauri } from "@/lib/native";
import { crashReportsEnabled, sendReport, setCrashReports } from "@/lib/report";
import { useRunner } from "@/lib/runner";
import { Row, Section, SettingsHeader } from "./layout";

export function PrivacySettings() {
  const [crash, setCrash] = useState(crashReportsEnabled);
  const [confirm, setConfirm] = useState<"data" | "account" | null>(null);
  const { api, reload } = useRunner();
  const navigate = useNavigate();

  return (
    <>
      <SettingsHeader title="Privacy" />
      <Section title="Problem reports">
        <Row
          label="Offer to send a report when something breaks"
          hint="Errors only, never your cases, files or keys. Nothing is sent until you click Send."
          control={
            <Switch
              checked={crash}
              onCheckedChange={(v) => {
                setCrash(v);
                setCrashReports(v);
              }}
            />
          }
        />
        <div>
          <Button variant="outline" onClick={() => void sendReport()}>
            <Icon icon={Mail01Icon} className="size-3.5" />
            Send a report
          </Button>
        </div>
      </Section>
      <Section title="Your data" description="Cases, files and memory are plain files on this Mac. Keys are encrypted and only open on this Mac.">
        <div>
          <Button
            variant="outline"
            disabled={!isTauri}
            onClick={async () => {
              try {
                const dir = await invoke<string>("data_dir");
                const { revealItemInDir } = await import("@tauri-apps/plugin-opener");
                await revealItemInDir(dir);
              } catch (e) {
                toast.error(errorText(e));
              }
            }}
          >
            <Icon icon={Folder01Icon} className="size-3.5" />
            Show in Finder
          </Button>
        </div>
      </Section>
      <Section title="Delete">
        <Row
          label="Delete all data"
          hint="Every case, file, memory and history on this Mac. Your profile and keys stay."
          control={
            <Button variant="outline" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirm("data")}>
              Delete data
            </Button>
          }
        />
        <Row
          label="Delete account"
          hint="Everything above, plus your profile, saved keys and private details. Reco starts fresh."
          control={
            <Button variant="outline" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirm("account")}>
              Delete account
            </Button>
          }
        />
      </Section>
      <ConfirmDialog
        open={confirm === "data"}
        title="Delete all data?"
        body="Every case, file, memory and history on this Mac is deleted. Emails and posts already sent stay where they are. Your profile and keys stay. This can't be undone."
        confirm="Delete all data"
        destructive
        onConfirm={async () => {
          await api?.wipeData();
          await reload();
          toast("All data deleted");
          navigate("/", { replace: true });
        }}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "account"}
        title="Delete your account?"
        body="Everything goes: every case, file and memory, your profile, saved keys and private details. Emails and posts already sent stay where they are. This can't be undone."
        confirm="Delete everything"
        destructive
        onConfirm={async () => {
          await api?.deleteAll();
          if (isTauri) await invoke("delete_all_keys");
          await reload();
          navigate("/welcome", { replace: true });
          toast("Your account was deleted");
        }}
        onClose={() => setConfirm(null)}
      />
    </>
  );
}
