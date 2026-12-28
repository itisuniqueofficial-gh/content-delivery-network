# Changelog

## Unreleased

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
