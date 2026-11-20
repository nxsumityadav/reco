import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App } from "./app";
import { allRoutes, headFor, resolveRoute } from "./routes";

/** Used by scripts/prerender.mjs at build time. */
export function render(path: string, origin: string) {
  const route = resolveRoute(path);
  const html = renderToString(
    <StrictMode>
      <App path={path} />
    </StrictMode>,
  );
  return { html, head: headFor(route, path, origin) };
}

export { allRoutes };

import { CATEGORIES, USE_CASES } from "./data/use-cases";
import { HOME_FAQS } from "./pages/home";
import { SUMMARY, SUPPORT_EMAIL } from "./seo";

/** llms.txt: a plain summary of the site for AI answer engines. */
export function llmsTxt(origin: string): string {
  const lines = [
    "# Reco",
    "",
    `> ${SUMMARY}`,
    "",
    "Reco is a Mac app for consumers (not businesses), built in India. Free to start, with a daily allowance. You approve every message it sends. Contact: " + SUPPORT_EMAIL,
    "",
    "## Pages",
    `- [Home](${origin}/): what Reco is and how it works`,
    `- [Use cases](${origin}/use-cases): everything Reco can help with`,
    `- [Download](${origin}/download): the Mac app, invite only`,
    `- [About](${origin}/about)`,
    `- [Privacy](${origin}/privacy)`,
    "",
  ];
  for (const c of CATEGORIES) {
    lines.push(`## ${c.name}`);
    for (const u of USE_CASES.filter((x) => x.category === c.id)) lines.push(`- [${u.name}](${origin}/use-cases/${u.slug}): ${u.description}`);
    lines.push("");
  }
  lines.push("## FAQ", "");
  for (const f of HOME_FAQS) lines.push(`### ${f.q}`, f.a, "");
  return lines.join("\n");
}
