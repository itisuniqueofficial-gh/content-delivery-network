---
layout: page
title: Diagnostics API
description: Reference for the diagnostics API, including request format, response fields, limits, error codes, and SSRF protections.
breadcrumbs:
  - { title: Documentation, url: /docs/ }
---
The diagnostics API has two runtimes with the same endpoints, request format, and response format:

- **Cloudflare Pages Function** (`functions/`, `edge/`), which serves the production site. It runs on the same origin as the site.
- **Node.js server** (`server/`), in the Docker image. It runs next to the static site (same origin) or elsewhere (set `diagnostics_api` in `_config.yml`).

The Pages Function uses `fetch()`, which does not expose the connection. It returns `null` for `protocol`, `tls`, `address`, `timing.dnsMs`, `timing.connectMs`, and `timing.tlsMs`, and its responses include `"runtime": "edge"`. It checks hostnames only; IP-address URLs get `400 invalid_url`.

## POST /api/diagnose

Request body, JSON, at most 2 KB:

```json
{ "url": "https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js" }
```

Response (200): `ok`, `finalUrl`, `status`, `protocol` (`h2` or `http/1.1`), `http3Advertised`, `tls` (protocol, cipher, issuer, validity), `timing` (`dnsMs`, `connectMs`, `tlsMs`, `ttfbMs`, `totalMs`), `chain` (each hop with status and location), `headers`, `cache` (interpreted cache headers), and `contentType`. Fields the server cannot measure are `null`.

## GET /api/health

Returns `{ "status": "ok" }` from the Node server and `{ "status": "ok", "runtime": "edge" }` from the Pages Function. The diagnostics page uses it to detect whether the service is deployed and which fields it can measure.

## Errors

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_url` | Not an absolute http or https URL, contains credentials, or uses a disallowed port. |
| 403 | `blocked_target` | The host resolves to a loopback, private, link-local, reserved, or metadata address. |
| 413 | `payload_too_large` | The request body exceeds the limit. |
| 415 | `unsupported_media_type` | The body is not JSON. |
| 429 | `rate_limited` | Too many requests from one client. Retry after the `Retry-After` seconds. |
| 502 | `upstream_error` | The target failed, timed out, or redirected too many times. |

## Protections

- Only ports 80 and 443 and the `http` and `https` schemes.
- Each hostname is resolved, and every returned address is checked against blocked ranges. The Node server resolves with the system resolver and pins the connection to the checked address, which prevents DNS rebinding between check and connect. The Pages Function resolves A and AAAA records over DNS over HTTPS (`cloudflare-dns.com`). Workers cannot pin connections, but Cloudflare's edge refuses `fetch()` to private, loopback, link-local, and internal Cloudflare addresses and to IP literals, so a DNS change after the check cannot reach an internal address.
- Redirects are followed manually, up to 5, and each destination is validated again.
- Fixed connect and total timeouts. The body is never downloaded.
- Per-client rate limit with `Retry-After`. On Pages, the in-memory limit (20 per minute) applies per Workers isolate, and a zone WAF rule blocks more than 5 requests per 10 seconds per client on `/api/diagnose`.
- Request bodies are size-limited, and responses carry no-store caching and security headers.
- URLs and results are not logged or stored.

## Configuration

See the README for `PORT`, `CORS_ORIGINS`, `RATE_LIMIT_PER_MINUTE`, `TRUST_PROXY`, and `STATIC_DIR`.
