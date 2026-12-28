import { buildCustomUrl, buildLocalUrl, buildPublicUrl, EXAMPLES } from '../lib/url-builder.js';

/**
 * @typedef {{ kind: string, base: string, label: string }} Source
 * @typedef {{ slug: string, name: string, sources: Source[] }} BuilderProvider
 * @typedef {{ slug: string, name: string, version: string, files: string[] }} LibraryEntry
 */

const FIELD_IDS = {
  package: 'b-package', version_npm: 'b-version-npm', version_cdnjs: 'b-version-cdnjs', library: 'b-lib',
  user: 'b-user', repo: 'b-repo', ref: 'b-ref', file: 'b-file', base: 'c-base', asset: 'c-asset',
};

export function init() {
  const form = document.querySelector('[data-builder]');
  const dataEl = document.getElementById('builder-data');
  if (!(form instanceof HTMLFormElement) || !dataEl) return;
  const builderForm = form;
  /** @type {{ providers: BuilderProvider[], library: LibraryEntry[], origin: string }} */
  const data = JSON.parse(dataEl.textContent || '{}');

  const $ = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
  const providerSelect = /** @type {HTMLSelectElement} */ (document.getElementById('b-provider'));
  const sourceSelect = /** @type {HTMLSelectElement} */ (document.getElementById('b-source'));
  const customProvider = /** @type {HTMLSelectElement} */ (document.getElementById('c-provider'));
  const hostHint = /** @type {HTMLElement} */ (document.querySelector('[data-host-hint]'));
  const libSelect = /** @type {HTMLSelectElement} */ (document.getElementById('l-lib'));
  const fileSelect = /** @type {HTMLSelectElement} */ (document.getElementById('l-file'));
  const resultBox = /** @type {HTMLElement} */ (document.querySelector('[data-result]'));
  const resultEmpty = /** @type {HTMLElement} */ (document.querySelector('[data-result-empty]'));
  const resultUrl = /** @type {HTMLElement} */ (document.querySelector('[data-result-url]'));
  const resultKind = /** @type {HTMLElement} */ (document.querySelector('[data-result-kind]'));
  const resultNote = /** @type {HTMLElement} */ (document.querySelector('[data-result-note]'));
  const resultCopy = /** @type {HTMLButtonElement} */ (document.querySelector('[data-result-copy]'));
  const resultDiag = /** @type {HTMLAnchorElement} */ (document.querySelector('[data-result-diag]'));
  const examples = /** @type {HTMLElement} */ (document.querySelector('[data-examples]'));
  const diagBase = resultDiag.getAttribute('href') || '/diagnostics/';
  /** @type {Set<string>} */
  const touched = new Set();

  const mode = () => /** @type {HTMLInputElement} */ (builderForm.querySelector('input[name="mode"]:checked')).value;
  const provider = () => data.providers.find((p) => p.slug === providerSelect.value);
  const source = () => provider()?.sources[sourceSelect.selectedIndex];

  function fillSources() {
    sourceSelect.replaceChildren(...(provider()?.sources || []).map((s) => {
      const o = document.createElement('option');
      o.value = s.kind;
      o.textContent = s.label;
      return o;
    }));
    showFields();
  }

  function showFields() {
    const kind = source()?.kind;
    for (const group of builderForm.querySelectorAll('[data-fields]')) {
      /** @type {HTMLElement} */ (group).hidden = /** @type {HTMLElement} */ (group).dataset.fields !== kind;
    }
    const optional = document.querySelector('[data-file-optional]');
    if (optional) optional.textContent = kind === 'npm' ? '(optional)' : '(required)';
  }

  function showPanel() {
    for (const panel of builderForm.querySelectorAll('[data-mode-panel]')) {
      /** @type {HTMLElement} */ (panel).hidden = /** @type {HTMLElement} */ (panel).dataset.modePanel !== mode();
    }
  }

  /** @param {string} name @param {string | undefined} message */
  function setError(name, message) {
    const err = builderForm.querySelector(`[data-err="${name}"]`);
    if (!(err instanceof HTMLElement)) return;
    const showIt = Boolean(message) && touched.has(name);
    err.hidden = !showIt;
    err.textContent = showIt ? message || '' : '';
    const key = name === 'version' ? (source()?.kind === 'cdnjs' ? 'version_cdnjs' : 'version_npm') : name;
    const input = document.getElementById(FIELD_IDS[/** @type {keyof typeof FIELD_IDS} */ (key)] || '');
    if (input) input.setAttribute('aria-invalid', String(showIt));
  }

  /** @returns {import('../lib/url-builder.js').BuildResult} */
  function compute() {
    const m = mode();
    if (m === 'public') {
      const s = source();
      if (!s) return { ok: false, errors: {} };
      const kind = s.kind;
      return buildPublicUrl({
        kind, base: s.base,
        package: $('b-package').value, library: $('b-lib').value,
        version: kind === 'cdnjs' ? $('b-version-cdnjs').value : $('b-version-npm').value,
        user: $('b-user').value, repo: $('b-repo').value, ref: $('b-ref').value, file: $('b-file').value,
      });
    }
    if (m === 'custom') return buildCustomUrl({ base: $('c-base').value, asset: $('c-asset').value });
    return buildLocalUrl(data.origin, fileSelect.value);
  }

  function update() {
    const result = compute();
    const errors = result.ok ? {} : result.errors;
    for (const name of ['package', 'version', 'library', 'user', 'repo', 'ref', 'file', 'base', 'asset']) setError(name, /** @type {Record<string, string>} */ (errors)[name]);
    resultBox.hidden = !result.ok;
    resultEmpty.hidden = result.ok;
    if (!result.ok) return;
    resultUrl.textContent = result.url;
    resultCopy.dataset.copy = result.url;
    const diag = new URL(diagBase, location.href);
    diag.searchParams.set('url', result.url);
    resultDiag.href = diag.pathname + diag.search;
    const m = mode();
    resultKind.textContent = m === 'public' ? 'Public URL' : m === 'custom' ? 'Account-specific URL' : 'Self-hosted file';
    resultNote.textContent = m === 'public'
      ? 'Works for anyone without an account. Pin the exact version in production.'
      : m === 'custom'
        ? 'Works only after this hostname is configured in your own CDN account and points at your origin. Test it before you ship it.'
        : 'Served from this site. The file exists in the repository registry.';
  }

  function fillLibrary() {
    libSelect.replaceChildren(...data.library.map((l, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = `${l.name} ${l.version}`;
      return o;
    }));
    fillFiles();
  }

  function fillFiles() {
    const lib = data.library[Number(libSelect.value)];
    fileSelect.replaceChildren(...(lib ? lib.files : []).map((path) => {
      const o = document.createElement('option');
      o.value = path;
      o.textContent = path.replace(`/cdn/${lib.slug}/${lib.version}/`, '');
      return o;
    }));
  }

  /** @param {typeof EXAMPLES[number]} ex */
  function applyExample(ex) {
    /** @type {HTMLInputElement} */ (builderForm.querySelector('input[name="mode"][value="public"]')).checked = true;
    providerSelect.value = ex.provider;
    fillSources();
    const idx = (provider()?.sources || []).findIndex((s) => s.kind === ex.kind);
    sourceSelect.selectedIndex = Math.max(idx, 0);
    showFields();
    showPanel();
    const v = ex.values;
    $('b-package').value = v.package || '';
    $('b-lib').value = v.library || '';
    $('b-version-npm').value = v.version || '';
    $('b-version-cdnjs').value = v.version || '';
    $('b-file').value = v.file || '';
    touched.clear();
    update();
  }

  for (const ex of EXAMPLES) {
    if (!data.providers.some((p) => p.slug === ex.provider)) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-sm btn-ghost';
    b.textContent = ex.label;
    b.addEventListener('click', () => applyExample(ex));
    examples.appendChild(b);
  }

  providerSelect.addEventListener('change', () => { fillSources(); update(); });
  sourceSelect.addEventListener('change', () => { showFields(); update(); });
  libSelect.addEventListener('change', () => { fillFiles(); update(); });
  fileSelect.addEventListener('change', update);
  customProvider.addEventListener('change', () => {
    const option = customProvider.selectedOptions[0];
    const hint = option?.dataset.hint;
    hostHint.hidden = !hint;
    hostHint.textContent = hint ? `Typical hostname for this provider: ${hint}. Copy the exact value from your own account.` : '';
  });
  builderForm.addEventListener('input', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.name) {
      touched.add(target.name);
      if (target.name === 'version') touched.add('version');
    }
    update();
  });
  builderForm.addEventListener('focusout', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.name) { touched.add(event.target.name); update(); }
  });
  builderForm.addEventListener('change', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'mode') { showPanel(); update(); }
  });
  builderForm.addEventListener('submit', (event) => event.preventDefault());
  builderForm.addEventListener('reset', () => window.setTimeout(() => {
    touched.clear();
    hostHint.hidden = true;
    fillSources();
    fillLibrary();
    showPanel();
    update();
  }, 0));

  fillSources();
  fillLibrary();
  const params = new URLSearchParams(location.search);
  const wanted = params.get('provider');
  if (wanted && data.providers.some((p) => p.slug === wanted)) { providerSelect.value = wanted; fillSources(); }
  showPanel();
  update();
}
