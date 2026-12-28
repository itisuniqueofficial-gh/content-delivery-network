import { buildQuery, defaultCriteria, describeCount, FLAG_NAMES, matchesRow, parseQuery, sortRows } from '../lib/directory-filter.js';
import { MAX_PROVIDERS } from '../lib/compare.js';

/** @typedef {import('../lib/directory-filter.js').Row} Row */

export function init() {
  const form = document.querySelector('[data-directory-form]');
  const tbody = document.querySelector('[data-directory-table] tbody');
  const countEl = document.querySelector('[data-result-count]');
  const emptyEl = document.querySelector('[data-empty]');
  const compareLink = document.querySelector('[data-compare-link]');
  const selectedCount = document.querySelector('[data-selected-count]');
  if (!(form instanceof HTMLFormElement) || !(tbody instanceof HTMLElement) || !(countEl instanceof HTMLElement) || !(emptyEl instanceof HTMLElement) || !(compareLink instanceof HTMLAnchorElement) || !(selectedCount instanceof HTMLElement)) return;
  const ui = { tbody, countEl, emptyEl, compareLink, selectedCount };

  /** @type {{ row: Row, el: HTMLTableRowElement, checkbox: HTMLInputElement }[]} */
  const entries = [...tbody.querySelectorAll('tr')].map((el) => {
    const d = el.dataset;
    const checkbox = /** @type {HTMLInputElement} */ (el.querySelector('input[data-compare-select]'));
    return {
      el,
      checkbox,
      row: {
        slug: d.slug || '', name: d.name || '', category: d.category || '', categoryName: d.categoryName || '', status: d.status || '',
        search: d.search || '',
        flags: { free: d.free || '', http3: d.http3 || '', ipv6: d.ipv6 || '', purge: d.purge || '', image: d.image || '', api: d.api || '' },
        score: Number(d.score || 0),
      },
    };
  });
  const baseHref = compareLink.getAttribute('href') || '/compare/';

  /** @param {string} name @returns {HTMLInputElement | HTMLSelectElement} */
  const control = (name) => /** @type {HTMLInputElement | HTMLSelectElement} */ (form.elements.namedItem(name));

  /** @param {import('../lib/directory-filter.js').Criteria} c */
  function writeControls(c) {
    control('q').value = c.q;
    control('category').value = c.category;
    control('status').value = c.status;
    control('sort').value = c.sort;
    for (const name of FLAG_NAMES) /** @type {HTMLInputElement} */ (control(name)).checked = c.flags[name];
  }

  function readControls() {
    const c = defaultCriteria();
    c.q = control('q').value;
    c.category = control('category').value;
    c.status = control('status').value;
    c.sort = control('sort').value;
    for (const name of FLAG_NAMES) c.flags[name] = /** @type {HTMLInputElement} */ (control(name)).checked;
    return c;
  }

  let lastCount = '';
  function apply() {
    const criteria = readControls();
    const sorted = sortRows(entries.map((e) => e.row), criteria.sort);
    let visible = 0;
    for (const row of sorted) {
      const entry = entries.find((e) => e.row === row);
      if (!entry) continue;
      const show = matchesRow(row, criteria);
      entry.el.hidden = !show;
      if (show) visible += 1;
      ui.tbody.appendChild(entry.el);
    }
    const text = describeCount(visible, entries.length);
    if (text !== lastCount) {
      ui.countEl.textContent = text;
      lastCount = text;
    }
    ui.emptyEl.toggleAttribute('hidden', visible !== 0);
    const query = buildQuery(criteria);
    history.replaceState(null, '', query ? `?${query}` : location.pathname);
  }

  function syncSelection() {
    const chosen = entries.filter((e) => e.checkbox.checked).map((e) => e.row.slug);
    ui.selectedCount.textContent = String(chosen.length);
    for (const e of entries) e.checkbox.disabled = !e.checkbox.checked && chosen.length >= MAX_PROVIDERS;
    const url = new URL(baseHref, location.href);
    if (chosen.length > 0) url.searchParams.set('p', chosen.join(','));
    ui.compareLink.href = url.pathname + url.search;
    ui.compareLink.setAttribute('aria-disabled', String(chosen.length < 2));
  }

  form.addEventListener('input', apply);
  form.addEventListener('change', apply);
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('reset', () => window.setTimeout(() => { writeControls(defaultCriteria()); apply(); }, 0));
  document.querySelector('[data-clear-all]')?.addEventListener('click', () => {
    writeControls(defaultCriteria());
    apply();
    control('q').focus();
  });
  tbody.addEventListener('change', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.hasAttribute('data-compare-select')) syncSelection();
  });
  compareLink.addEventListener('click', (event) => {
    if (compareLink.getAttribute('aria-disabled') === 'true') {
      event.preventDefault();
      countEl.textContent = 'Select at least 2 providers to compare.';
      lastCount = '';
    }
  });

  const categories = [...(/** @type {HTMLSelectElement} */ (control('category'))).options].map((o) => o.value);
  writeControls(parseQuery(location.search, categories));
  apply();
  syncSelection();
}
