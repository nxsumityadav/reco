import { Folder01Icon, Mail01Icon } from "@hugeicons/core-free-icons";
import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";
import { toast } from "sonner";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { errorText, isTauri } from "@/lib/native";
import { crashReportsEnabled, sendReport, setCrashReports } from "@/lib/report";
import { Row, Section, SettingsHeader } from "./layout";

export function PrivacySettings() {
  const [crash, setCrash] = useState(crashReportsEnabled);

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
    </>
  );
}
