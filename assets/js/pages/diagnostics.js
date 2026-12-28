import { formatMs, reportToText, validateInput } from '../lib/diagnostics.js';
import { copyWithFeedback } from '../lib/ui.js';

const REQUEST_TIMEOUT_MS = 20000;

export function init() {
  const root = document.querySelector('[data-api-base]');
  const form = document.querySelector('[data-diag-form]');
  if (!(root instanceof HTMLElement) || !(form instanceof HTMLFormElement)) return;
  const apiBase = (root.dataset.apiBase || '').replace(/\/+$/, '');
  const input = /** @type {HTMLInputElement} */ (document.getElementById('d-url'));
  const errorEl = /** @type {HTMLElement} */ (document.querySelector('[data-diag-error]'));
  const submit = /** @type {HTMLButtonElement} */ (document.querySelector('[data-diag-submit]'));
  const statusEl = /** @type {HTMLElement} */ (document.querySelector('[data-diag-status]'));
  const serviceEl = /** @type {HTMLElement} */ (document.querySelector('[data-service-status]'));
  const resultEl = /** @type {HTMLElement} */ (document.querySelector('[data-diag-result]'));
  /** @type {Record<string, any> | null} */
  let last = null;
  let busy = false;

  /** @param {string | null} message */
  function setError(message) {
    errorEl.hidden = !message;
    errorEl.textContent = message || '';
    input.setAttribute('aria-invalid', String(Boolean(message)));
  }

  /**
   * @param {string} tag
   * @param {string} text
   */
  const node = (tag, text) => { const n = document.createElement(tag); n.textContent = text; return n; };

  /**
   * @param {HTMLElement} body
   * @param {[string, string][]} rows
   */
  function fillTable(body, rows) {
    body.replaceChildren(...rows.map(([k, v]) => {
      const tr = document.createElement('tr');
      const th = node('th', k);
      th.setAttribute('scope', 'row');
      tr.append(th, node('td', v));
      return tr;
    }));
  }

  async function checkService() {
    try {
      const response = await fetch(`${apiBase}/api/health`, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      const body = await response.json();
      if (response.ok && body.status === 'ok') {
        serviceEl.textContent = 'The diagnostics service is available.';
        serviceEl.className = 'notice notice-ok';
        return;
      }
      throw new Error('unhealthy');
    } catch (error) {
      serviceEl.textContent = 'The diagnostics service is not reachable on this deployment. This tool needs the Node.js server from this repository, so a static-only host cannot run checks. See the Diagnostics API documentation.';
      serviceEl.className = 'notice notice-bad';
    }
  }

  /** @param {Record<string, any>} r */
  function render(r) {
    last = r;
    const summary = /** @type {HTMLElement} */ (resultEl.querySelector('[data-summary]'));
    /** @type {[string, string][]} */
    const rows = [
      ['Status', `${r.status} ${r.statusText || ''}`.trim()],
      ['Final URL', r.finalUrl],
      ['Redirects followed', String(Math.max((r.chain || []).length - 1, 0))],
      ['HTTP protocol', r.protocol === 'h2' ? 'HTTP/2' : r.protocol === 'http/1.1' ? 'HTTP/1.1' : 'Not measured'],
      ['HTTP/3', r.http3Advertised ? 'Advertised in Alt-Svc (not tested)' : 'Not advertised in Alt-Svc'],
      ['Content type', r.contentType || 'Not provided'],
      ['Content length', r.contentLength != null ? `${r.contentLength} bytes` : 'Not provided'],
      ['TLS', r.tls ? `${r.tls.protocol}, ${r.tls.cipher}` : 'Not used (plain HTTP)'],
      ['Certificate', r.tls ? `${r.tls.issuer || 'Unknown issuer'}, valid to ${r.tls.validTo || 'unknown'}${r.tls.daysRemaining != null ? ` (${r.tls.daysRemaining} days left)` : ''}` : 'Not applicable'],
      ['Server address', r.address || 'Not available'],
      ['Checked at', r.checkedAt],
    ];
    summary.replaceChildren(...rows.map(([k, v]) => {
      const d = document.createElement('div');
      d.append(node('dt', k), node('dd', v));
      return d;
    }));
    const t = r.timing || {};
    fillTable(/** @type {HTMLElement} */ (resultEl.querySelector('[data-timing]')), [
      ['DNS lookup', formatMs(t.dnsMs)], ['TCP connect', formatMs(t.connectMs)], ['TLS handshake', formatMs(t.tlsMs)],
      ['Time to first byte', formatMs(t.ttfbMs)], ['Total', formatMs(t.totalMs)],
    ]);
    const c = r.cache || {};
    /** @type {[string, string][]} */
    const cacheRows = [
      ['Cache status', c.status ? `${c.status} (from ${c.statusHeader})` : 'No cache status header found'],
      ['Cache-Control', c.cacheControl || 'Not set'],
      ['Age', c.age != null ? `${c.age} s` : 'Not set'],
      ['Expires', c.expires || 'Not set'],
      ['ETag', c.etag || 'Not set'],
      ['Last-Modified', c.lastModified || 'Not set'],
      ['Vary', c.vary || 'Not set'],
      ['Header signatures', c.hints?.length ? `${c.hints.join(', ')} (hints from headers, not proof)` : 'None recognized'],
    ];
    fillTable(/** @type {HTMLElement} */ (resultEl.querySelector('[data-cache]')), cacheRows);
    /** @type {HTMLElement} */ (resultEl.querySelector('[data-chain]')).replaceChildren(...(r.chain || []).map((/** @type {Record<string, any>} */ hop) =>
      node('li', `${hop.status} ${hop.url}${hop.location ? ` redirects to ${hop.location}` : ''}`)));
    fillTable(/** @type {HTMLElement} */ (resultEl.querySelector('[data-headers]')), Object.entries(r.headers || {}));
    resultEl.hidden = false;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const check = validateInput(input.value);
    if (!check.ok) { setError(check.error); input.focus(); return; }
    setError(null);
    busy = true;
    submit.disabled = true;
    resultEl.hidden = true;
    statusEl.textContent = 'Running diagnostics. This can take up to 20 seconds.';
    try {
      const response = await fetch(`${apiBase}/api/diagnose`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ url: check.url }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        const message = body?.error?.message || `The service returned HTTP ${response.status}.`;
        const retry = response.headers.get('retry-after');
        setError(response.status === 429 && retry ? `${message} Try again in ${retry} seconds.` : message);
        statusEl.textContent = 'Diagnostics did not run.';
        input.focus();
        return;
      }
      render(body);
      statusEl.textContent = `Finished. Final status ${body.status}.`;
    } catch (error) {
      const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
      setError(timedOut ? 'The service took too long to answer. Try again later.' : 'Could not reach the diagnostics service. Check your connection, or see the note above about this deployment.');
      statusEl.textContent = 'Diagnostics did not run.';
    } finally {
      busy = false;
      submit.disabled = false;
    }
  });

  document.querySelector('[data-copy-report-text]')?.addEventListener('click', (e) => last && copyWithFeedback(reportToText(last), 'diagnostics report', /** @type {HTMLButtonElement} */ (e.currentTarget)));
  document.querySelector('[data-copy-report-json]')?.addEventListener('click', (e) => last && copyWithFeedback(JSON.stringify(last, null, 2), 'diagnostics JSON', /** @type {HTMLButtonElement} */ (e.currentTarget)));

  const prefill = new URLSearchParams(location.search).get('url');
  if (prefill) input.value = prefill.slice(0, 2000);
  checkService();
}
