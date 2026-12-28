import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const MIME = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.map': 'application/json; charset=utf-8',
});
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.xml', '.txt']);

/** @typedef {{ pattern: RegExp, headers: Record<string, string>, detach: string[] }} HeaderRule */

/**
 * Parse a Netlify and Cloudflare Pages style _headers file. Header names are lowercased.
 * @param {string} text
 * @returns {HeaderRule[]}
 */
export function parseHeadersFile(text) {
  /** @type {HeaderRule[]} */
  const rules = [];
  /** @type {HeaderRule | null} */
  let current = null;
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      const source = line.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      current = { pattern: new RegExp(`^${source}$`), headers: {}, detach: [] };
      rules.push(current);
    } else if (current) {
      const trimmed = line.trim();
      // "! Name" removes a header set by an earlier matching rule, as on Cloudflare Pages.
      if (trimmed.startsWith('!')) { current.detach.push(trimmed.slice(1).trim().toLowerCase()); continue; }
      const idx = trimmed.indexOf(':');
      if (idx > 0) current.headers[trimmed.slice(0, idx).trim().toLowerCase()] = trimmed.slice(idx + 1).trim();
    }
  }
  return rules;
}

/**
 * Headers for a path, applied the way Cloudflare Pages does: every matching rule in order,
 * detached headers removed, and repeated header names joined with ", ".
 * @param {HeaderRule[]} rules
 * @param {string} pathname
 * @returns {Record<string, string>} Lowercased header names.
 */
export function headersFor(rules, pathname) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const rule of rules) {
    if (!rule.pattern.test(pathname)) continue;
    for (const name of rule.detach) delete out[name];
    for (const [name, value] of Object.entries(rule.headers)) out[name] = name in out ? `${out[name]}, ${value}` : value;
  }
  return out;
}

/**
 * Parse a _redirects file into exact path rules.
 * @param {string} text
 * @returns {{ from: string, to: string, status: number }[]}
 */
export function parseRedirectsFile(text) {
  return text.split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.split(/\s+/))
    .filter((p) => p.length >= 2 && p[0].startsWith('/') && p[1].startsWith('/'))
    .map((p) => ({ from: p[0], to: p[1], status: Number(p[2]) || 301 }));
}

/**
 * @param {string} root
 */
export function createStaticHandler(root) {
  const base = path.resolve(root);
  const read = (/** @type {string} */ name) => { try { return fs.readFileSync(path.join(base, name), 'utf8'); } catch { return ''; } };
  const headerRules = parseHeadersFile(read('_headers'));
  const redirects = parseRedirectsFile(read('_redirects'));
  /** @type {Map<string, Buffer>} */
  const gzipCache = new Map();

  /**
   * @param {string} pathname
   * @returns {{ file: string, stat: fs.Stats } | null}
   */
  function locate(pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { return null; }
    if (decoded.includes('\0')) return null;
    const target = path.resolve(base, `.${path.posix.normalize(decoded)}`);
    if (target !== base && !target.startsWith(base + path.sep)) return null;
    /** @type {string[]} */
    const candidates = decoded.endsWith('/') ? [path.join(target, 'index.html')] : [target, path.join(target, 'index.html')];
    for (const candidate of candidates) {
      try {
        const stat = fs.statSync(candidate);
        const name = path.basename(candidate);
        if (stat.isFile() && !name.startsWith('_')) return { file: candidate, stat };
      } catch { /* try the next candidate */ }
    }
    return null;
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {URL} url
   * @param {(status: number, headers: Record<string, string>) => void} writeHead
   */
  return function handle(req, res, url, writeHead) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
      res.end('Method not allowed');
      return;
    }
    const redirect = redirects.find((r) => r.from === url.pathname || r.from === `${url.pathname}/`);
    if (redirect) {
      writeHead(redirect.status, { location: redirect.to });
      res.end();
      return;
    }
    // Directory URLs without a trailing slash get a redirect, as most static hosts do.
    const found = locate(url.pathname);
    if (found && !url.pathname.endsWith('/') && path.basename(found.file) === 'index.html' && path.basename(url.pathname) !== 'index.html') {
      writeHead(301, { location: `${url.pathname}/${url.search}` });
      res.end();
      return;
    }
    let status = 200;
    let file = found;
    if (!file) {
      status = 404;
      try {
        const notFound = path.join(base, '404.html');
        file = { file: notFound, stat: fs.statSync(notFound) };
      } catch {
        writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
    }
    const ext = path.extname(file.file).toLowerCase();
    /** @type {Record<string, string>} */
    const headers = { 'content-type': MIME[ext] || 'application/octet-stream' };
    Object.assign(headers, headersFor(headerRules, url.pathname));
    if (!headers['cache-control']) headers['cache-control'] = ext === '.html' ? 'no-cache' : 'public, max-age=3600';
    const etag = `W/"${file.stat.size.toString(16)}-${Math.floor(file.stat.mtimeMs).toString(16)}"`;
    headers.etag = etag;
    headers.vary = 'Accept-Encoding';
    if (status === 200 && req.headers['if-none-match'] === etag) {
      writeHead(304, headers);
      res.end();
      return;
    }
    /** @type {Buffer} */
    let body = fs.readFileSync(file.file);
    if (COMPRESSIBLE.has(ext) && body.length > 1024 && /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''))) {
      const key = `${file.file}:${etag}`;
      let packed = gzipCache.get(key);
      if (!packed) {
        packed = zlib.gzipSync(body, { level: 9 });
        if (gzipCache.size < 500) gzipCache.set(key, packed);
      }
      body = packed;
      headers['content-encoding'] = 'gzip';
    }
    headers['content-length'] = String(body.length);
    writeHead(status, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}
