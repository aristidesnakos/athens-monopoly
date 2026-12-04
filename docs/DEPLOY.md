# Deploying Peripatos on Vercel

> **Production launch is blocked.** (1) "Peripatos" is only a working title: a trademark/app-store screen found a live Android game with
> the same name and theme, and the owner has parked the naming decision (`docs/game/brand/README.md` on the integration branch).
> (2) The play UI must be merged and a full game verified. Until the name is decided: previews only, behind Deployment Protection,
> no public links, no custom domain. Every response carries `X-Robots-Tag: noindex, nofollow` (`vercel.json`); remove that header
> only at the real launch.

> **Incident, 2026-12-04:** the first plain `vercel deploy` of the new project `peripatos` was created as a *production* deployment
> (`https://peripatos-two.vercel.app`, `dpl_xw4TxF3cyDYhhuAXqJ9dzmyWaAoW`, team `auspicious-co`). It carries the name above and
> should be removed by the owner (Dashboard > Deployments > Remove, or `vercel remove <id>`), and the project, named after the
> working title, ideally replaced by a neutrally named one (e.g. `athens-monopoly`, the repo name) before any further deploys.

Static Vite site: no server code, no environment variables, no secrets.

## Setup
- Config lives in `vercel.json` (framework `vite`, `npm ci`, `npm run build`, output `dist`). `vercel.ts` was not used because
  `@vercel/config` would need a `package.json` change.
- Vercel project: currently `peripatos` (see incident above), team `auspicious-co`. `.vercel/` and `.env*` are git-ignored; never commit them.
  Note: `vercel link` / `vercel pull` writes `.env.local` with an OIDC token. Delete it; this site needs no env vars.
- Best route for ongoing use: connect the GitHub repo `aristidesnakos/athens-monopoly` to the project (Dashboard > Settings > Git).
  Then every pushed branch gets a preview and the production branch gets production.

## CLI rule: always an explicit target
Never run a bare `vercel deploy`. **The first deploy of a new project defaults to production** (this happened on 2026-12-04), and
`vercel link` / `vercel pull` writes `.env.local` with an OIDC token (delete it; `.vercel/` and `.env*` are git-ignored and were never in
history). The one supported command is:
```bash
PREVIEW_CONFIRM_PROJECT=<project name> scripts/deploy/preview.sh   # always --target preview; refuses --prod/--target flags and a mismatched linked project
```
Production is a deliberate separate step by the owner, never scripted here.

## Previews vs production
- Push a branch (with Git connected) or run `vercel deploy --target preview` for a preview. **Always pass `--target preview`
  for a first-ever deploy of a project: the Vercel CLI promoted the very first plain `vercel deploy` of the new `peripatos`
  project to production.**
- Production: `vercel deploy --prod` (or merge to the production branch). Only after the owner confirms, each time.
- Previews may sit behind Deployment Protection (Vercel login). The owner opens them signed in, or uses a shareable link from the dashboard.
  `vercel curl <url>` works with a token.

## Roll back
Dashboard > Deployments > pick the last good production deployment > Promote, or `vercel rollback`. Instant; no rebuild.

## Cache policy (`vercel.json`)
| Path | Cache-Control |
|---|---|
| `/assets/*` (hashed JS, CSS, fonts) | `public, max-age=31536000, immutable` |
| `/`, `/index.html` | `public, max-age=0, must-revalidate` |
| `/data/*` (`city.json`, `city.meta.json`, `preview.png`) | `public, max-age=300, stale-while-revalidate=86400` |
`content/*.json` is bundled into the JS, so it needs no rule.
Vercel compresses text types (HTML, JS, CSS, JSON) with brotli/gzip automatically; `city.json` is 2.5 MB raw.
Security headers on every path (plus `X-Robots-Tag: noindex, nofollow`): CSP (`default-src 'self'`, `img-src 'self' data: blob:`, `frame-ancestors 'none'`), `nosniff`,
`Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`. If the game UI adds inline styles via `setAttribute('style')`,
inline scripts or third-party hosts, the CSP must be widened deliberately.

## Local checks
```bash
npm run build
node scripts/deploy/serve-dist.mjs 5173 &      # serves dist/ with vercel.json headers and gzip
node scripts/deploy/verify.mjs http://127.0.0.1:5173   # console errors, canvas, headers, fonts, Greek toggle
npm run e2e -- --trace off
node scripts/deploy/share-image.mjs            # needs `npm run dev` on :5173 (the CSP server blocks the injected title plate); rewrites public/og.jpg
```
`dist/` sizes: JS 197 KB (74 KB gzip), CSS 7 KB, fonts 170 KB woff2 (+27 KB woff), city.json 2.6 MB, `data/preview.png` 4.9 MB
(not used by the app; it ships because it sits in `public/data/`; the geodata owner could drop it).

## After each deploy
1. `node scripts/deploy/verify.mjs https://<deployment-url>` (must exit 0).
2. Check `city.json` is compressed with the cache header above, and `index.html` revalidates.
3. Open it: map draws, Greek toggle works, "© OpenStreetMap contributors" visible.
4. Unknown paths return Vercel's 404 (it is a single-page static site with no rewrites); confirm `/nope` is a 404, not the app.
5. Pre-launch: `og:image` and `twitter:image` are root-relative (`/og.jpg`); link-preview crawlers need absolute URLs, so set them
   once the production domain is known.
6. Verify the share image and play-UI flows again after the play UI merges (extend `verify.mjs` to open the board, a space card and
   a prompt, to catch CSP breakage there; re-run `share-image.mjs`).

## Renaming the game
`content/board.json` `title` is the source of truth for the app. Static strings to change by hand: `<title>`, description and
Open Graph / Twitter tags in `index.html`, `public/favicon.svg` if it carries the name, the title plate text in
`scripts/deploy/share-image.mjs` (then regenerate `public/og.jpg`), the Vercel project name and any domain.

## Notes
- No trademark search has been done on the name "Peripatos"; do it before a public launch.
- Data is © OpenStreetMap contributors (ODbL); keep the attribution visible.
