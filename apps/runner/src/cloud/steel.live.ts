// A real Steel run, by hand: RECO_STEEL_API_KEY=… npx tsx src/cloud/steel.live.ts
// Opens a harmless public page, prints the start of the snapshot, releases the session and checks
// with Steel that it really ended (so nothing keeps billing).
import { steelBrowsers, steelStatus } from "./steel";

const key = process.env.RECO_STEEL_API_KEY;
if (!key) throw new Error("Set RECO_STEEL_API_KEY");
const url = process.argv[2] ?? "https://consumerhelpline.gov.in/";
const steel = steelBrowsers(key);
const t0 = Date.now();
try {
  const b = steel.open("live-test", (u) => console.log("opening", u));
  const snap = await b.open(url);
  console.log(`snapshot (${snap.length} chars, ${((Date.now() - t0) / 1000).toFixed(1)}s):\n${snap.slice(0, 900)}\n…`);
  const refs = snap.match(/\[ref=e\d+\]/g) ?? [];
  console.log("refs found:", refs.length);
} finally {
  await steel.releaseAll();
  for (const id of steel.sessions()) console.log("steel session", id.slice(0, 8) + "…", "status after release:", await steelStatus(key, id));
}
