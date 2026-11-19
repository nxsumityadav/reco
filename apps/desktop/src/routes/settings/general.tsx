import { ComputerIcon, Moon02Icon, Sun03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { Segmented } from "@/components/segmented";
import type { AutonomyMode } from "@/lib/store";
import { modeMeta, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Row, Section, SettingsHeader } from "./layout";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router";

export function GeneralSettings() {
  const { mode, setMode, theme, setTheme, paused, setPaused } = useStore();
  const navigate = useNavigate();

  return (
    <>
      <SettingsHeader title="General" />

      <Section title="Autonomy">
        <div className="grid gap-3 sm:grid-cols-3" role="radiogroup">
          {(Object.keys(modeMeta) as AutonomyMode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={cn(
                "lift flex flex-col items-start gap-3 rounded-2xl bg-card p-4 text-left ring-1",
                mode === m ? "ring-2 ring-primary" : "ring-border/60 hover:bg-accent/40",
              )}
            >
              <span
                className={cn(
                  "mt-0.5 inline-flex size-4 flex-none items-center justify-center rounded-full border",
                  mode === m ? "border-primary bg-primary text-primary-foreground" : "border-input",
                )}
              >
                {mode === m && <Icon icon={Tick02Icon} className="size-2.5" strokeWidth={3} />}
              </span>
              <span>
                <span className="block text-[14px] font-medium">{modeMeta[m].label}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{modeMeta[m].description}</span>
              </span>
            </button>
          ))}
        </div>
        <Row
          label="Pause all agents"
          hint="Nothing is sent until you resume"
          control={<Switch checked={paused} onCheckedChange={setPaused} />}
        />
      </Section>

      <Section title="Setup">
        <Row
          label="Run setup again"
          hint="Pick your model, search, browser and apps"
          control={
            <Button variant="outline" size="sm" onClick={() => navigate("/welcome")}>
              Open
            </Button>
          }
        />
      </Section>

      <Section title="Appearance">
        <Segmented
          value={theme}
          onChange={setTheme}
          ariaLabel="Appearance"
          options={[
            { value: "system", label: <><Icon icon={ComputerIcon} className="size-3.5" />System</> },
            { value: "light", label: <><Icon icon={Sun03Icon} className="size-3.5" />Light</> },
            { value: "dark", label: <><Icon icon={Moon02Icon} className="size-3.5" />Dark</> },
          ]}
        />
      </Section>
    </>
  );
}
