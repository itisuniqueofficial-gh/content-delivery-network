// One visible notification at a time. An identical message restarts the timer instead of stacking.

/** @type {{ message: string, timer: number | undefined } | null} */
let current = null;
/** @type {HTMLElement | null} */
let element = null;

/**
 * Show a message in the shared live region.
 * @param {string} message
 * @param {'info' | 'error'} [kind]
 * @param {number} [ms]
 */
export function notify(message, kind = 'info', ms = 2500) {
  const region = document.querySelector('[data-toast-region]');
  if (!region) return;
  if (current && current.message === message && element) {
    window.clearTimeout(current.timer);
    current.timer = window.setTimeout(clear, ms);
    return;
  }
  clear();
  element = document.createElement('p');
  element.className = kind === 'error' ? 'toast toast-error' : 'toast';
  element.textContent = message;
  region.appendChild(element);
  current = { message, timer: window.setTimeout(clear, ms) };
}

function clear() {
  if (current) window.clearTimeout(current.timer);
  if (element) element.remove();
  current = null;
  element = null;
}
