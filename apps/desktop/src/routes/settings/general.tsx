import { ComputerIcon, Moon02Icon, Sun03Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import { Icon } from "@/components/icon";
import { AccentPicker } from "@/components/accent-picker";
import { Combobox } from "@/components/combobox";
import { ACCENTS, FONTS, GOOGLE_FONTS, READING, fontLabel, fontStack, type AccentId, type ReadingId } from "@/lib/appearance";
import { Segmented } from "@/components/segmented";
import type { AutonomyMode } from "@/lib/store";
import { modeMeta, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Row, Section, SettingsHeader } from "./layout";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router";

export function GeneralSettings() {
  const { mode, setMode, theme, setTheme, paused, setPaused, appearance, setAppearance } = useStore();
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
                "lift flex flex-col items-start gap-1.5 rounded-2xl bg-card p-4 text-left ring-1",
                mode === m ? "ring-2 ring-primary" : "ring-border/60 hover:bg-accent/40",
              )}
            >
              {/* The check and the name share a row; what it means sits underneath. */}
              <span className="flex items-center gap-2">
                <span
                  className={cn(
                    "inline-flex size-4 flex-none items-center justify-center rounded-full border",
                    mode === m ? "border-primary bg-primary text-primary-foreground" : "border-input",
                  )}
                >
                  {mode === m && <Icon icon={Tick02Icon} className="size-2.5" strokeWidth={3} />}
                </span>
                <span className="text-[14px] font-medium">{modeMeta[m].label}</span>
              </span>
              <span className="block text-[13px] leading-relaxed text-muted-foreground">{modeMeta[m].description}</span>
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
        <Row
          label="Interface font"
          hint="Menus, buttons and everything you type."
          control={
            <Combobox
              className="w-56"
              value={fontLabel(appearance.font)}
              options={[
                ...(Object.keys(FONTS) as (keyof typeof FONTS)[]).map((f) => ({ value: FONTS[f].label })),
                ...GOOGLE_FONTS.map((g) => ({ value: g })),
              ]}
              onChange={(label) => {
                const built = (Object.keys(FONTS) as (keyof typeof FONTS)[]).find((f) => FONTS[f].label === label);
                if (built) setAppearance({ font: built });
                else if (GOOGLE_FONTS.includes(label)) setAppearance({ font: `g:${label}` });
              }}
            />
          }
        />
        <Row
          label="Reco's replies"
          hint="How replies, plans and headings read."
          control={
            <Segmented
              value={appearance.reading}
              onChange={(v) => setAppearance({ reading: v as ReadingId })}
              ariaLabel="Reply typeface"
              options={(Object.keys(READING) as ReadingId[]).map((r) => ({
                value: r,
                label: <span style={{ fontFamily: r === "serif" ? READING.serif.stack : fontStack(appearance.font) }}>{READING[r].label}</span>,
              }))}
            />
          }
        />
        <Row
          label="Accent colour"
          hint="Buttons, links and highlights."
          control={
            <div className="flex items-center gap-2" role="radiogroup" aria-label="Accent colour">
              {(Object.keys(ACCENTS) as AccentId[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  role="radio"
                  aria-checked={appearance.accent === a}
                  aria-label={ACCENTS[a].label}
                  title={ACCENTS[a].label}
                  onClick={() => setAppearance({ accent: a })}
                  className={cn(
                    "inline-flex size-7 items-center justify-center rounded-full transition-transform hover:scale-110",
                    appearance.accent === a && "ring-2 ring-foreground/70 ring-offset-2 ring-offset-background",
                  )}
                  style={{ background: ACCENTS[a].swatch }}
                >
                  {appearance.accent === a && <Icon icon={Tick02Icon} className="size-3.5 text-white" strokeWidth={2.4} />}
                </button>
              ))}
              <AccentPicker active={appearance.accent === "custom"} color={appearance.customAccent} onChange={(hex) => setAppearance({ accent: "custom", customAccent: hex })} />
            </div>
          }
        />
      </Section>
    </>
  );
}
