// Regenerates the temporary-email block list from mailchecker (MIT, ~55k throwaway domains, no API key)
// as small migration files (7,000 domains each) that also paste into the SQL editor one at a time.
//   node supabase/scripts/disposable-domains.mjs 20261201000000
// writes supabase/migrations/<stamp+1>_disposable_domains_refresh_1.sql, … Safe to run again.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const MailChecker = require("mailchecker");
const { version } = require("mailchecker/package.json");

const stamp = BigInt(process.argv[2] ?? new Date().toISOString().replace(/\D/g, "").slice(0, 14));
const domains = [...MailChecker.blacklist()].map((d) => d.trim().toLowerCase()).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)).sort();
const size = 7000;
const parts = Math.ceil(domains.length / size);
for (let p = 0; p < parts; p++) {
  const chunk = domains.slice(p * size, (p + 1) * size);
  let sql = `-- Temporary-email domains ${p + 1} of ${parts} (mailchecker ${version}, MIT). Safe to run again.\n`;
  for (let i = 0; i < chunk.length; i += 1000) {
    sql += `insert into public.blocked_email_domains (domain) values\n${chunk.slice(i, i + 1000).map((d) => `  ('${d}')`).join(",\n")}\non conflict do nothing;\n`;
  }
  const file = `supabase/migrations/${stamp + BigInt(p + 1)}_disposable_domains_refresh_${p + 1}.sql`;
  writeFileSync(file, sql);
  console.log(file);
}
