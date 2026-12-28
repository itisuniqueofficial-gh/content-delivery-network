# AGENTS.md

Permanent instructions for anyone, human or AI, changing this repository. Read this before editing. Update it in the same change whenever architecture, tooling, or requirements change.

## Architecture

- Jekyll renders all content to static HTML. Every page must be readable and crawlable without JavaScript.
- `_data/providers.yml` is the only place provider facts live. Templates, the directory, the comparison tool, the URL builder, and `/data/providers.json` all read it. Never copy provider facts into templates, JavaScript, or docs.
- Each provider needs `_providers/<slug>.md` with only `slug` in front matter.
- `_data/cdns.yml` and `_data/versions.yml` describe the self-hosted library under `/cdn/`. Never overwrite or delete a version folder; add a new one.
- JavaScript: `assets/js/main.js` loads `assets/js/pages/<module>.js` from `<body data-module>`. Put logic in `assets/js/lib/` as pure functions with unit tests; keep DOM code in `pages/`.
- `server/` is a dependency-free Node server: static files (`_headers`, `_redirects` honoured) plus `/api/diagnose` and `/api/health`. Keep it dependency-free.
- `functions/api/` holds the Cloudflare Pages Functions for the same two endpoints. Keep them thin; logic lives in `edge/` (fetch and DNS over HTTPS) with unit tests in `tests/unit/edge.test.js`. Both runtimes return the same JSON contract; fields a runtime cannot measure are `null`, never guessed.
- `server/ip.js`, `server/target.js`, `server/headers.js`, `server/errors.js`, `server/cache-analysis.js`, and `server/rate-limit.js` are runtime-neutral and shared with `edge/`. Do not import Node built-ins into them; `tests/unit/ip-syntax.test.js` checks the IP parser against `node:net`.
- Centralized pieces: copy feedback in `lib/ui.js` (`copyWithFeedback`, delegated `[data-copy]`), notifications in `lib/toast.js`, API errors through `ApiError`, URL safety in `server/target.js` and `server/ip.js`.

## Data accuracy

- Capability fields are tri-state: `true`, `false`, or `null`. Use `null` unless vendor documentation confirms the value. `null` renders as "Not verified".
- Never invent prices, limits, benchmarks, uptime, rankings, or location counts. Describe the pricing model and link to the vendor's pricing page.
- Discontinued services use `status: discontinued`, a `status_note`, no integration steps, and no `true` capabilities.
- `url_builder` entries are only for providers whose URLs are public and shared (`account_specific: false`). Never generate hostnames for account-based CDNs.
- Cite a vendor source in the pull request for every changed fact.

## Coding standards

- ES modules, no build step, no frameworks, no runtime dependencies in the browser or server.
- Type-annotate with JSDoc; `npm run typecheck` (strict `checkJs`) must pass.
- `npm run lint` must pass with no disabled rules added to silence real issues.
- Insert dynamic text with `textContent` or `setAttribute`. Never use `innerHTML` with data.
- No inline scripts or styles (CSP forbids them). JSON for pages goes in `<script type="application/json">`.
- Names: kebab-case slugs and files, camelCase JS, `data-*` attributes for JS hooks. Do not hook JS to CSS classes.
- Remove dead code and unused files in the same change.

## Design system

- Neo-brutalist: sharp corners (no `border-radius`), 2 to 3 px solid borders, flat colors, hard offset shadows only on buttons.
- Colors come from CSS custom properties in `:root` and `[data-theme="dark"]`. Add tokens there; do not hard-code colors in rules.
- One accent (`--accent` yellow) for primary actions, current navigation, and highlights. Status colors: `--ok-*`, `--bad-*`, `--unk-*`.
- System font stack and monospace stack only. No web fonts, gradients, glassmorphism, or decorative animation.
- Type and spacing come from tokens in `:root`: `--fs-xs` (0.8125rem, the smallest allowed size) to `--fs-h1`, `--lh-body`, `--lh-tight`, `--measure`, and `--space-0` to `--space-7`. Use them for every `font-size`, `padding`, `margin`, and `gap`; do not add raw rem values.
- Reuse existing components: `.btn`, `.badge`, `.tri`, `.notice`, `.toolbar`, `.field`, `.spec`, `.code`, `.kv`, `.pager`, `.doc-list`. Do not add near-duplicates.

## Responsiveness

