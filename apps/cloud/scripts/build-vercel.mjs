// Builds apps/cloud for Vercel with the Build Output API: each function is one bundled file, so the
// workspace's TypeScript (apps/runner, packages/agent) needs no other build step.
// Vercel runs this as the Build Command (see vercel.json).
import { build } from "esbuild";
import { cpSync, mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, ".vercel/output");
rmSync(out, { recursive: true, force: true });

// playwright-core has no dependencies of its own: copying the package is enough.
const playwright = realpathSync(join(createRequire(join(root, "../runner/package.json")).resolve("playwright-core/package.json"), ".."));

const functions = { tick: "tick", case: "runCase", session: "session", "steel-check": "steelCheck" };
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
    // agent-browser is the Mac's; playwright-core (Steel over CDP) finds its own files at run time,
    // so it ships as a package next to the bundle instead of inside it.
    external: ["agent-browser", "playwright-core"],
    banner: { js: "import { createRequire as __reco_cr } from 'node:module'; const require = __reco_cr(import.meta.url);" },
    logLevel: "warning",
  });
  cpSync(playwright, join(dir, "node_modules/playwright-core"), { recursive: true, dereference: true });
  writeFileSync(
    join(dir, ".vc-config.json"),
    JSON.stringify({ runtime: "nodejs22.x", handler: "index.mjs", launcherType: "Nodejs", shouldAddHelpers: false, maxDuration: 300 }, null, 2),
  );
}
writeFileSync(join(out, "config.json"), JSON.stringify({ version: 3 }, null, 2));
console.log(`Built .vercel/output: ${Object.keys(functions).map((f) => `/api/${f}`).join(", ")}`);
