# CDN Directory

A CDN provider directory and toolset for `https://cdn.itisuniqueofficial.com/`:

- **Provider directory** of 30 CDN and delivery services in 7 categories, with search, filters, and sorting.
- **Provider pages** with capabilities, integration steps, examples, official links, FAQ, and related providers.
- **Comparison tool** for 2 to 5 providers, with difference highlighting and copy as Markdown, text, or link.
- **URL builder** for public library CDNs (jsDelivr, cdnjs, unpkg, esm.sh, Statically), for your own CDN hostname, and for this site's library.
- **Diagnostics** that fetch a public URL and report status, redirects, headers, and cache signals, with SSRF protection. The Node server also reports TLS, HTTP version, and connection timing; the Cloudflare Pages Function cannot measure those.
- **Self-hosted library** of 51 versioned open-source files under `/cdn/`.

Provider facts come from public vendor documentation. Anything not confirmed is stored as `null` and shown as **Not verified**. The site publishes no benchmarks, rankings, or prices.

## Architecture

```text
_data/providers.yml            Provider facts (single source of truth)
_data/provider_categories.yml  Provider taxonomy
_data/cdns.yml, versions.yml   Self-hosted library registry
_providers/<slug>.md           One stub per provider; generates /providers/<slug>/
_layouts/, _includes/          Jekyll templates (server-rendered HTML for all content)
assets/css/main.css            Design system (one stylesheet, no framework)
assets/js/main.js              Entry: menu, theme, copy buttons, then loads a page module
assets/js/lib/*.js             Pure logic (filtering, comparison, URL building), unit tested
assets/js/pages/*.js           DOM wiring per page, loaded by data-module on <body>
server/                        Node.js server: static files + diagnostics API, no dependencies
functions/api/                 Cloudflare Pages Functions: /api/diagnose and /api/health
edge/                          Diagnostics for the Pages Function (fetch + DNS over HTTPS)
scripts/                       Data validators, site checker, link checker, Lighthouse budget
tests/unit, tests/api          node:test suites
tests/e2e                      Playwright: workflows, axe accessibility, responsive layout
```

Jekyll renders every page to static HTML, so content is crawlable without JavaScript. JavaScript adds filtering, comparison, the URL builder, diagnostics, and copy buttons. No third-party scripts, fonts, or styles are loaded.

The diagnostics API has two runtimes with the same request and response format. Both share the URL, IP, and header checks in `server/target.js`, `server/ip.js`, and `server/headers.js`:

- **Node server** (`server/`, Docker image): raw sockets with the connection pinned to the checked address, so it reports TLS, HTTP version, server address, and DNS, connect, and TLS timings.
- **Cloudflare Pages Function** (`functions/`, `edge/`): runs in production. It uses `fetch()` and DNS over HTTPS, so those fields are `null` and the page says they are not measured.

On a static-only host (GitHub Pages) every page works except diagnostics, which tells the user the service is unavailable.

## Requirements

- Ruby 3.3 and Bundler
- Node.js 22 or later

## Development

```bash
bundle config set --local path vendor/bundle
bundle install
npm ci
npx playwright install chromium   # first time only, for browser tests

npm run build                     # bundle exec jekyll build -> _site/
STATIC_DIR=_site npm start        # http://localhost:8080, site + API
```

`bundle exec jekyll serve` also works for template work, but it has no `/api/` routes.

## Configuration

Site settings are in `_config.yml`. `url` sets canonical URLs and sitemap entries. `diagnostics_api` is empty for same-origin; set it to an `https://` origin if the API runs elsewhere, and add that origin to `connect-src` in `_headers`.

