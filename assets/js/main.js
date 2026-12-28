import { initCopyButtons, initMenu, initTheme } from './lib/ui.js';
import { RETRY_KEY, assetUrlsToRefresh, shouldRetry } from './lib/stale-assets.js';

initMenu();
initTheme();
initCopyButtons();

/** @returns {Storage | null} */
function sessionStore() {
  try { return window.sessionStorage; } catch { return null; }
}

/** @param {string} module */
function showLoadError(module) {
  const main = document.getElementById('main');
  if (!main || main.querySelector('[data-load-error]')) return;
  const note = document.createElement('p');
  note.className = 'notice notice-bad';
  note.setAttribute('role', 'alert');
  note.dataset.loadError = module;
  note.textContent = 'This page could not finish loading. Reload the page to try again. If it keeps happening, clear the browser cache for this site.';
  main.prepend(note);
}

/**
 * A failed import usually means the browser cached an older module than the one importing it.
 * Re-download the site's scripts and styles past the cache, then reload once.
 * @param {string} module
 */
async function recover(module) {
  const store = sessionStore();
  if (!shouldRetry(store)) { showLoadError(module); return; }
  const urls = assetUrlsToRefresh(performance.getEntriesByType('resource'), location.origin, [`/assets/js/pages/${module}.js`]);
  try {
    await Promise.all(urls.map((url) => fetch(url, { cache: 'reload', credentials: 'same-origin' })));
  } catch {
    showLoadError(module);
    return;
  }
  location.reload();
}

const module = document.body.dataset.module;
if (module && /^[a-z-]+$/.test(module)) {
  import(`./pages/${module}.js`).then((page) => {
    page.init();
    sessionStore()?.removeItem(RETRY_KEY);
  }).catch((error) => {
    console.error(`Could not load the ${module} module`, error);
    recover(module);
  });
}
