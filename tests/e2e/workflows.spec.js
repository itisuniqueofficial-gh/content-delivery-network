import { expect, test } from './fixtures.js';

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

/**
 * Read the clipboard to assert exactly what a copy button wrote. The site denies clipboard-read in
 * its Permissions-Policy (it never reads the clipboard), so the read happens in a test-only page on
 * the same origin, served by the test without that header. The clipboard is shared by the context.
 * @param {import('@playwright/test').Page} page
 */
const clipboard = async (page) => {
  const reader = await page.context().newPage();
  await reader.route('**/__test-clipboard-reader', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>clipboard</title>' }));
  await reader.goto(new URL('/__test-clipboard-reader', page.url()).href);
  const text = await reader.evaluate(() => navigator.clipboard.readText());
  await reader.close();
  return text;
};

test.describe('provider directory', () => {
  test('search, filters, sort, counts, empty state, and clear', async ({ page }) => {
    await page.goto('/providers/');
    const rows = page.locator('[data-directory-table] tbody tr:visible');
    const total = await page.locator('[data-directory-table] tbody tr').count();
    await expect(rows).toHaveCount(total - 1, { timeout: 5000 });
    await expect(page.locator('[data-result-count]')).toHaveText(`${total - 1} of ${total} providers match`);

    await page.getByLabel('Search').fill('bunny');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Bunny CDN');
    await expect(page).toHaveURL(/\?q=bunny$/);

    await page.getByLabel('Search').fill('');
    await page.getByLabel('Category').selectOption('open-source-library-cdn');
    await expect(rows).toHaveCount(2);
    await page.getByLabel('Category').selectOption('all');

    await page.getByLabel('Free tier').check();
    await page.getByLabel('HTTP/3').check();
    const names = await rows.locator('th a').allTextContents();
    expect(names).toContain('Cloudflare CDN');
    expect(names).not.toContain('Bunny CDN');
    expect(names).not.toContain('unpkg');

    await page.getByLabel('Search').fill('zzzz-no-match');
    await expect(page.locator('[data-empty]')).toBeVisible();
    await page.getByRole('button', { name: 'Clear all filters' }).click();
    await expect(page.locator('[data-empty]')).toBeHidden();
    await expect(rows).toHaveCount(total - 1);
    await expect(page.getByLabel('Free tier')).not.toBeChecked();

    await page.getByLabel('Status').selectOption('all');
    await expect(rows).toHaveCount(total);
    await expect(page.getByRole('link', { name: 'StackPath' })).toBeVisible();

    await page.getByLabel('Sort').selectOption('name');
    const sorted = await rows.locator('th a').allTextContents();
    expect(sorted).toEqual([...sorted].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
  });

  test('restores filters from the URL', async ({ page }) => {
    await page.goto('/providers/?category=image-media-network&free=1');
    await expect(page.getByLabel('Category')).toHaveValue('image-media-network');
    await expect(page.getByLabel('Free tier')).toBeChecked();
    await expect(page.locator('[data-directory-table] tbody tr:visible')).toHaveCount(2);
  });

  test('home search submits to the directory', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Search providers').fill('fastly');
    await page.getByRole('button', { name: 'Search' }).click();
    await expect(page).toHaveURL(/\/providers\/\?q=fastly/);
    await expect(page.locator('[data-directory-table] tbody tr:visible')).toHaveCount(1);
  });

  test('selecting providers builds a comparison link', async ({ page }) => {
    await page.goto('/providers/');
    // The guard is attached by the page module; without it the link is a plain link to /compare/.
    await page.waitForLoadState('networkidle');
    const link = page.locator('[data-compare-link]');
    await expect(link).toHaveAttribute('aria-disabled', 'true');
    // aria-disabled links are not actionable for Playwright, so force the click to test the guard.
    await link.click({ force: true });
    await expect(page).toHaveURL(/\/providers\/$/);
    await expect(page.locator('[data-result-count]')).toHaveText('Select at least 2 providers to compare.');
    await page.getByLabel('Select Fastly for comparison').check();
    await page.getByLabel('Select Akamai for comparison').check();
    await expect(link).toHaveAttribute('aria-disabled', 'false');
    await link.click();
    await expect(page).toHaveURL(/\/compare\/\?p=akamai(%2C|,)fastly|\/compare\/\?p=fastly(%2C|,)akamai/);
    await expect(page.locator('.cmp-table')).toBeVisible();
  });
});

test.describe('comparison', () => {
  test('add, remove, highlight differences, filter, and copy', async ({ page }) => {
    await page.goto('/compare/');
    await expect(page.locator('[data-cmp-status]')).toHaveText('No providers selected.');
    await page.getByLabel('Add a provider').selectOption('cloudflare');
    await page.getByRole('button', { name: 'Add to comparison' }).click();
    await expect(page.locator('[data-cmp-status]')).toHaveText('Add one more provider to start comparing.');
    await page.getByLabel('Add a provider').selectOption('bunny-cdn');
    await page.getByRole('button', { name: 'Add to comparison' }).click();
    await expect(page).toHaveURL(/p=cloudflare(%2C|,)bunny-cdn/);

    const table = page.locator('.cmp-table');
    await expect(table.locator('thead th')).toHaveText(['Attribute', 'Cloudflare CDN', 'Bunny CDN']);
    const freeRow = table.locator('tbody tr', { has: page.locator('th', { hasText: 'Free tier' }) });
    await expect(freeRow).toHaveClass(/differs/);
    await expect(freeRow.locator('td').nth(0)).toContainText('Yes');
    await expect(freeRow.locator('td').nth(1)).toContainText('No');
    const http3 = table.locator('tbody tr', { has: page.locator('th', { hasText: /^HTTP\/3/ }) });
    await expect(http3).not.toHaveClass(/differs/);

    await page.getByLabel('Show only differences').check();
    await expect(http3).toHaveCount(0);
    await expect(freeRow).toHaveCount(1);

    await page.getByRole('button', { name: 'Copy as Markdown' }).click();
    const md = await clipboard(page);
    expect(md.split('\n')[0]).toBe('| Attribute | Cloudflare CDN | Bunny CDN |');
    expect(md).toContain('| Free tier | Yes.');
    expect(md).not.toContain('| HTTP/3 |');
    await expect(page.locator('.toast')).toHaveText('Copied comparison as Markdown.');

    await page.getByRole('button', { name: 'Copy as text' }).click();
    expect(await clipboard(page)).toMatch(/^CDN comparison: Cloudflare CDN vs Bunny CDN/);
    await page.getByRole('button', { name: 'Copy link to this comparison' }).click();
    expect(await clipboard(page)).toMatch(/\/compare\/\?p=cloudflare(%2C|,)bunny-cdn$/);

    await page.getByRole('button', { name: 'Remove Bunny CDN from comparison' }).click();
    await expect(table).toHaveCount(0);
    await page.getByRole('button', { name: 'Remove Cloudflare CDN from comparison' }).click();
    await expect(page).toHaveURL(/\/compare\/$/);
  });

  test('caps the selection at five and ignores unknown slugs', async ({ page }) => {
    await page.goto('/compare/?p=cloudflare,fastly,akamai,bunny-cdn,keycdn,cdn77,evil<script>');
    await expect(page.locator('[data-chosen] li')).toHaveCount(5);
    await page.getByLabel('Add a provider').selectOption('gcore');
    await page.getByRole('button', { name: 'Add to comparison' }).click();
    await expect(page.locator('[data-cmp-status]')).toHaveText('You can compare up to 5 providers.');
  });

  test('unverified values are labelled, not shown as missing', async ({ page }) => {
    await page.goto('/compare/?p=unpkg,jsdelivr');
    const row = page.locator('.cmp-table tbody tr', { has: page.locator('th', { hasText: /^HTTP\/3/ }) });
    await expect(row.locator('td').nth(0)).toHaveText('Not verified');
    await expect(row.locator('td').nth(1)).toHaveText('Yes');
  });
});

test.describe('copy buttons', () => {
  test('every copy button on a provider page copies its own value', async ({ page }) => {
    await page.goto('/providers/jsdelivr/');
    const buttons = page.locator('button[data-copy]');
    const count = await buttons.count();
    expect(count).toBeGreaterThan(5);
    for (let i = 0; i < count; i += 1) {
      const button = buttons.nth(i);
      const expected = await button.getAttribute('data-copy');
      await button.click();
      expect(await clipboard(page)).toBe(expected);
    }
    await expect(page.locator('.toast')).toHaveCount(1);
  });

  test('copies library URLs and snippets exactly', async ({ page }) => {
    await page.goto('/library/');
    const item = page.locator('.lib-item', { hasText: 'jQuery' }).first();
    await item.getByRole('button', { name: 'Copy jQuery URL' }).click();
    expect(await clipboard(page)).toBe('https://cdn.itisuniqueofficial.com/cdn/jquery/3.7.1/jquery.min.js');
    await item.locator('summary').click();
    await item.getByRole('button', { name: 'Copy jQuery HTML' }).click();
    expect(await clipboard(page)).toBe('<script src="https://cdn.itisuniqueofficial.com/cdn/jquery/3.7.1/jquery.min.js"></script>');
    await expect(page.getByRole('status').filter({ hasText: 'Copied jQuery HTML.' })).toBeVisible();
  });

  test('reports failure when the clipboard is unavailable', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')) } });
      document.execCommand = () => false;
    });
    await page.goto('/providers/cloudflare/');
    await page.locator('button[data-copy]').first().click();
    await expect(page.locator('.toast-error')).toContainText('Could not copy');
    await expect(page.locator('button[data-copy]').first()).toHaveText('Failed');
    await context.close();
  });

  test('falls back to execCommand when the Clipboard API is missing', async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined });
      // @ts-ignore test hook
      window.__copied = '';
      document.execCommand = (cmd) => { if (cmd === 'copy') { /** @type {any} */ (window).__copied = /** @type {HTMLTextAreaElement} */ (document.activeElement).value; return true; } return false; };
    });
    await page.goto('/providers/cloudflare/');
    const button = page.locator('button[data-copy]').first();
    await button.click();
    expect(await page.evaluate(() => /** @type {any} */ (window).__copied)).toBe(await button.getAttribute('data-copy'));
    await expect(page.locator('.toast')).toContainText('Copied');
    await expect(button).toBeFocused();
    await context.close();
  });
});

