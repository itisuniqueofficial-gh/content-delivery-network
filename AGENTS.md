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
- Reuse existing components: `.btn`, `.badge`, `.tri`, `.notice`, `.toolbar`, `.field`, `.spec`, `.code`, `.kv`. Do not add near-duplicates.

## Responsiveness

- Mobile first. Breakpoints: 40rem, 62rem, 120rem. Minimum supported width 320 px.
- Tables stack into cards below 62rem. Long values must wrap (`overflow-wrap: anywhere`) instead of overflowing.
- Grid children that contain code or tables need `min-width: 0`.
- `tests/e2e/responsive.spec.js` checks 7 viewports from 320 px to 3440 px for overflow and overlapping controls. Add new pages to `tests/e2e/pages.js`.

## Accessibility (WCAG 2.2 AA)

- Semantic elements first; ARIA only when HTML cannot express it.
- Every control has a visible `<label>`. Errors use `aria-invalid` and `aria-describedby` with text, not color alone.
- Status changes go to a live region (`role="status"`). Copy results go through `copyWithFeedback`.
- Visible focus (`:focus-visible` outline, 3 px). Keep the skip link working. No keyboard traps; Escape closes the menu.
- Text contrast at least 4.5:1 in both themes. Respect `prefers-reduced-motion`.
- Links that open a new tab include `rel="noopener noreferrer"` and sr-only "(opens in a new tab)".
- axe runs on every page in both themes; it must report zero violations.

## SEO

- Each page has a unique `<title>` (70 characters or fewer) and meta description (50 to 170 characters). Provider metadata comes from `name` and `summary`.
- Canonical, Open Graph, and Twitter tags come from `_includes/head.html`. Exactly one `<h1>` and no skipped heading levels.
- Use `breadcrumbs:` front matter for the breadcrumb trail and its BreadcrumbList JSON-LD. WebSite and Organization JSON-LD appear on the home page only. Do not add Product, Review, or rating markup.
- Pages that should not be indexed set `noindex: true`; they are excluded from the sitemap automatically.
- Moved URLs get a 301 in `_redirects`. Do not create thin or empty category pages.
- `node scripts/check-site.mjs` enforces these rules.

## Security

- Never weaken the diagnostics protections: DNS resolution with full-answer checks, connection pinning (Node), redirect re-validation, ports 80 and 443, timeouts, body limits, rate limits, Origin check.
- The Pages Function cannot pin connections. It relies on the full-answer DoH check before every hop plus Cloudflare's documented edge block on `fetch()` to private, loopback, link-local, and internal addresses and to IP literals. Keep the DoH check, `redirect: 'manual'`, and the IP-literal refusal. Keep the zone WAF rate limiting rule on `/api/diagnose`.
- Test-only options (custom resolver, `isBlocked`, ports, TLS CA) are passed through `createApp` dependencies. Production code must never set them.
- Keep the CSP in `_headers` strict. Do not add third-party scripts, styles, fonts, or analytics.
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
- User-facing docs live in `docs/` and are published under `/docs/`.
- Record notable changes in CHANGELOG.md.

## Deployment (Cloudflare Pages)

- Production is Cloudflare Pages with its native GitHub integration (project `content-delivery-network`, production branch `main`, output `_site`, build command `bash scripts/pages-build.sh`). Do not add a GitHub Actions deploy job or `wrangler.toml`; two deployers would compete. Changing the build command means editing `scripts/pages-build.sh`, then updating README.md.
- No Cloudflare secret is stored in GitHub. If a Wrangler-based workflow is ever needed, use `CLOUDFLARE_API_TOKEN` (Account > Cloudflare Pages: Edit only) and `CLOUDFLARE_ACCOUNT_ID` as repository secrets.
- Production diagnostics run as Pages Functions from `functions/`, compiled by Pages on each build. Do not add `wrangler.toml`; the project uses dashboard settings. Test locally with `npx wrangler pages dev _site` after `npm run build`. The Docker image remains the full-featured runtime.
- Runtimes: Node from `.node-version` (22), Ruby 3.3 in CI (Pages uses its default Ruby). Pages parses YAML with a different libyaml: quote flow-sequence items containing `?`, `:`, `#`, or `@`.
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
