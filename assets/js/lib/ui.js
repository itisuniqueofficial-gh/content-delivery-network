import { copyText } from './copy.js';
import { notify } from './toast.js';

/** Wire the mobile menu toggle. */
export function initMenu() {
  const toggle = document.querySelector('[data-menu-toggle]');
  const nav = document.getElementById('primary-nav');
  if (!(toggle instanceof HTMLButtonElement) || !nav) return;
  const set = (/** @type {boolean} */ open) => {
    nav.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', String(open));
  };
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      set(false);
      toggle.focus();
    }
  });
}

/** Wire the light and dark theme toggle. */
export function initTheme() {
  const button = document.querySelector('[data-theme-toggle]');
  const label = document.querySelector('[data-theme-label]');
  if (!(button instanceof HTMLButtonElement)) return;
  const root = document.documentElement;
  const sync = () => {
    const dark = root.getAttribute('data-theme') === 'dark';
    button.setAttribute('aria-pressed', String(dark));
    if (label) label.textContent = dark ? 'Dark' : 'Light';
  };
  sync();
  button.addEventListener('click', () => {
    const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (error) { /* storage unavailable */ }
    sync();
  });
}

/**
 * Perform a copy and give visible, announced feedback. Shared by every copy control.
 * @param {string} text
 * @param {string} label What was copied, used in the message.
 * @param {HTMLButtonElement | null} [button]
 */
export async function copyWithFeedback(text, label, button = null) {
  const result = await copyText(text);
  if (result.ok) {
    notify(`Copied ${label}.`);
    flash(button, 'is-copied', 'Copied');
  } else {
    const why = result.reason === 'empty'
      ? 'There is nothing to copy yet.'
      : 'Your browser blocked clipboard access. Select the text and copy it manually.';
    notify(`Could not copy ${label}. ${why}`, 'error', 5000);
    flash(button, 'is-failed', 'Failed');
  }
  return result;
}

/**
 * @param {HTMLButtonElement | null} button
 * @param {string} className
 * @param {string} text
 */
function flash(button, className, text) {
  if (!button) return;
  const original = button.dataset.originalText || button.textContent || 'Copy';
  button.dataset.originalText = original;
  button.classList.add(className);
  button.textContent = text;
  window.clearTimeout(Number(button.dataset.timer));
  button.dataset.timer = String(window.setTimeout(() => {
    button.classList.remove('is-copied', 'is-failed');
    button.textContent = original;
  }, 1500));
}

/** One delegated handler for every `[data-copy]` button on the page. */
export function initCopyButtons() {
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('button[data-copy]') : null;
    if (!(target instanceof HTMLButtonElement)) return;
    copyWithFeedback(target.dataset.copy || '', target.dataset.copyLabel || 'text', target);
  });
}
