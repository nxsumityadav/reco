import { ArrowRight01Icon, CancelCircleIcon, PackageRemoveIcon, ReturnRequestIcon, Shield01Icon } from "@hugeicons/core-free-icons";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { Composer } from "@/components/composer";
import { Icon } from "@/components/icon";
import { Logo } from "@/components/reco";
import { errorText } from "@/lib/native";
import { useRunner } from "@/lib/runner";

const starters = [
  { icon: Shield01Icon, label: "Warranty claim", prompt: "My ___ from ___ stopped working and the brand won't honour the warranty." },
  { icon: ReturnRequestIcon, label: "Refund not received", prompt: "I returned ___ to ___ on ___ but haven't received my refund." },
  { icon: CancelCircleIcon, label: "Cancel a subscription", prompt: "Cancel my ___ subscription and refund the last charge." },
  { icon: PackageRemoveIcon, label: "Wrong or damaged item", prompt: "I received a damaged / wrong ___ from ___." },
];

function greeting(name: string) {
  const h = new Date().getHours();
  const g = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return name ? `${g}, ${name.split(" ")[0]}` : g;
}

export function HomeRoute() {
  const { api, state } = useRunner();
  const navigate = useNavigate();
  const [model, setModel] = useState<string>();
  const pending = state?.approvals.length ?? 0;

  return (
    <div className="flex flex-1 flex-col items-center overflow-y-auto px-4 sm:px-6">
      <div className="flex w-full max-w-[680px] flex-1 flex-col justify-center pb-[12vh]">
        <div className="mb-7 flex flex-col items-center gap-4 text-center">
          <Logo className="size-9" />
          <div>
            <div className="font-serif text-[28px] leading-tight font-medium tracking-[-0.01em] sm:text-[32px]">{greeting(state?.settings.profile.name ?? "")}</div>
            <div className="mt-1 text-[15px] text-muted-foreground">Tell Reco what a brand owes you. It keeps at it until it's sorted.</div>
          </div>
        </div>

        <Composer
          autoFocus
          minRows={3}
          model={model}
          onModel={setModel}
          disabled={!api}
          placeholder="Describe the problem: what you bought, from whom, and what went wrong"
          onSubmit={async (text, files) => {
            if (!api) return;
            try {
              const up = files.length ? await api.upload(files) : [];
              const c = await api.createCase(text, up.map((f) => f.id));
              if (model) await api.patchCase(c.id, { model });
              navigate(`/cases/${c.id}`);
            } catch (e) {
              toast.error(errorText(e));
            }
          }}
        />

        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {starters.map((s) => (
            <button
              key={s.label}
              type="button"
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-secondary/70 px-3 text-[13px] text-secondary-foreground transition-colors hover:bg-secondary"
              onClick={() => window.dispatchEvent(new CustomEvent("reco:prefill", { detail: s.prompt }))}
            >
              <Icon icon={s.icon} className="size-3.5 text-muted-foreground" />
              {s.label}
            </button>
          ))}
        </div>

        {pending > 0 && (
          <Link
            to="/approvals"
            className="group mx-auto mt-10 inline-flex items-center gap-2 rounded-full bg-secondary px-3.5 py-1.5 text-[13px] text-secondary-foreground transition-colors hover:bg-accent"
          >
            <span className="size-1.5 rounded-full bg-primary" />
            {pending} {pending === 1 ? "thing needs" : "things need"} your OK
            <Icon icon={ArrowRight01Icon} className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </Link>
        )}
      </div>
    </div>
  );
}