- Mobile first. Breakpoints: 40rem, 62rem, 120rem. Minimum supported width 320 px.
- Tables stack into cards below 62rem. Long values must wrap (`overflow-wrap: anywhere`) instead of overflowing. Badges inside table cells may wrap. A wide data table that can still exceed its container (for example with enlarged text) goes in `.table-scroll` with `data-scroll-container`, `role="region"`, an `aria-label`, and `tabindex="0"`.
- Grid children that contain code or tables need `min-width: 0`.
- Tables that show untrusted or technical values (`.spec`) use `table-layout: fixed` and `overflow-wrap: anywhere`, so one long token cannot widen the page. Body-level `overflow-wrap: break-word` does not shrink table columns. Set column widths with `<col>` when rows are added by JavaScript.
- Test content that JavaScript renders, not only the initial page. Render it with realistic worst-case data (long URLs, tokens, headers) and run `auditLayout`.
- `tests/e2e/responsive.spec.js` checks core pages at 12 viewports (320, 360, 375, 390, 430, 576, 768, 1024, 1280, 1440, 1920, and 3440 px), every sitemap page at 320 and 1280 px, and core pages with text at 200%. It fails on page-level horizontal overflow, elements past the viewport, text clipped by `overflow: hidden`, and overlapping controls (`tests/e2e/layout-audit.js`). Only `pre` and elements marked `data-scroll-container` may scroll horizontally, and only inside themselves.
- New pages are picked up from the sitemap automatically. Add noindex pages to `CORE_PAGES` in `tests/e2e/pages.js`.

## Accessibility (WCAG 2.2 AA)

- Semantic elements first; ARIA only when HTML cannot express it.
- Every control has a visible `<label>`. Errors use `aria-invalid` and `aria-describedby` with text, not color alone.
- Status changes go to a live region (`role="status"`). Copy results go through `copyWithFeedback`.
- Visible focus (`:focus-visible` outline, 3 px). Keep the skip link working. No keyboard traps; Escape closes the menu.
- Text contrast at least 4.5:1 in both themes. Respect `prefers-reduced-motion`.
- Links that open a new tab include `rel="noopener noreferrer"` and sr-only "(opens in a new tab)".
- axe (WCAG 2.0 to 2.2 A and AA tags, including target size) runs on every sitemap page in both themes; it must report zero violations. `tests/e2e/site.spec.js` checks landmarks on every page: one header, primary nav, main (`#main`), footer, and h1, and a distinct label on every `<nav>`.
- Automated checks do not prove conformance. Before claiming WCAG 2.2 AA for a change, also test it with the keyboard only and with a screen reader (NVDA or VoiceOver).

## SEO

- Each page has a unique `<title>` (70 characters or fewer) and meta description (50 to 170 characters). Provider metadata comes from `name` and `summary`.
- Canonical, Open Graph, and Twitter tags come from `_includes/head.html`. Exactly one `<h1>` and no skipped heading levels.
- Use `breadcrumbs:` front matter for the breadcrumb trail and its BreadcrumbList JSON-LD. WebSite and Organization JSON-LD appear on the home page only. Do not add Product, Review, or rating markup.
- Pages that should not be indexed set `noindex: true`; they are excluded from the sitemap automatically.
- Moved URLs get a 301 in `_redirects`. Do not create thin or empty category pages.
- Internal links point at final URLs, never at a `_redirects` source. Link text describes the destination; no "click here" or "read more".
- Every sitemap page must have at least one internal link from another page. The footer links to `/sitemap/`, the human-readable site map.
- `node scripts/check-site.mjs` enforces these rules: titles, descriptions, canonicals, `og:url`, single meta tags, headings, links, link text, redirect links, orphan pages, images, JSON-LD types and breadcrumbs, sitemap, robots.txt, `llms.txt`, and that `docs/openapi.json` matches the error codes and response fields the code returns.

## Security

