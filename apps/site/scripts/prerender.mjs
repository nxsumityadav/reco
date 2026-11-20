#!/usr/bin/env node
// Writes a static HTML file for every route, so search engines and answer
// engines get real content and head tags without running JavaScript. Also
// writes sitemap.xml, robots.txt and llms.txt.
//
// Runs after `vite build` (client) and `vite build --ssr` (server bundle).

import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");

// The public origin for canonical URLs. Set SITE_URL once you have a domain;
// on Vercel it falls back to the production domain Vercel assigns.
const origin = (
  process.env.SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:4322")
).replace(/\/$/, "");

const server = await import(pathToFileURL(resolve(root, "dist-server/entry-server.js")).href);
const template = readFileSync(resolve(dist, "index.html"), "utf8");

function page(path) {
  const { html, head } = server.render(path, origin);
  return template.replace("<!--head-->", head).replace("<!--app-->", html);
}

const routes = server.allRoutes();
for (const path of routes) {
  // /use-cases/refund-recovery → dist/use-cases/refund-recovery.html, served
  // at the clean URL by Vercel (cleanUrls) and by `vite preview`.
  const file = path === "/" ? resolve(dist, "index.html") : resolve(dist, `.${path}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, page(path));
}
writeFileSync(resolve(dist, "404.html"), page("/404"));

const today = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes
  .map((p) => {
    const priority = p === "/" ? "1.0" : p === "/use-cases" ? "0.9" : p.startsWith("/use-cases/") ? "0.8" : "0.5";
    return `  <url><loc>${origin}${p === "/" ? "/" : p}</loc><lastmod>${today}</lastmod><priority>${priority}</priority></url>`;
  })
  .join("\n")}
</urlset>
`;
writeFileSync(resolve(dist, "sitemap.xml"), sitemap);

// Search engines and AI answer engines are welcome; the API is not for crawling.
const bots = ["Googlebot", "Bingbot", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "Applebot"];
writeFileSync(
  resolve(dist, "robots.txt"),
  `${bots.map((b) => `User-agent: ${b}\nAllow: /\nDisallow: /api/\n`).join("\n")}
User-agent: *
Allow: /
Disallow: /api/

Sitemap: ${origin}/sitemap.xml
`,
);

writeFileSync(resolve(dist, "llms.txt"), server.llmsTxt(origin));

rmSync(resolve(root, "dist-server"), { recursive: true, force: true });
console.log(`Prerendered ${routes.length + 1} pages for ${origin}`);
