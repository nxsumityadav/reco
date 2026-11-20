# Reco site

The waitlist site for Reco: the home page (hero with the animated app, brand marquee, what Reco does, how it works, use cases, privacy and security, FAQ), 16 use-case pages, a use-cases index, an invite-gated download page, About, Privacy and Terms. Vite + React 19 + Tailwind v4, two Vercel functions in `api/`, and every page prerendered to static HTML for search and answer engines.

```
apps/site
├── index.html                     the HTML shell (head and body filled in at build time)
├── src/
│   ├── routes.tsx                 every page: path, title, description, keywords, JSON-LD
│   ├── seo.ts                     keywords per page and schema.org builders
│   ├── data/use-cases.ts          the 16 use cases: copy, typical figures, steps, FAQs
│   ├── pages/                     home, use-cases index, use case, download, about, legal, 404
│   ├── components/                shell (header/footer), bento, privacy, cards, forms, ui
│   ├── demo/                      the animated Reco app (built with the stageshow kit)
│   ├── kit/                       stageshow kit, copied from .claude/skills/stageshow/kit (MIT)
│   ├── entry-client.tsx           hydrates prerendered pages
│   └── entry-server.tsx           renders pages and llms.txt at build time
├── api/
│   ├── waitlist.ts                POST /api/waitlist  { email }
│   ├── download.ts                POST /api/download  { code } → { url }
│   └── _lib/                      storage + HTTP helpers (not routes)
└── scripts/
    ├── prerender.mjs              writes HTML per page, sitemap.xml, robots.txt, llms.txt
    └── export-waitlist.mjs        prints the waitlist as CSV
```

To add a use case, add an entry to `src/data/use-cases.ts` and its keywords to `src/seo.ts`; the page, sitemap entry, JSON-LD and `llms.txt` line follow.

## SEO and answer engines

- Every route is prerendered (`pnpm build`) to its own HTML file with a unique title, description, keywords, canonical URL, Open Graph and Twitter tags, and `og.png`.
- JSON-LD: Organization, WebSite and SoftwareApplication on the home page; FAQPage and HowTo on the home page and every use case; BreadcrumbList and ItemList on use-case pages.
- FAQ answers are written answer-first, so search snippets and AI answers can quote them.
- `sitemap.xml`, `robots.txt` (search and AI crawlers such as GPTBot, ClaudeBot and PerplexityBot are allowed; `/api/` is not) and `llms.txt` (a plain-text summary of the site for AI assistants) are generated at build.
- Canonical URLs come from `SITE_URL`. On Vercel they fall back to the production domain Vercel assigns; set `SITE_URL=https://your-domain` once you add a custom domain.

## Run it locally

```bash
pnpm install
pnpm --filter @reco/site dev        # http://localhost:4321
```

The dev server also runs the `api/` functions, so no Vercel login is needed. With no Redis configured, waitlist emails are kept in memory and printed in the terminal. To try the download form, put the invite settings in `apps/site/.env.local` (git-ignored):

```bash
RECO_INVITE_CODES=your-code-here
RECO_DMG_URL=https://example.com/Reco.dmg
```

`pnpm --filter @reco/site build` type-checks, builds and prerenders to `apps/site/dist`; `pnpm --filter @reco/site preview` serves that build at http://localhost:4322 with clean URLs.

## Environment variables

| Variable | Where it comes from | What it does |
|---|---|---|
| `KV_REST_API_URL` | Added by the Upstash integration | Redis REST endpoint for the waitlist and rate limits |
| `KV_REST_API_TOKEN` | Added by the Upstash integration | Redis REST token |
| `RECO_INVITE_CODES` | You | Comma-separated invite codes, e.g. `code-one,code-two`. Any one unlocks the download. |
| `RECO_DMG_URL` | You | The DMG link handed out after a valid code, e.g. a GitHub Release asset |
| `SITE_URL` | You, once you have a domain | The public origin for canonical URLs, the sitemap and Open Graph, e.g. `https://reco.example` |

`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` work in place of the `KV_*` pair if you create the database on upstash.com directly.

The invite codes and the DMG link only exist on the server; the client never sees them until a code checks out. Keep real codes out of git: this repo is public. Changing an env var on Vercel needs a redeploy to take effect.

## Deploy to Vercel

### Git import (recommended)

1. On vercel.com: **Add New → Project**, import this repository.
2. Set **Root Directory** to `apps/site`. The framework (Vite), build command and output folder come from `vercel.json`; pnpm is picked up from the lockfile.
3. Add the database: in the project, **Storage → Create Database → Upstash for Redis** (Marketplace, free plan), and connect it to the project for Production and Preview. That adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
4. **Settings → Environment Variables**: add `RECO_INVITE_CODES` and `RECO_DMG_URL`.
5. Deploy. Pushes to the production branch redeploy automatically.

### Vercel CLI

```bash
npm i -g vercel
cd apps/site
vercel link                              # create or pick the project
vercel env add RECO_INVITE_CODES         # paste the codes, choose Production (and Preview)
vercel env add RECO_DMG_URL
vercel                                   # preview deploy
vercel --prod                            # production
```

Add the Upstash database from the dashboard (step 3 above); the CLI can't create Marketplace stores.

### The DMG link

A GitHub Release asset URL looks like `https://github.com/OWNER/REPO/releases/download/v0.1.0/Reco_0.1.0_aarch64.dmg`. The release must be public for testers to download it. The code gates who is shown the link, but the link itself isn't secret once shared; rotate it with a new release if it leaks.

## Read the waitlist

Emails live in a Redis sorted set, `reco:waitlist` (member = email, score = join time in ms). Nothing in the site can read it back.

- **Dashboard:** Vercel → Storage → your Upstash database → **Open in Upstash** → Data Browser → `reco:waitlist`.
- **CSV:** pull the env vars once, then export:

  ```bash
  cd apps/site
  vercel env pull .env.local
  pnpm waitlist > waitlist.csv
  ```

  The summary line also shows how many downloads each invite code unlocked (`reco:invites`).

## What the API does

- **`POST /api/waitlist`**: trims and lowercases the email, checks its shape and length, drops honeypot submissions, and adds it with `ZADD NX`, so duplicates are ignored. It answers the same way for new and existing emails, so it can't be used to check who signed up.
- **`POST /api/download`**: compares the code with each entry in `RECO_INVITE_CODES` in constant time and returns `RECO_DMG_URL` on a match.
- **Rate limits** (per IP, in Redis): 10 waitlist posts an hour, 8 code attempts per 15 minutes.
- Both refuse cross-site browser posts (an `Origin` from another host), only accept small JSON bodies, and send `no-store`.

## Testers: first open

Test builds are ad-hoc signed, not notarized, so macOS blocks the first launch. The download page tells testers: open Reco once, then **System Settings → Privacy & Security → Open Anyway** (on macOS 14 and earlier, right-click the app → **Open**).

## Contact

wrk.sumit@gmail.com
