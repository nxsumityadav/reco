// One-time fetch of brand favicons into public/logos, so the app never calls out at runtime.
// Usage: node scripts/fetch-logos.mjs
import { writeFile } from "node:fs/promises";

const logos = {
  flipkart: "flipkart.com", amazon: "amazon.in", cultfit: "cult.fit", croma: "croma.com",
  gmail: "mail.google.com", outlook: "outlook.live.com", x: "x.com", linkedin: "linkedin.com",
  reddit: "reddit.com", instagram: "instagram.com", whatsapp: "whatsapp.com", nch: "consumerhelpline.gov.in",
  composio: "composio.dev",
  "vercel-sandbox": "vercel.com", browserbase: "browserbase.com", "browser-use": "browser-use.com", steel: "steel.dev",
  hyperbrowser: "hyperbrowser.ai", anchor: "anchorbrowser.io", kernel: "onkernel.com", browserless: "browserless.io",
  tavily: "tavily.com", exa: "exa.ai", parallel: "parallel.ai", firecrawl: "firecrawl.dev", linkup: "linkup.so",
  "context-dev": "context.dev", brave: "brave.com", serper: "serper.dev", jina: "jina.ai",
  anthropic: "anthropic.com", openai: "openai.com", gemini: "gemini.google.com", openrouter: "openrouter.ai",
  deepseek: "deepseek.com", mistral: "mistral.ai",
};

for (const [id, domain] of Object.entries(logos)) {
  const res = await fetch(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`);
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.startsWith("image/")) {
    console.log(`skip ${id} (${res.status} ${type})`);
    continue;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(new URL(`../public/logos/${id}.png`, import.meta.url), buf);
  console.log(`ok   ${id} ${buf.length}B`);
}
