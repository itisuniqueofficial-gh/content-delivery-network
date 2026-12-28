import { buildComparison, filterDifferences, MAX_PROVIDERS, parseSelection, toMarkdown, toText } from '../lib/compare.js';
import { copyWithFeedback } from '../lib/ui.js';

/** @typedef {import('../lib/compare.js').Comparison} Comparison */

/**
 * @param {string} tag
 * @param {{ className?: string, text?: string, attrs?: Record<string, string> }} [options]
 * @returns {HTMLElement}
 */
function el(tag, { className, text, attrs } = {}) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
  return node;
}

/** @param {string} value */
function isHttpUrl(value) {
  return /^https?:\/\/\S+$/.test(value);
}

export async function init() {
  const root = document.querySelector('.wrap[data-src]');
  if (!(root instanceof HTMLElement)) return;
  /** @param {string} s @returns {HTMLElement | null} */
  const q = (s) => root.querySelector(s);
  const controls = q('[data-compare-controls]');
  const select = /** @type {HTMLSelectElement | null} */ (q('[data-add-select]'));
  const addButton = q('[data-add-button]');
  const diffOnly = /** @type {HTMLInputElement | null} */ (q('[data-diff-only]'));
  const chosenList = q('[data-chosen]');
  const actions = q('[data-cmp-actions]');
  const output = q('[data-cmp-output]');
  const status = q('[data-cmp-status]');
  const hint = q('[data-cmp-hint]');
  const note = q('[data-cmp-note]');
  const errorEl = q('[data-cmp-error]');
  if (!controls || !select || !addButton || !diffOnly || !chosenList || !actions || !output || !status || !hint || !note || !errorEl) return;
  const ui = { hint, actions, note, output, status };

  /** @type {Record<string, any>[]} */
  let providers;
  /** @type {Record<string, string>} */
  let categories;
  try {
    const response = await fetch(root.dataset.src || '', { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    providers = await response.json();
    categories = JSON.parse(document.getElementById('cmp-categories')?.textContent || '{}');
  } catch (error) {
    errorEl.hidden = false;
    return;
  }
  const providerBase = root.dataset.providerBase || '/providers/';
  let slugs = parseSelection(new URLSearchParams(location.search).get('p'), providers);

  controls.hidden = false;
  for (const p of providers) {
    if (p.status !== 'operational') continue;
    const option = document.createElement('option');
    option.value = p.slug;
    option.textContent = p.name;
    select.appendChild(option);
  }

  function comparison() {
    return buildComparison(providers, slugs, categories);
  }

  /** @param {string} slug */
  function remove(slug) {
    slugs = slugs.filter((s) => s !== slug);
    render();
    select?.focus();
  }

  function render() {
    for (const option of select ? [...select.options] : []) option.disabled = slugs.includes(option.value);
    chosenList?.replaceChildren(...slugs.map((slug) => {
      const p = providers.find((x) => x.slug === slug);
      const li = el('li', { text: p?.name || slug });
      const button = el('button', { className: 'btn btn-sm btn-ghost', text: 'Remove', attrs: { type: 'button', 'aria-label': `Remove ${p?.name || slug} from comparison` } });
      button.addEventListener('click', () => remove(slug));
      li.appendChild(button);
      return li;
    }));
    const url = new URL(location.href);
    if (slugs.length) url.searchParams.set('p', slugs.join(',')); else url.searchParams.delete('p');
    history.replaceState(null, '', url.pathname + url.search);

    const ready = slugs.length >= 2;
    ui.hint.hidden = ready;
    ui.actions.hidden = !ready;
    ui.note.hidden = !ready;
    if (!ready) {
      ui.output.replaceChildren();
      ui.status.textContent = slugs.length === 0 ? 'No providers selected.' : 'Add one more provider to start comparing.';
      return;
    }
    const full = comparison();
    const shown = filterDifferences(full, diffOnly?.checked ?? false);
    const differing = full.groups.reduce((n, g) => n + g.rows.filter((r) => r.differs).length, 0);
    ui.status.textContent = `Comparing ${slugs.length} providers. ${differing} rows differ.`;
    ui.output.replaceChildren(shown.groups.length ? table(shown) : el('p', { className: 'empty', text: 'These providers have identical values for every row.' }));
  }

  /** @param {Comparison} cmp */
  function table(cmp) {
    const t = el('table', { className: 'cmp-table' });
    t.appendChild(el('caption', { className: 'sr-only', text: 'Provider comparison' }));
    const headRow = el('tr');
    headRow.appendChild(el('th', { text: 'Attribute', attrs: { scope: 'col' } }));
    for (const p of cmp.providers) {
      const th = el('th', { attrs: { scope: 'col' } });
      const a = el('a', { text: p.name, attrs: { href: `${providerBase}${p.slug}/` } });
      th.appendChild(a);
      headRow.appendChild(th);
    }
    t.appendChild(el('thead')).appendChild(headRow);
    const body = el('tbody');
    for (const group of cmp.groups) {
      const g = el('tr', { className: 'group' });
      g.appendChild(el('th', { text: group.title, attrs: { colspan: String(cmp.providers.length + 1), scope: 'colgroup' } }));
      body.appendChild(g);
      for (const row of group.rows) {
        const tr = el('tr', { className: row.differs ? 'differs' : '' });
        const th = el('th', { text: row.label, attrs: { scope: 'row' } });
        if (row.differs) th.appendChild(el('span', { className: 'diff-flag', text: 'Differs' }));
        tr.appendChild(th);
        row.values.forEach((value, i) => {
          const td = el('td', { attrs: { 'data-label': cmp.providers[i].name } });
          if (isHttpUrl(value)) {
            const link = el('a', { text: `${cmp.providers[i].name} ${row.label.toLowerCase()}`, attrs: { href: value, rel: 'noopener noreferrer', target: '_blank' } });
            link.appendChild(el('span', { className: 'sr-only', text: ' (opens in a new tab)' }));
            td.appendChild(link);
          }
          else td.textContent = value;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      }
    }
    t.appendChild(body);
    return t;
  }

  addButton.addEventListener('click', () => {
    const value = select.value;
    if (!value) { status.textContent = 'Choose a provider first.'; return; }
    if (slugs.length >= MAX_PROVIDERS) { status.textContent = `You can compare up to ${MAX_PROVIDERS} providers.`; return; }
    if (!slugs.includes(value)) slugs.push(value);
    select.value = '';
    render();
  });
  diffOnly.addEventListener('change', render);
  q('[data-cmp-clear]')?.addEventListener('click', () => { slugs = []; render(); select.focus(); });
  q('[data-copy-md]')?.addEventListener('click', (e) => copyWithFeedback(toMarkdown(filterDifferences(comparison(), diffOnly.checked)), 'comparison as Markdown', /** @type {HTMLButtonElement} */ (e.currentTarget)));
  q('[data-copy-text]')?.addEventListener('click', (e) => copyWithFeedback(toText(filterDifferences(comparison(), diffOnly.checked)), 'comparison as text', /** @type {HTMLButtonElement} */ (e.currentTarget)));
  q('[data-copy-link]')?.addEventListener('click', (e) => copyWithFeedback(location.href, 'comparison link', /** @type {HTMLButtonElement} */ (e.currentTarget)));
  render();
}
