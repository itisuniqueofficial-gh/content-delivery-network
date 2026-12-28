# CDN Directory

A CDN provider directory and toolset for `https://cdn.itisuniqueofficial.com/`:

- **Provider directory** of 30 CDN and delivery services in 7 categories, with search, filters, and sorting.
- **Provider pages** with capabilities, integration steps, examples, official links, FAQ, and related providers.
- **Comparison tool** for 2 to 5 providers, with difference highlighting and copy as Markdown, text, or link.
- **URL builder** for public library CDNs (jsDelivr, cdnjs, unpkg, esm.sh, Statically), for your own CDN hostname, and for this site's library.
- **Diagnostics** that fetch a public URL from the server and report status, redirects, headers, cache signals, TLS, protocol, and timing, with SSRF protection.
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
scripts/                       Data validators, site checker, link checker, Lighthouse budget
tests/unit, tests/api          node:test suites
tests/e2e                      Playwright: workflows, axe accessibility, responsive layout
```

Jekyll renders every page to static HTML, so content is crawlable without JavaScript. JavaScript adds filtering, comparison, the URL builder, diagnostics, and copy buttons. No third-party scripts, fonts, or styles are loaded.

The diagnostics API needs the Node server. On a static-only host (GitHub Pages, Cloudflare Pages without a backend) every page works except diagnostics, which tells the user the service is unavailable.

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

`POST /api/diagnose` with `{"url": "https://..."}` and `GET /api/health`. The full reference, error codes, and protections are in [docs/diagnostics-api.md](docs/diagnostics-api.md) (published at `/docs/diagnostics-api/`). The provider dataset is published as JSON at `/data/providers.json`.

## Testing

```bash
ruby scripts/validate-local-cdn.rb    # library registry: files exist, URLs map, versions
ruby scripts/validate-providers.rb    # provider schema, tri-state values, links, discontinued rules
npm run build && node scripts/check-site.mjs   # titles, descriptions, canonicals, headings, links, images, JSON-LD, sitemap
npm run lint && npm run typecheck     # ESLint and TypeScript checkJs
npm test                              # unit and API tests (SSRF, redirects, TLS, rate limits, static server)
npx playwright test                   # workflows, copy buttons, axe WCAG 2.2 AA in both themes, 7 viewports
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

**Static host (no diagnostics):** build with `bundle exec jekyll build` and publish `_site/`. `_headers` and `_redirects` are honoured by Cloudflare Pages and Netlify. To enable diagnostics, run the Node server elsewhere, set `diagnostics_api`, `CORS_ORIGINS`, and `connect-src`.

## Security

- The diagnostics API resolves each hostname, rejects any loopback, private, link-local, CGNAT, documentation, multicast, reserved, or metadata address (including IPv4-mapped, NAT64, and 6to4 forms), pins the connection to the checked address, and re-validates every redirect. Only ports 80 and 443.
- Timeouts, a 2 KB body limit, header-only reads, per-client rate limits, a concurrency cap, and an Origin check for cross-site posts.
- Strict Content Security Policy (`script-src 'self'`), no inline scripts or styles, no third-party resources.
- All user-facing text is inserted with `textContent`. Templates escape data values.
- `Set-Cookie` values from diagnosed sites are redacted. URLs and results are not stored or logged.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).
