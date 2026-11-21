// Builds apps/cloud for Vercel with the Build Output API: each function is one bundled file, so the
// workspace's TypeScript (apps/runner, packages/agent) needs no other build step.
// Vercel runs this as the Build Command (see vercel.json).
import { build } from "esbuild";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".vercel/output");
rmSync(out, { recursive: true, force: true });

const functions = { tick: "tick", case: "runCase", session: "session" };
for (const [name, exportName] of Object.entries(functions)) {
  const dir = join(out, "functions/api", `${name}.func`);
  mkdirSync(dir, { recursive: true });
  await build({
    stdin: { contents: `export { ${exportName} as default } from "./src/vercel.ts";`, resolveDir: root, sourcefile: `${name}.ts`, loader: "ts" },
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    outfile: join(dir, "index.mjs"),
    // Not used on Vercel (no browser program there); keeps the bundle from pulling it in.
    external: ["agent-browser"],
    banner: { js: "import { createRequire as __reco_cr } from 'node:module'; const require = __reco_cr(import.meta.url);" },
    logLevel: "warning",
  });
  writeFileSync(
    join(dir, ".vc-config.json"),
    JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 300 }, null, 2),
  );
}
writeFileSync(join(out, "config.json"), JSON.stringify({ version: 3 }, null, 2));
console.log("Built .vercel/output: /api/tick, /api/case, /api/session");