Server environment variables (see `.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `8080` | Listen port |
| `HOST` | `0.0.0.0` | Listen address |
| `STATIC_DIR` | empty | Directory of the built site to serve. Empty runs the API only. |
| `CORS_ORIGINS` | empty | Comma-separated origins allowed to call the API cross-origin |
| `RATE_LIMIT_PER_MINUTE` | `20` | Diagnostics requests per client per minute |
| `MAX_CONCURRENT_DIAGNOSTICS` | `20` | Concurrent diagnostics before returning 429 |
| `TRUST_PROXY` | `false` | Use the last `X-Forwarded-For` hop as the client address |
| `LOG_LEVEL` | `info` | `silent` disables request logs |

No secrets are required.

## API

`POST /api/diagnose` with `{"url": "https://..."}` and `GET /api/health`. The full reference, error codes, and protections are in [docs/diagnostics-api.md](docs/diagnostics-api.md) (published at `/docs/diagnostics-api/`), and as OpenAPI 3.1 at `/docs/openapi.json`. The provider dataset is published as JSON at `/data/providers.json`.

## Navigation, SEO, and AI-facing files

- **Navigation:** primary navigation (`_data/navigation.yml`) marks the current section, including on provider pages. Nested pages have breadcrumbs with BreadcrumbList JSON-LD. Documentation pages have previous/next links in the order of `_data/docs.yml`. The footer (`_data/footer.yml`) links every section and the [site map](https://cdn.itisuniqueofficial.com/sitemap/).
- **SEO:** each page has its own title, description, canonical, Open Graph and Twitter tags (`_includes/head.html`). `sitemap.xml` is generated from all pages without `noindex: true`. `robots.txt` blocks only `/api/`. WebSite and Organization JSON-LD appear on the home page only.
- **AI tools:** `/llms.txt` is generated from `_data/` and lists the tools, documentation, machine-readable data, and every provider. `/docs/openapi.json` describes the diagnostics API.

## Quality standards

- **Responsive:** mobile first, breakpoints 40rem, 62rem, and 120rem, minimum width 320 px. Type and spacing use the `--fs-*` and `--space-*` tokens in `assets/css/main.css`.
- **Accessibility:** target WCAG 2.2 AA. Semantic landmarks, a skip link, visible 3 px focus, labelled controls, text errors with `aria-invalid`, live regions for status, and reduced-motion support. Automated checks do not replace keyboard and screen-reader testing.

## Testing

```bash
ruby scripts/validate-local-cdn.rb    # library registry: files exist, URLs map, versions
ruby scripts/validate-providers.rb    # provider schema, tri-state values, links, discontinued rules
npm run build && node scripts/check-site.mjs   # metadata, headings, links, orphans, redirects, JSON-LD, sitemap, robots, llms.txt, OpenAPI
npm run lint && npm run typecheck     # ESLint and TypeScript checkJs
npm test                              # unit and API tests (SSRF, redirects, TLS, rate limits, static server)
npx playwright test                   # workflows, navigation, routes, landmarks, axe in both themes, 12 viewports, 200% text
node scripts/lighthouse.mjs           # Lighthouse budget on key pages
node scripts/check-links.mjs          # external vendor links (network; weekly in CI)
```

## Deployment

**Container (full functionality):**

```bash
docker build -t cdn-directory .
docker run -p 8080:8080 -e TRUST_PROXY=true cdn-directory
```

Put the container behind a TLS-terminating proxy or CDN. Keep `TRUST_PROXY=false` unless that proxy sets `X-Forwarded-For`.

**Cloudflare Pages (production at `cdn.itisuniqueofficial.com`):** the project uses Cloudflare's native GitHub integration. Do not add a second deployment workflow.

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `bash scripts/pages-build.sh` |
| Build output directory | `_site` |
| Root directory | (empty) |
| Environment variables | `JEKYLL_ENV=production` (set by the script as well) |
| Preview deployments | All branches and pull requests |

`scripts/pages-build.sh` installs gems, validates the library registry and provider data, builds Jekyll, and runs the site checks. If any step fails, Pages does not publish. Node.js 22 comes from `.node-version`. `_headers` and `_redirects` are applied by Pages. No API token or GitHub secret is needed, because Cloudflare pulls from GitHub through its installed GitHub App.

GitHub Actions (`CI`) runs the full test suite (lint, types, unit and API tests, Playwright, axe, Lighthouse) on every push and pull request. Pages builds in parallel and cannot wait for CI, so the repository ruleset "Protect main: require CI" makes every change to `main` go through a pull request whose four CI jobs pass. It also blocks force pushes and deletion of `main`. Repository admins can bypass it for emergencies only. Pull requests get a Pages preview URL; production deploys only from `main`.

Pages compiles `functions/` into a Worker on every build and routes only `/api/*` to it, so static pages do not use Functions requests. No bindings, secrets, or `wrangler.toml` are needed. A zone WAF rate limiting rule (5 requests per 10 seconds per client and data center on `cdn.itisuniqueofficial.com/api/diagnose`) adds a shared limit to the per-isolate limit in `edge/handler.js`. To test Functions locally: `npm run build && npx wrangler pages dev _site`.

**Other static hosts:** build with `bundle exec jekyll build` and publish `_site/`. `_headers` and `_redirects` are honoured by Netlify as well.

### Troubleshooting

- **Pages build fails with a YAML error:** quote flow-sequence items that contain `?`, `:`, `#`, or `@` in `_data/providers.yml`. Pages uses a different libyaml than local Ruby.
- **Pages build fails in `scripts/pages-build.sh`:** run it locally; it reproduces the Pages build.
- **Diagnostics report "not reachable" on Pages:** check that the deployment log lists compiled Functions, and that `/api/health` returns `{"status":"ok","runtime":"edge"}`.
- **TLS, HTTP version, or timings show "Not measured":** expected on Pages; run the Node server for those fields.
- **"This page could not finish loading"** means a page module failed to import. The usual cause is a browser holding JavaScript from two deployments. `/assets/*` is served with `Cache-Control: public, no-cache`, so browsers revalidate with the ETag (a 304 when unchanged) and cannot mix versions. Two zone Cache Rules scoped to `cdn.itisuniqueofficial.com` make that header win over the zone's 4-hour Browser Cache TTL. They also skip the zone edge cache outside `/cdn/`, because Pages caches assets itself and the zone cache served stale files after deploys. Do not remove them. If a module still fails to import (for example, files cached under an older policy), `main.js` re-downloads the page's scripts and styles past the cache and reloads once (`lib/stale-assets.js`). A per-tab `sessionStorage` flag prevents loops. If it fails again, the page shows the error.
- **Console errors about `static.cloudflareinsights.com` or an inline `__CF$cv$params` script:** Cloudflare's zone-wide Web Analytics and JavaScript Detections inject scripts that the CSP blocks. A Configuration Rule (`disable_rum`) on `cdn.itisuniqueofficial.com` turns off Web Analytics for this site. JavaScript Detections is turned off for the zone (Security > Settings > Bot traffic > JS detections). It cannot be scoped to one hostname, and no zone rule used its result. If it is turned back on, every page logs a CSP error, because its inline script changes per request and cannot be allowed by hash. A nonce would need per-request HTML. Do not relax the CSP, and do not send `Cache-Control: no-transform` on HTML: it stops the injection, but it also stops Cloudflare compressing HTML (`/providers/` went from 8 KB to 55 KB).

## Security

- The diagnostics API resolves each hostname, rejects any loopback, private, link-local, CGNAT, documentation, multicast, reserved, or metadata address (including IPv4-mapped, NAT64, and 6to4 forms), pins the connection to the checked address, and re-validates every redirect. Only ports 80 and 443.
- Timeouts, a 2 KB body limit, header-only reads, per-client rate limits, a concurrency cap, and an Origin check for cross-site posts.
- Strict security headers, checked in CI (`node scripts/check-headers.mjs`), before every Pages deploy, and daily against production (`.github/workflows/production.yml`, or `node scripts/check-headers.mjs --url https://cdn.itisuniqueofficial.com`):
  - Content Security Policy: `default-src 'none'`; same-origin scripts, styles, images, fetches, and form targets only. No frames, plugins, fonts, media, workers, or manifests, and `base-uri 'none'`. Trusted Types is enforced, so HTML-string DOM APIs are blocked. There are no inline scripts, inline styles, or third-party resources.
  - `X-Frame-Options: DENY` and `frame-ancestors 'none'` against clickjacking. Also `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, a deny-by-default `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Embedder-Policy`, `Cross-Origin-Resource-Policy`, and HSTS.
  - The self-hosted library and the public data files (`/cdn/*`, `/data/*`, `/docs/openapi.json`, `/llms.txt`) are readable cross-origin. Nothing else is.
  - API responses carry `default-src 'none'`, `no-store`, `nosniff`, `DENY`, and same-origin CORP.
- All user-facing text is inserted with `textContent`. Templates escape data values.
- `Set-Cookie` values from diagnosed sites are redacted. URLs and results are not stored or logged.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).
