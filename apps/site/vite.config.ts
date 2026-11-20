import { resolve } from "node:path";
import type { IncomingMessage } from "node:http";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, type Plugin } from "vite";

/**
 * Runs the Vercel functions in `api/` inside the Vite dev server, so `pnpm dev`
 * is the whole site with no Vercel login or linked project. On Vercel the same
 * files are deployed as Node functions. Without a Redis URL locally, the
 * waitlist keeps emails in memory.
 */
function devApi(): Plugin {
  return {
    name: "reco-dev-api",
    apply: "serve",
    configureServer(server) {
      const env = loadEnv("development", process.cwd(), "");
      for (const [k, v] of Object.entries(env)) process.env[k] ??= v;
      if (!process.env.KV_REST_API_URL && !process.env.UPSTASH_REDIS_REST_URL) process.env.RECO_DEV_MEMORY = "1";

      server.middlewares.use(async (req, res, next) => {
        const match = /^\/api\/([a-z-]+)\/?(?:\?.*)?$/.exec(req.url ?? "");
        if (!match) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${match[1]}.ts`);
          const handler = mod[req.method ?? "GET"];
          if (typeof handler !== "function") {
            res.statusCode = 405;
            return res.end();
          }
          const response: Response = await handler(await toRequest(req));
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          server.ssrFixStacktrace(err as Error);
          console.error(err);
          res.statusCode = 500;
          res.end();
        }
      });
    },
  };
}

async function toRequest(req: IncomingMessage): Promise<Request> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  return new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers, body });
}

/** `/privacy` → `privacy/index.html` locally, as Vercel's clean URLs do in production. */
function cleanUrls(): Plugin {
  const rewrite = (req: IncomingMessage, _res: unknown, next: () => void) => {
    const m = /^\/(privacy|terms)\/?(\?.*)?$/.exec(req.url ?? "");
    if (m) req.url = `/${m[1]}/index.html${m[2] ?? ""}`;
    next();
  };
  return {
    name: "reco-clean-urls",
    configureServer: (server) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server) => void server.middlewares.use(rewrite),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), cleanUrls(), devApi()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  server: { port: 4321 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        privacy: resolve(import.meta.dirname, "privacy/index.html"),
        terms: resolve(import.meta.dirname, "terms/index.html"),
      },
    },
  },
});
