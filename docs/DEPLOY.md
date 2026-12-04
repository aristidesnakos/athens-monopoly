# Deploying Peripatos on Vercel

Static Vite site: no server code, no environment variables, no secrets.

## Setup
- Config lives in `vercel.json` (framework `vite`, `npm ci`, `npm run build`, output `dist`). `vercel.ts` was not used because
  `@vercel/config` would need a `package.json` change.
- Vercel project: `peripatos`, team `auspicious-co` (project id in the Vercel dashboard). `.vercel/` and `.env*` are git-ignored; never commit them.
  Note: `vercel link` / `vercel pull` writes `.env.local` with an OIDC token. Delete it; this site needs no env vars.
- Best route for ongoing use: connect the GitHub repo `aristidesnakos/athens-monopoly` to the project (Dashboard > Settings > Git).
  Then every pushed branch gets a preview and the production branch gets production.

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
Vercel compresses text types (HTML, JS, CSS, JSON) with brotli/gzip automatically; `city.json` is 2.5 MB raw.
Security headers on every path: CSP (`default-src 'self'`, `img-src 'self' data: blob:`, `frame-ancestors 'none'`), `nosniff`,
`Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`. If the game UI adds inline styles via `setAttribute('style')`,
inline scripts or third-party hosts, the CSP must be widened deliberately.

## Local checks
```bash
npm run build
node scripts/deploy/serve-dist.mjs 5173 &      # serves dist/ with vercel.json headers and gzip
node scripts/deploy/verify.mjs http://127.0.0.1:5173   # console errors, canvas, headers, fonts, Greek toggle
npm run e2e -- --trace off
node scripts/deploy/share-image.mjs            # needs a server on :5173 (dev or serve-dist); rewrites public/og.png
```
`dist/` sizes: JS 197 KB (74 KB gzip), CSS 7 KB, fonts 170 KB woff2 (+27 KB woff), city.json 2.6 MB, `data/preview.png` 4.9 MB
(not used by the app; it ships because it sits in `public/data/`; the geodata owner could drop it).

## After each deploy
1. `node scripts/deploy/verify.mjs https://<deployment-url>` (must exit 0).
2. Check `city.json` is compressed with the cache header above, and `index.html` revalidates.
3. Open it: map draws, Greek toggle works, "© OpenStreetMap contributors" visible.
4. Share tags: `og:image` is a root-relative `/og.png`; set an absolute URL once the production domain is known.

## Notes
- No trademark search has been done on the name "Peripatos"; do it before a public launch.
- Data is © OpenStreetMap contributors (ODbL); keep the attribution visible.
