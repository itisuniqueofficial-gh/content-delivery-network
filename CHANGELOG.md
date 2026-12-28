# Changelog

## Unreleased

- Security headers:
  - CSP tightened from `default-src 'self'` to `default-src 'none'`, with only the sources the site uses. Removed `data:` images and font loading. Added `media-src`, `frame-src`, `worker-src`, and `manifest-src` as `'none'`, and `base-uri 'none'`. Trusted Types is now enforced.
  - Added `X-Frame-Options: DENY`, COEP `require-corp`, and CORP (`same-origin`, or `cross-origin` for public files), and broadened `Permissions-Policy`.
  - `Access-Control-Allow-Origin: *` is now sent only on public files.
  - API responses gained `X-Frame-Options`, same-origin CORP, `base-uri`, and `form-action`.
  - A Cloudflare transform rule for this hostname removes the deprecated `X-XSS-Protection` and `Expect-CT` that the zone added, and fixes its conflicting `X-Frame-Options: SAMEORIGIN`.
  - New `scripts/check-headers.mjs` runs in CI, before every Pages deploy, and daily against production. A Playwright fixture fails any test that logs a policy violation.
- Fixed: the last production console error, an inline script from Cloudflare JavaScript Detections that the CSP blocked. It is now turned off for the zone; no zone rule used it. 17 live pages now log no console errors.
- Fixed: "Could not load the diagnostics module ... does not provide an export named 'describeTls'" for visitors whose browser still cached an old `lib/diagnostics.js`. When a page module fails to import, the page now re-downloads its scripts and styles past the cache and reloads once. If that fails too, it shows the error, without looping.
- Fixed: the Web Analytics beacon, which the CSP blocked, is no longer injected on this hostname (Configuration Rule `disable_rum`). Tried and reverted: `no-transform` on HTML, because it also turned off Cloudflare's HTML compression. The Node server now applies `_headers` like Pages: repeated values are joined and `! Name` detaches a header.
- Fixed: pages could show "This page could not finish loading" after a deploy, when the browser held an old library module next to a new page module. The zone's 4-hour Browser Cache TTL overrode the 1-hour header, and a normal reload does not revalidate subresources. `/assets/*` now uses `Cache-Control: public, no-cache` (ETag revalidation). Zone Cache Rules scoped to this hostname respect origin headers and leave caching outside `/cdn/` to Pages.
- Fixed: on the diagnostics page, a long unbreakable header value (such as Cloudflare's `report-to`) widened the whole page by over 1,200 px. `.spec` tables now use fixed layout with `overflow-wrap: anywhere`. The response headers table is monospace, has a bounded name column, and stacks name above value below 40rem. A Playwright test renders a report with long values at all 12 viewports.
- Fixed: the provider directory overflowed the page by 116 px at 1024 px wide (status badges could not wrap), and the desktop navigation overflowed by 4 px with text at 200%. The directory table now sits in a labelled, keyboard-scrollable region for enlarged text.
- The home page no longer claims diagnostics report TLS, protocol, and timing on every deployment. Category counts are announced as "N providers".
- Added `/llms.txt` and `/docs/openapi.json` (OpenAPI 3.1 for the diagnostics API), both generated from or checked against the code, and a human-readable site map at `/sitemap/`, linked from the footer.
- Documentation: one ordered list in `_data/docs.yml` drives the docs index, new previous/next links, the site map, and `llms.txt`. Page titles now match their index labels.
- CSS: type scale and spacing tokens replace raw values. The smallest text is now 13 px (was 11.2 px on comparison flags).
- Checks: the site check now fails on orphan pages, links to redirected URLs, generic or empty link text, unexpected JSON-LD types, `og:url` mismatches, invalid `llms.txt` links, and OpenAPI drift. Browser tests cover 12 viewports, every sitemap page at 320 and 1280 px, clipped text, 200% text, landmarks on every page, route availability, and navigation state.
- Fixed the Cloudflare Pages build: quoted a YAML flow item in `_data/providers.yml` that the Pages YAML parser rejected, and added `scripts/pages-build.sh` as the build command so Pages validates data and SEO before publishing.
- Workflows: actions pinned to commit SHAs, timeouts, `persist-credentials: false`, Node version from `.node-version`.
- Diagnostics now work on Cloudflare Pages: Pages Functions in `functions/api/` serve `/api/diagnose` and `/api/health` using `fetch()` and DNS over HTTPS, with the same URL, IP, redirect, Origin, body size, and rate limit checks as the Node server. TLS, HTTP version, server address, and connection timings are reported as not measured there. The IP, target, and header modules no longer import Node built-ins, so both runtimes share them.
- `main` is protected by a ruleset requiring pull requests and passing CI. Secret scanning and push protection are enabled.
- Updated eslint 10, @eslint/js 10, globals 17, TypeScript 7, and bigdecimal 4.1. Dependabot now groups npm minor and patch updates and ignores `@types/node` majors.

## 2.0.0 - 2026-12-28

- Rebuilt the site as a CDN provider directory with 30 providers in 7 categories, sourced from `_data/providers.yml`.
- Added provider pages, a comparison tool, a CDN URL builder, and a diagnostics tool backed by a Node.js API with SSRF protection.
- New neo-brutalist design system with light and dark themes, replacing jQuery and Font Awesome on the site itself.
- Accessibility, responsive, SEO, unit, API, and Lighthouse checks in CI. Weekly external link check.
- Moved `/pages/about/`, `/pages/contact/`, `/pages/privacy-policy/`, and `/CDN-MAPPING/` with 301 redirects. Removed the empty fonts and analytics library pages.
- The self-hosted library and all `/cdn/` URLs are unchanged.

## 1.1.0

- Expanded local CDN validation rules.
- Added contributor documentation and GitHub templates.
- Added GitHub Actions validation workflow.
- Fixed version index coverage for DOMPurify.

## 1.0.0 - 2026-05-22

- Initial Jekyll local CDN platform.
