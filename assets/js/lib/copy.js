/**
 * @typedef {{ ok: true, method: 'clipboard' | 'execCommand' } | { ok: false, reason: 'denied' | 'unsupported' | 'empty' }} CopyResult
 */

/**
 * Copy text to the clipboard. Uses the async Clipboard API when it is available in a
 * secure context, and falls back to a hidden textarea with execCommand.
 * @param {string} text
 * @returns {Promise<CopyResult>}
 */
export async function copyText(text) {
  if (typeof text !== 'string' || text.length === 0) return { ok: false, reason: 'empty' };
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: 'clipboard' };
    } catch (error) {
      // Permission denied or document not focused. Try the fallback before reporting failure.
      const fallback = legacyCopy(text);
      return fallback ? { ok: true, method: 'execCommand' } : { ok: false, reason: 'denied' };
    }
  }
  return legacyCopy(text) ? { ok: true, method: 'execCommand' } : { ok: false, reason: 'unsupported' };
}

/**
 * @param {string} text
 * @returns {boolean}
 */
function legacyCopy(text) {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.className = 'sr-only';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (error) {
    ok = false;
  }
  area.remove();
  if (active) active.focus();
  return ok;
}
