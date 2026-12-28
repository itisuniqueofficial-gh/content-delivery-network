export function init() {
  const form = document.querySelector('[data-library-form]');
  const list = document.querySelector('[data-library-list]');
  const count = document.querySelector('[data-library-count]');
  const empty = document.querySelector('[data-library-empty]');
  if (!(form instanceof HTMLFormElement) || !(list instanceof HTMLElement) || !(count instanceof HTMLElement) || !(empty instanceof HTMLElement)) return;
  const ui = { list, count, empty };
  const items = [...list.querySelectorAll('li.lib-item')].map((el) => /** @type {HTMLElement} */ (el));
  const q = /** @type {HTMLInputElement} */ (form.elements.namedItem('q'));
  const status = /** @type {HTMLSelectElement} */ (form.elements.namedItem('status'));
  const sort = /** @type {HTMLSelectElement} */ (form.elements.namedItem('sort'));

  function apply() {
    const tokens = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const sorted = items.slice().sort((a, b) => sort.value === 'added'
      ? (b.dataset.added || '').localeCompare(a.dataset.added || '') || (a.dataset.name || '').localeCompare(b.dataset.name || '')
      : (a.dataset.name || '').localeCompare(b.dataset.name || ''));
    let visible = 0;
    for (const item of sorted) {
      const show = (status.value === 'all' || item.dataset.status === status.value)
        && tokens.every((t) => (item.dataset.search || '').includes(t));
      item.hidden = !show;
      if (show) visible += 1;
      ui.list.appendChild(item);
    }
    ui.count.textContent = `${visible} ${visible === 1 ? 'asset' : 'assets'}${visible === items.length ? '' : ` of ${items.length} match`}`;
    ui.empty.toggleAttribute('hidden', visible !== 0);
  }

  form.addEventListener('input', apply);
  form.addEventListener('change', apply);
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', () => window.setTimeout(apply, 0));
  const initial = new URLSearchParams(location.search).get('q');
  if (initial) q.value = initial.slice(0, 100);
  apply();
}
