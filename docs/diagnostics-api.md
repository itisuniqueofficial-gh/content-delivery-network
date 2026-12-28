---
layout: page
title: Diagnostics API
description: Reference for the diagnostics API, including request format, response fields, limits, error codes, and SSRF protections.
breadcrumbs:
  - { title: Documentation, url: /docs/ }
---
The diagnostics API is a small Node.js service in `server/`. It runs next to the static site (same origin) or elsewhere (set `diagnostics_api` in `_config.yml`).

## POST /api/diagnose

Request body, JSON, at most 2 KB:

```json
{ "url": "https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js" }
```

Response (200): `ok`, `finalUrl`, `status`, `protocol` (`h2` or `http/1.1`), `http3Advertised`, `tls` (protocol, cipher, issuer, validity), `timing` (`dnsMs`, `connectMs`, `tlsMs`, `ttfbMs`, `totalMs`), `chain` (each hop with status and location), `headers`, `cache` (interpreted cache headers), and `contentType`. Fields the server cannot measure are `null`.

## GET /api/health

Returns `{ "status": "ok" }`. The diagnostics page uses it to detect whether the service is deployed.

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
- Each hostname is resolved by the server, every returned address is checked against blocked ranges, and the connection is pinned to the checked address. This prevents DNS rebinding between check and connect.
- Redirects are followed manually, up to 5, and each destination is validated again.
- Fixed connect and total timeouts. The body is never downloaded.
- Per-client rate limit with `Retry-After`.
- Request bodies are size-limited, and responses carry no-store caching and security headers.
- URLs and results are not logged or stored.

## Configuration

See the README for `PORT`, `CORS_ORIGINS`, `RATE_LIMIT_PER_MINUTE`, `TRUST_PROXY`, and `STATIC_DIR`.
