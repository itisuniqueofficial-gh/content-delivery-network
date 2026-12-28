/**
 * Pure URL building and validation. No network access and no guessing of account hostnames.
 * @typedef {{ ok: true, url: string } | { ok: false, errors: Record<string, string> }} BuildResult
 */

const NPM_NAME = /^(@[a-z0-9~-][a-z0-9._~-]*\/)?[a-z0-9~-][a-z0-9._~-]*$/;
const VERSION = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/;
const GITHUB_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const LIBRARY_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const REF = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,99}$/;

/**
 * Validate a relative file path inside a package or repository.
 * @param {string} file
 * @returns {string | null} An error message, or null when valid.
 */
export function fileError(file) {
  if (/[\s?#\\]/.test(file)) return 'Use a path without spaces, "?", "#", or backslashes.';
  if (file.startsWith('//')) return 'Use a single path, not a protocol-relative URL.';
  if (file.split('/').some((part) => part === '..' || part === '.')) return 'Path segments "." and ".." are not allowed.';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(file)) return 'Control characters are not allowed.';
  return null;
}

/**
 * @param {string} file
 * @returns {string}
 */
function cleanFile(file) {
  return file.trim().replace(/^\/+/, '');
}

/**
 * Build a public library URL.
 * @param {{ kind: string, base: string, package?: string, library?: string, version?: string, user?: string, repo?: string, ref?: string, file?: string }} input
 * @returns {BuildResult}
 */
export function buildPublicUrl(input) {
  /** @type {Record<string, string>} */
  const errors = {};
  const file = cleanFile(input.file || '');
  const version = (input.version || '').trim();
  const needFile = input.kind === 'gh' || input.kind === 'cdnjs';

  if (input.kind === 'npm') {
    const name = (input.package || '').trim();
    if (!name) errors.package = 'Enter an npm package name.';
    else if (!NPM_NAME.test(name)) errors.package = 'Use a valid lowercase npm package name, such as jquery or @scope/name.';
    if (!version) errors.version = 'Enter an exact version so the URL stays stable.';
    else if (!VERSION.test(version)) errors.version = 'Use an exact version or tag such as 3.7.1.';
  } else if (input.kind === 'cdnjs') {
    const name = (input.library || '').trim();
    if (!name) errors.library = 'Enter a library name.';
    else if (!LIBRARY_NAME.test(name)) errors.library = 'Use letters, numbers, dots, dashes, and underscores.';
    if (!version) errors.version = 'Enter a version.';
    else if (!VERSION.test(version)) errors.version = 'Use an exact version such as 3.7.1.';
  } else if (input.kind === 'gh') {
    if (!GITHUB_NAME.test((input.user || '').trim())) errors.user = 'Enter a valid GitHub user or organization.';
    if (!GITHUB_NAME.test((input.repo || '').trim())) errors.repo = 'Enter a valid repository name.';
    if (!REF.test((input.ref || '').trim())) errors.ref = 'Enter a tag or commit hash without slashes.';
  } else {
    errors.source = 'Choose a source.';
  }

  if (needFile && !file) errors.file = 'Enter the file path.';
  else if (file) {
    const problem = fileError(file);
    if (problem) errors.file = problem;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  let path;
  if (input.kind === 'npm') path = `${(input.package || '').trim()}@${version}`;
  else if (input.kind === 'cdnjs') path = `${(input.library || '').trim()}/${version}`;
  else path = `${(input.user || '').trim()}/${(input.repo || '').trim()}@${(input.ref || '').trim()}`;
  return { ok: true, url: `${input.base}${path}${file ? `/${file}` : ''}` };
}

/**
 * Join a CDN base URL with the path (and query) of an origin URL or asset path.
 * @param {{ base: string, asset: string }} input
 * @returns {BuildResult}
 */
export function buildCustomUrl(input) {
  /** @type {Record<string, string>} */
  const errors = {};
  const baseText = input.base.trim();
  const assetText = input.asset.trim();
  /** @type {URL | null} */
  let base = null;

  if (!baseText) errors.base = 'Enter your CDN base URL, for example https://cdn.example.com.';
  else {
    try {
      base = new URL(baseText);
    } catch (error) {
      errors.base = 'Enter a full URL that starts with https://.';
    }
  }
  if (base) {
    if (base.protocol !== 'https:') errors.base = 'Use an https:// base URL.';
    else if (base.username || base.password) errors.base = 'Remove credentials from the base URL.';
    else if (base.search || base.hash) errors.base = 'Remove the query string or fragment from the base URL.';
    else if (!base.hostname.includes('.') || /^[\d.]+$/.test(base.hostname) || base.hostname.includes(':')) {
      errors.base = 'Use a domain name such as cdn.example.com. IP addresses and local names are not CDN hostnames.';
    }
  }

  let path = '';
  if (!assetText) errors.asset = 'Enter an origin URL or an asset path.';
  else if (assetText.startsWith('//')) errors.asset = 'Use a full URL or a path that starts with a single "/".';
  else if (/^[a-z][a-z0-9+.-]*:/i.test(assetText)) {
    try {
      const origin = new URL(assetText);
      if (origin.protocol !== 'https:' && origin.protocol !== 'http:') errors.asset = 'Use an http or https origin URL.';
      else if (origin.username || origin.password) errors.asset = 'Remove credentials from the origin URL.';
      else path = origin.pathname + origin.search;
    } catch (error) {
      errors.asset = 'That origin URL is not valid.';
    }
  } else {
    const [withoutHash] = assetText.split('#');
    const [pathOnly, ...query] = withoutHash.split('?');
    const problem = fileError(pathOnly.replace(/^\//, ''));
    if (problem) errors.asset = problem;
    else if (/\s/.test(withoutHash)) errors.asset = 'Remove spaces from the path or query string.';
    else path = (pathOnly.startsWith('/') ? pathOnly : `/${pathOnly}`) + (query.length ? `?${query.join('?')}` : '');
  }
  if (path === '/' && !errors.asset) errors.asset = 'The path is empty. Add the file you want to serve.';
  if (Object.keys(errors).length > 0 || !base) return { ok: false, errors };

  const prefix = base.pathname.replace(/\/+$/, '');
  return { ok: true, url: `${base.origin}${prefix}${path}` };
}

/**
 * Build a URL for a file mirrored on this site.
 * @param {string} origin Site origin such as https://cdn.example.com.
 * @param {string} filePath Absolute path starting with /cdn/.
 * @returns {BuildResult}
 */
export function buildLocalUrl(origin, filePath) {
  if (!filePath.startsWith('/cdn/') || fileError(filePath.slice(1))) {
    return { ok: false, errors: { file: 'Choose a file from the list.' } };
  }
  return { ok: true, url: `${origin.replace(/\/+$/, '')}${filePath}` };
}

/**
 * Real examples that exist upstream. Each is verified by scripts/check-links.mjs --examples.
 * @type {{ provider: string, kind: string, label: string, values: Record<string, string> }[]}
 */
export const EXAMPLES = [
  { provider: 'jsdelivr', kind: 'npm', label: 'jQuery on jsDelivr', values: { package: 'jquery', version: '3.7.1', file: 'dist/jquery.min.js' } },
  { provider: 'unpkg', kind: 'npm', label: 'React on unpkg', values: { package: 'react', version: '18.3.1', file: 'umd/react.production.min.js' } },
  { provider: 'cdnjs', kind: 'cdnjs', label: 'jQuery on cdnjs', values: { library: 'jquery', version: '3.7.1', file: 'jquery.min.js' } },
  { provider: 'esm-sh', kind: 'npm', label: 'React on esm.sh', values: { package: 'react', version: '19.2.0', file: '' } },
];