- Never weaken the diagnostics protections: DNS resolution with full-answer checks, connection pinning (Node), redirect re-validation, ports 80 and 443, timeouts, body limits, rate limits, Origin check.
- The Pages Function cannot pin connections. It relies on the full-answer DoH check before every hop plus Cloudflare's documented edge block on `fetch()` to private, loopback, link-local, and internal addresses and to IP literals. Keep the DoH check, `redirect: 'manual'`, and the IP-literal refusal. Keep the zone WAF rate limiting rule on `/api/diagnose`.
- Test-only options (custom resolver, `isBlocked`, ports, TLS CA) are passed through `createApp` dependencies. Production code must never set them.
- Security headers have one source per response type. `_headers` covers pages, assets, and public files, for both Cloudflare Pages and the Node server. `API_HEADERS` in `server/headers.js` covers `/api/*`, because Pages does not apply `_headers` to Functions. `node scripts/check-headers.mjs` enforces both in CI and in `scripts/pages-build.sh`, so Pages will not publish a weaker policy. `.github/workflows/production.yml` checks the live site daily.
- Page CSP: `default-src 'none'`, then only `'self'` for `script-src`, `style-src`, `img-src`, `connect-src`, and `form-action`. `'none'` for everything else, `base-uri 'none'`, `frame-ancestors 'none'`, and Trusted Types enforced with no policies (`require-trusted-types-for 'script'; trusted-types 'none'`).
  - Never add `'unsafe-inline'`, `'unsafe-eval'`, `'unsafe-hashes'`, wildcards, or scheme sources (`https:`, `data:`, `blob:`).
  - If a script must be inline, add its `'sha256-...'` hash. A nonce needs per-request HTML, which this static site does not have.
  - No inline scripts (JSON data blocks excepted), `<style>`, `style=""`, event-handler attributes, or `javascript:` URLs.
  - In JavaScript, no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, or string timers. Build DOM nodes and use `textContent`.
- If a new feature needs a new source (fonts, media, an API origin), add the narrowest directive for it, and update `scripts/check-headers.mjs` and the header test in `tests/e2e/workflows.spec.js` in the same change. The Playwright fixture (`tests/e2e/fixtures.js`) fails any browser test that logs a CSP, Trusted Types, Permissions-Policy, or cross-origin policy message.
- Other page headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (matches `frame-ancestors`), `Referrer-Policy: same-origin`, a deny-all `Permissions-Policy` except `clipboard-write=(self)` (copy buttons), COOP `same-origin`, COEP `require-corp`, CORP `same-origin`, and HSTS.
  - Only `/cdn/*`, `/data/*`, `/docs/openapi.json`, and `/llms.txt` send `Access-Control-Allow-Origin: *` and CORP `cross-origin`, because other sites are meant to use them.
  - Do not add `X-XSS-Protection` or `Expect-CT`; both are deprecated.
  - Use only `Permissions-Policy` feature names that Chromium recognizes, or the console logs errors.
- Cloudflare zone settings for these headers (`itisuniqueofficial.com` zone):
  - The zone-wide Managed Transform "Add security headers" adds `X-XSS-Protection`, `Expect-CT`, `X-Frame-Options: SAMEORIGIN`, and `Referrer-Policy: same-origin`. A Response Header Transform Rule scoped to `cdn.itisuniqueofficial.com` removes the first two and sets `X-Frame-Options: DENY`.
  - The zone HSTS setting (`max-age=15552000; includeSubDomains; preload`) replaces the HSTS header from `_headers` on every hostname. It is a zone-owner decision; `includeSubDomains` and `preload` require every subdomain to serve HTTPS.
- Cloudflare Page Shield (zone-wide script monitoring) adds a sampled `Content-Security-Policy-Report-Only` header in production. It blocks nothing and reports to Cloudflare. The site itself sends no report-only policy. The test fixture ignores report-only messages and fails on any enforced violation.
- Do not add third-party scripts, styles, fonts, or analytics.
- No secrets in the repository. Configuration comes from environment variables documented in `.env.example`.

## Performance

- Budgets (enforced by `scripts/lighthouse.mjs`): Performance 0.9 or more, Accessibility 1, Best Practices 0.95 or more, LCP 2.5 s or less, CLS 0.1 or less, TBT 200 ms or less.
- Keep JavaScript small and page-scoped. Load page code only through `data-module`.
- Reserve space for content that JavaScript fills in, to avoid layout shift.
- Images need `width`, `height`, and `alt`.

## Testing

Run before every commit:

```bash
ruby scripts/validate-local-cdn.rb && ruby scripts/validate-providers.rb
npm run build && node scripts/check-site.mjs
npm run lint && npm run typecheck && npm test
npx playwright test
```

