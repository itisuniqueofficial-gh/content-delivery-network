import { initCopyButtons, initMenu, initTheme } from './lib/ui.js';

initMenu();
initTheme();
initCopyButtons();

const module = document.body.dataset.module;
if (module && /^[a-z-]+$/.test(module)) {
  import(`./pages/${module}.js`).then((page) => page.init()).catch((error) => {
    console.error(`Could not load the ${module} module`, error);
    const main = document.getElementById('main');
    if (main) {
      const note = document.createElement('p');
      note.className = 'notice notice-bad';
      note.textContent = 'This page could not finish loading. Reload the page to try again.';
      main.prepend(note);
    }
  });
}