test.describe('URL builder', () => {
  test('builds public URLs, validates input, and copies', async ({ page }) => {
    await page.goto('/url-builder/');
    await page.getByLabel('CDN', { exact: true }).selectOption('jsdelivr');
    await page.getByLabel('Package name').fill('jquery');
    await page.locator('#b-version-npm').fill('3.7.1');
    await page.getByLabel(/File path/).fill('dist/jquery.min.js');
    await expect(page.locator('[data-result-url]')).toHaveText('https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js');
    await expect(page.locator('[data-result-kind]')).toHaveText('Public URL');
    await page.locator('[data-result-copy]').click();
    expect(await clipboard(page)).toBe('https://cdn.jsdelivr.net/npm/jquery@3.7.1/dist/jquery.min.js');
    await expect(page.locator('[data-result-diag]')).toHaveAttribute('href', /\/diagnostics\/\?url=https%3A%2F%2Fcdn\.jsdelivr\.net/);

    await page.locator('#b-version-npm').fill('^3');
    await expect(page.locator('[data-result]')).toBeHidden();
    await expect(page.locator('#b-version-npm-err')).toBeVisible();
    await expect(page.locator('#b-version-npm')).toHaveAttribute('aria-invalid', 'true');

    await page.getByLabel('Source').selectOption('gh');
    await page.getByLabel('GitHub user or organization').fill('jquery');
    await page.getByLabel('Repository').fill('jquery');
    await page.getByLabel('Tag or commit').fill('3.7.1');
    await page.getByLabel(/File path/).fill('dist/jquery.js');
    await expect(page.locator('[data-result-url]')).toHaveText('https://cdn.jsdelivr.net/gh/jquery/jquery@3.7.1/dist/jquery.js');
  });

  test('examples produce the documented URLs', async ({ page }) => {
    await page.goto('/url-builder/');
    await page.getByRole('button', { name: 'jQuery on cdnjs' }).click();
    await expect(page.locator('[data-result-url]')).toHaveText('https://cdnjs.cloudflare.com/ajax/libs/jquery/3.7.1/jquery.min.js');
    await page.getByRole('button', { name: 'React on esm.sh' }).click();
    await expect(page.locator('[data-result-url]')).toHaveText('https://esm.sh/react@19.2.0');
  });

  test('custom hostnames are labelled account-specific and validated', async ({ page }) => {
    await page.goto('/url-builder/');
    await page.getByRole('radio', { name: 'URL on my own CDN hostname' }).check();
    await page.getByLabel('CDN you use (optional)').selectOption('bunny-cdn');
    await expect(page.locator('[data-host-hint]')).toContainText('b-cdn.net');
    await page.getByLabel('CDN base URL').fill('http://127.0.0.1');
    await page.getByLabel('Origin URL or asset path').fill('https://www.example.com/a.css?v=2');
    await expect(page.locator('#c-base-err')).toBeVisible();
    await page.getByLabel('CDN base URL').fill('https://my-zone.b-cdn.net');
    await expect(page.locator('[data-result-url]')).toHaveText('https://my-zone.b-cdn.net/a.css?v=2');
    await expect(page.locator('[data-result-kind]')).toHaveText('Account-specific URL');
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('[data-result]')).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Public library URL' })).toBeChecked();
  });

  test('self-hosted library files', async ({ page }) => {
    await page.goto('/url-builder/');
    await page.getByRole('radio', { name: "This site's library" }).check();
    await page.locator('#l-lib').selectOption({ label: 'jQuery 3.7.1' });
    await expect(page.locator('[data-result-url]')).toHaveText('https://cdn.itisuniqueofficial.com/cdn/jquery/3.7.1/jquery.min.js');
  });
});