- New logic needs unit tests. New API behavior needs API tests. New user workflows need Playwright tests that assert real outcomes, such as the exact clipboard contents.
- Do not skip, delete, or loosen a failing test to get green CI. Fix the cause.

## Documentation

- Keep README.md, docs/, and this file consistent with the code in the same change.
- User-facing docs live in `docs/` and are published under `/docs/`. List each one in `_data/docs.yml`, in reading order; the docs index, previous/next links, the site map, and `llms.txt` read it.
- `llms.txt` (template at the repository root) is generated from `_data/`. Keep it to public pages and data. Never list endpoints, tools, or integrations that do not exist.
- `docs/openapi.json` describes `/api/diagnose` and `/api/health`. Update it in the same change as any API behavior change; the site check fails when they drift.
- Record notable changes in CHANGELOG.md.

## Deployment (Cloudflare Pages)

- Production is Cloudflare Pages with its native GitHub integration (project `content-delivery-network`, production branch `main`, output `_site`, build command `bash scripts/pages-build.sh`). Do not add a GitHub Actions deploy job or `wrangler.toml`; two deployers would compete. Changing the build command means editing `scripts/pages-build.sh`, then updating README.md.
- No Cloudflare secret is stored in GitHub. If a Wrangler-based workflow is ever needed, use `CLOUDFLARE_API_TOKEN` (Account > Cloudflare Pages: Edit only) and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
- Production diagnostics run as Pages Functions from `functions/`, compiled by Pages on each build. Do not add `wrangler.toml`; the project uses dashboard settings. Test locally with `npx wrangler pages dev _site` after `npm run build`. The Docker image remains the full-featured runtime.
- Runtimes: Node from `.node-version` (22), Ruby 3.3 in CI (Pages uses its default Ruby). Pages parses YAML with a different libyaml: quote flow-sequence items containing `?`, `:`, `#`, or `@`.
- Cloudflare zone settings this site depends on: JavaScript Detections off (its inline script violates the CSP), the `disable_rum` Configuration Rule, the cache rules, and the `/api/diagnose` rate-limiting rule, all for `cdn.itisuniqueofficial.com`. Check these before blaming the code for new console errors or stale files.
- Do not send `Cache-Control: no-transform` on HTML. It stops Cloudflare injecting scripts, but it also disables edge compression (measured: `/providers/` 8 KB became 55 KB). `_headers` follows Pages semantics, and `server/static.js` matches them: values for a repeated header name are joined, and `! Name` detaches a header from earlier rules.
- `main.js` recovers from stale cached modules: when a page module fails to import, it refreshes the loaded `/assets/` files with `fetch(url, { cache: 'reload' })` and reloads once, guarded by `sessionStorage`. Keep this unless asset URLs become content-hashed.
- Caching: `/assets/*` is `public, no-cache` because asset URLs are not versioned and modules import each other. `/cdn/*` is immutable because version folders never change. Zone Cache Rules on `cdn.itisuniqueofficial.com` respect these headers and bypass the zone edge cache outside `/cdn/`. Do not raise the `/assets/*` max-age unless file names become content-hashed.
- Release: open a pull request, wait for the four CI jobs (required by the "Protect main: require CI" ruleset), check the Pages preview, then merge; Pages deploys `main`. Do not push directly to `main` or use the admin bypass except for emergencies. Record changes in CHANGELOG.md.
- Secret scanning and push protection are enabled. Never bypass a push-protection block; remove the secret instead.

## CI/CD

- `.github/workflows/validate.yml`: build and data validation, lint, type check, unit and API tests, `npm audit`, Playwright (workflows, axe, responsive), and Lighthouse. All jobs must pass.
- `.github/workflows/links.yml`: weekly external link check of vendor URLs. Fix broken vendor links in `_data/providers.yml` promptly.
- Never disable a workflow or a check to make CI pass.
- Pin every action to a full commit SHA with a version comment. Keep `permissions: contents: read`, `timeout-minutes`, `persist-credentials: false`, and concurrency on each workflow. Dependabot updates the pins.
- `@types/node` stays on the major of the supported Node runtime.

## Dependency management

- Browser and server code have zero runtime dependencies. Dev dependencies are limited to linting, type checking, Playwright, axe, and Lighthouse.
- Commit `package-lock.json`. Use `npm ci` in CI. `npm audit --audit-level=moderate` must pass.
- Dependabot opens weekly update PRs. Review changelogs before merging major versions.
