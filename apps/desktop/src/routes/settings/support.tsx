import { Copy01Icon, FavouriteIcon, Tick02Icon } from "@hugeicons/core-free-icons";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { Button } from "@/components/ui/button";
import { Section, SettingsHeader } from "./layout";

/** Where support goes: the maker's UPI ID. The QR is drawn on this Mac, nothing is fetched. */
export const UPI_ID = "84095685208@ybl";
const UPI_NAME = "Sumit Yadav";
const APPS = [
  { name: "PhonePe", host: "phonepe.com" },
  { name: "Google Pay", host: "pay.google.com" },
  { name: "Paytm", host: "paytm.com" },
  { name: "Navi", host: "navi.com" },
  { name: "BHIM", host: "bhimupi.org.in" },
  { name: "CRED", host: "cred.club" },
  { name: "Amazon Pay", host: "amazon.in" },
];
const upiLink = `upi://pay?pa=${UPI_ID}&pn=${encodeURIComponent(UPI_NAME)}&cu=INR&tn=${encodeURIComponent("Support Reco")}`;

export function SupportSettings() {
  const [svg, setSvg] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void QRCode.toString(upiLink, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#16151d", light: "#ffffff" } }).then(setSvg);
  }, []);

  const copy = async () => {
    await navigator.clipboard.writeText(UPI_ID);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <>
      <SettingsHeader title="Support Reco" description="Reco is free while it's early. If it helped, chip in to keep it running." />
      <Section>
        <div className="flex max-w-[520px] items-center gap-5 rounded-card bg-card p-4 ring-1 ring-border/70">
          <div className="size-32 flex-none overflow-hidden rounded-inner bg-white p-1.5" aria-label="UPI QR code" dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[14px] font-medium">
              <Icon icon={FavouriteIcon} className="size-4 text-primary" />
              Scan to pay with UPI
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              {APPS.map((a) => (
                <span key={a.name} title={a.name} className="inline-flex size-7 items-center justify-center overflow-hidden rounded-[8px] bg-white ring-1 ring-black/5">
                  <img src={`https://icons.duckduckgo.com/ip3/${a.host}.ico`} alt={a.name} className="size-[70%] object-contain" draggable={false} />
                </span>
              ))}
            </div>
            <div className="mt-3 inline-flex items-center gap-1 rounded-lg bg-secondary py-1 pr-1 pl-2.5">
              <span className="font-mono text-[12.5px] tabular-nums">{UPI_ID}</span>
              <Button variant="ghost" size="icon-sm" aria-label="Copy UPI ID" onClick={() => void copy()}>
                <Icon icon={copied ? Tick02Icon : Copy01Icon} className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}