test.describe('diagnostics', () => {
  test('service status, client validation, and blocked targets', async ({ page }) => {
    await page.goto('/diagnostics/');
    await expect(page.locator('[data-service-status]')).toHaveText('The diagnostics service is available.');
    await page.getByRole('button', { name: 'Run diagnostics' }).click();
    await expect(page.locator('[data-diag-error]')).toHaveText('Enter a URL to inspect.');
    await page.getByLabel('URL to inspect').fill('ftp://example.com');
    await page.getByRole('button', { name: 'Run diagnostics' }).click();
    await expect(page.locator('[data-diag-error]')).toHaveText('Only http:// and https:// URLs are supported.');
    await page.getByLabel('URL to inspect').fill('http://169.254.169.254/latest/meta-data/');
    await page.getByRole('button', { name: 'Run diagnostics' }).click();
    await expect(page.locator('[data-diag-error]')).toContainText('not allowed');
    await expect(page.locator('[data-diag-result]')).toBeHidden();
  });

  test('renders a report from the API and copies it', async ({ page }) => {
    await page.route('**/api/diagnose', (route) => route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, requestedUrl: 'http://example.com/', finalUrl: 'https://example.com/', status: 200, statusText: '', protocol: 'h2', http3Advertised: true, tls: { protocol: 'TLSv1.3', cipher: 'TLS_AES_128_GCM_SHA256', issuer: 'Test CA', validTo: '2030-01-01T00:00:00.000Z', daysRemaining: 1000 }, address: '93.184.216.34', timing: { dnsMs: 1, connectMs: 2, tlsMs: 3, ttfbMs: 4, totalMs: 10 }, contentType: 'text/html', contentLength: null, chain: [{ url: 'http://example.com/', status: 301, location: 'https://example.com/' }, { url: 'https://example.com/', status: 200, location: null }], headers: { 'cache-control': 'max-age=60', 'cf-cache-status': 'HIT' }, cache: { status: 'HIT', statusHeader: 'cf-cache-status', cacheControl: 'max-age=60', age: null, hints: ['Cloudflare'] }, checkedAt: '2026-01-01T00:00:00.000Z' }),
    }));
    await page.goto('/diagnostics/?url=http%3A%2F%2Fexample.com%2F');
    await expect(page.getByLabel('URL to inspect')).toHaveValue('http://example.com/');
    await page.getByRole('button', { name: 'Run diagnostics' }).click();
    await expect(page.locator('[data-diag-result]')).toBeVisible();
    await expect(page.locator('[data-summary]')).toContainText('HTTP/2');
    await expect(page.locator('[data-summary]')).toContainText('Advertised in Alt-Svc (not tested)');
    await expect(page.locator('[data-cache]')).toContainText('HIT (from cf-cache-status)');
    await expect(page.locator('[data-cache]')).toContainText('hints from headers, not proof');
    await expect(page.locator('[data-chain] li')).toHaveCount(2);
    await page.getByRole('button', { name: 'Copy report as JSON' }).click();
    expect(JSON.parse(await clipboard(page)).finalUrl).toBe('https://example.com/');
  });

  test('shows rate-limit and outage errors', async ({ page }) => {
    await page.route('**/api/diagnose', (route) => route.fulfill({ status: 429, contentType: 'application/json', headers: { 'retry-after': '42' }, body: JSON.stringify({ ok: false, error: { code: 'rate_limited', message: 'Too many diagnostics requests.' } }) }));
    await page.goto('/diagnostics/');
    await page.getByLabel('URL to inspect').fill('https://example.com/');
    await page.getByRole('button', { name: 'Run diagnostics' }).click();
    await expect(page.locator('[data-diag-error]')).toHaveText('Too many diagnostics requests. Try again in 42 seconds.');
    await page.unroute('**/api/diagnose');
    await page.route('**/api/**', (route) => route.abort());
    await page.reload();
    await expect(page.locator('[data-service-status]')).toContainText('not reachable');
  });
});

test.describe('pages and SEO behaviour', () => {
  test('unknown URLs return a real 404 page', async ({ page }) => {
    const response = await page.goto('/definitely-not-here/');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  });

  test('old URLs redirect permanently', async ({ request }) => {
    const r = await request.get('/pages/about/', { maxRedirects: 0 });
    expect(r.status()).toBe(301);
    expect(r.headers().location).toBe('/about/');
  });

  test('provider pages render content without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/providers/fastly/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Fastly');
    await expect(page.locator('table.spec')).toContainText('HTTP/3');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' })).toContainText('Providers');
    await page.goto('/providers/');
    await expect(page.locator('[data-directory-table] tbody tr')).toHaveCount(30);
    await context.close();
  });

  test('discontinued provider is clearly marked', async ({ page }) => {
    await page.goto('/providers/stackpath/');
    await expect(page.locator('.notice-bad')).toContainText('Not an available service');
    await expect(page.locator('#integration')).toHaveCount(0);
  });

  test('theme toggle persists and updates its state', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const toggle = page.locator('[data-theme-toggle]');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  // Reproduces a real report: a browser held lib/diagnostics.js from before describeTls existed.
  const STALE_LIB = 'export function validateInput() { return { ok: false }; }\nexport function formatMs() { return ""; }\nexport function reportToText() { return ""; }\n';

  test('a stale cached module is refreshed and the page recovers after one reload', async ({ page }) => {
    let refreshed = false;
    let loads = 0;
    await page.route('**/assets/js/lib/diagnostics.js', async (route) => {
      // The recovery re-downloads the file with fetch(..., { cache: 'reload' }), which refreshes
      // the browser cache. After that, the module load gets the current file.
      if (route.request().resourceType() === 'fetch') refreshed = true;
      if (!refreshed) return route.fulfill({ status: 200, contentType: 'text/javascript', body: STALE_LIB });
      return route.continue();
    });
    page.on('load', () => { loads += 1; });
    await page.goto('/diagnostics/');
    await expect(page.locator('[data-service-status]')).not.toHaveText(/^Checking/);
    expect(refreshed, 'the module was re-downloaded past the cache').toBe(true);
    expect(loads, 'exactly one automatic reload').toBe(2);
    await expect(page.locator('[data-load-error]')).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem('asset-refresh-attempted'))).toBeNull();
  });

  test('a module that stays broken shows one error instead of reloading forever', async ({ page }) => {
    let loads = 0;
    await page.route('**/assets/js/lib/diagnostics.js', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: STALE_LIB }));
    page.on('load', () => { loads += 1; });
    await page.goto('/diagnostics/');
    const alert = page.getByRole('alert').filter({ hasText: 'could not finish loading' });
    await expect(alert).toHaveCount(1);
    await page.waitForTimeout(500);
    expect(loads).toBe(2);
    await expect(alert).toHaveCount(1);
  });

  test('assets revalidate so a deploy never mixes old and new modules', async ({ request }) => {
    for (const path of ['/assets/js/main.js', '/assets/js/pages/diagnostics.js', '/assets/js/lib/diagnostics.js', '/assets/css/main.css']) {
      const res = await request.get(path);
      expect(res.headers()['cache-control'], path).toBe('public, no-cache');
      const etag = res.headers().etag;
      expect(etag, `${path} has an ETag`).toBeTruthy();
      const again = await request.get(path, { headers: { 'if-none-match': etag } });
      expect(again.status(), `${path} revalidates with 304`).toBe(304);
    }
    const lib = await request.get('/cdn/jquery/3.7.1/jquery.min.js');
    expect(lib.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
    // HTML must not send no-transform: on Cloudflare it disables edge compression (55 KB instead of 8 KB for /providers/).
    for (const path of ['/', '/diagnostics/', '/providers/cloudflare/']) {
      expect((await request.get(path)).headers()['cache-control'] || '', path).not.toContain('no-transform');
    }
  });

  test('security headers are sent for pages, assets, public data, and the API', async ({ request }) => {
    const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; worker-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; require-trusted-types-for 'script'; trusted-types 'none'";
    for (const path of ['/', '/providers/cloudflare/', '/diagnostics/', '/assets/js/main.js', '/assets/css/main.css', '/no-such-page/']) {
      const h = (await request.get(path)).headers();
      expect(h['content-security-policy'], path).toBe(CSP);
      expect(h['x-content-type-options'], path).toBe('nosniff');
      expect(h['x-frame-options'], path).toBe('DENY');
      expect(h['referrer-policy'], path).toBe('same-origin');
      expect(h['cross-origin-opener-policy'], path).toBe('same-origin');
      expect(h['cross-origin-embedder-policy'], path).toBe('require-corp');
      expect(h['cross-origin-resource-policy'], path).toBe('same-origin');
      expect(h['strict-transport-security'], path).toMatch(/^max-age=\d{8,}/);
      expect(h['permissions-policy'], path).toContain('camera=()');
      expect(h['permissions-policy'], path).toContain('clipboard-write=(self)');
      expect(h['access-control-allow-origin'], path).toBeUndefined();
      expect(h['x-xss-protection'], path).toBeUndefined();
      expect(h['x-powered-by'], path).toBeUndefined();
    }
    for (const path of ['/cdn/jquery/3.7.1/jquery.min.js', '/data/providers.json', '/docs/openapi.json', '/llms.txt']) {
      const h = (await request.get(path)).headers();
      expect(h['access-control-allow-origin'], path).toBe('*');
      expect(h['cross-origin-resource-policy'], path).toBe('cross-origin');
      expect(h['x-content-type-options'], path).toBe('nosniff');
    }
    for (const res of [await request.get('/api/health'), await request.post('/api/diagnose', { headers: { origin: 'https://evil.example' }, data: {} })]) {
      const h = res.headers();
      expect(h['content-security-policy']).toBe("default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
      expect(h['cache-control']).toBe('no-store');
      expect(h['x-content-type-options']).toBe('nosniff');
      expect(h['x-frame-options']).toBe('DENY');
      expect(h['cross-origin-resource-policy']).toBe('same-origin');
      expect(h['content-type']).toContain('application/json');
    }
  });

  test('the browser enforces the CSP: inline script, HTML injection, foreign scripts, plugins, and framing are blocked', async ({ browser }) => {
    const page = await browser.newPage();
    /** @type {string[]} */
    const messages = [];
    page.on('console', (m) => messages.push(m.text()));
    await page.goto('/providers/');
    const result = await page.evaluate(async () => {
      /** @type {string[]} */
      const violations = [];
      document.addEventListener('securitypolicyviolation', (e) => violations.push(e.violatedDirective));
      const w = /** @type {any} */ (window);
      let htmlInjection = 'allowed';
      try { document.body.insertAdjacentHTML('beforeend', '<b>x</b>'); } catch { htmlInjection = 'blocked'; }
      let inline = 'allowed';
      try { const s = document.createElement('script'); s.textContent = 'window.__inline = 1'; document.body.append(s); } catch { inline = 'blocked'; }
      const foreign = document.createElement('img');
      foreign.src = 'https://example.com/x.png';
      document.body.append(foreign);
      const frame = document.createElement('iframe');
      frame.src = '/about/';
      document.body.append(frame);
      let plugin = 'allowed';
      try { const obj = document.createElement('object'); obj.data = '/assets/img/logo.svg'; document.body.append(obj); } catch { plugin = 'blocked'; }
      await new Promise((r) => setTimeout(r, 500));
      return { htmlInjection, inline, plugin, ran: w.__inline === 1, violations };
    });
    expect(result.htmlInjection, 'Trusted Types blocks HTML string sinks').toBe('blocked');
    expect(result.inline === 'blocked' || !result.ran, 'inline script does not run').toBe(true);
    expect(result.plugin === 'blocked' || result.violations.includes('object-src'), 'plugins are blocked').toBe(true);
    expect(result.violations).toEqual(expect.arrayContaining(['img-src', 'frame-src']));
    await page.close();
  });

  test('no console errors on core pages', async ({ page }) => {
    /** @type {string[]} */
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`${page.url()}: ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    for (const path of ['/', '/providers/', '/compare/?p=cloudflare,fastly', '/url-builder/', '/diagnostics/', '/library/', '/providers/cloudflare/']) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    expect(errors).toEqual([]);
  });
});
