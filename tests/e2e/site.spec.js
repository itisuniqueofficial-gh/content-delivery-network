import { expect, test } from '@playwright/test';
import { ALL_PAGES } from './pages.js';

test.describe('routes', () => {
  test('every page in the sitemap and the machine-readable files return 200', async ({ request }) => {
    for (const path of ALL_PAGES) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type'], path).toContain('text/html');
    }
    for (const [path, type] of [['/llms.txt', 'text/plain'], ['/docs/openapi.json', 'application/json'], ['/data/providers.json', 'application/json'], ['/sitemap.xml', 'xml'], ['/robots.txt', 'text/plain']]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      expect(res.headers()['content-type'], path).toContain(type);
    }
    const missing = await request.get('/no-such-page/');
    expect(missing.status()).toBe(404);
  });
});

test.describe('page structure', () => {
  test('every page has one banner, primary nav, main, footer, h1, and a working skip link target', async ({ page }) => {
    for (const path of ALL_PAGES) {
      await page.goto(path);
      const s = await page.evaluate(() => ({
        banner: document.querySelectorAll('body > header, header.site-header').length,
        main: document.querySelectorAll('main').length,
        mainId: document.querySelector('main')?.id,
        footer: document.querySelectorAll('footer.site-footer').length,
        primaryNav: document.querySelectorAll('nav[aria-label="Primary"]').length,
        h1: document.querySelectorAll('h1').length,
        skip: document.querySelector('.skip-link')?.getAttribute('href'),
        lang: document.documentElement.lang,
        navLabels: [...document.querySelectorAll('nav')].map((n) => n.getAttribute('aria-label')),
      }));
      expect(s, path).toMatchObject({ banner: 1, main: 1, mainId: 'main', footer: 1, primaryNav: 1, h1: 1, skip: '#main', lang: 'en' });
      // Several nav landmarks on one page need distinct names.
      expect(new Set(s.navLabels).size, `${path} nav labels ${s.navLabels.join(', ')}`).toBe(s.navLabels.length);
      expect(s.navLabels.every(Boolean), `${path} every nav has a label`).toBe(true);
    }
  });
});

test.describe('navigation', () => {
  test('primary navigation links open their section and mark it current', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    const links = await page.locator('#primary-nav a').evaluateAll((els) => els.map((a) => ({ name: a.textContent?.trim() || '', href: a.getAttribute('href') || '' })));
    expect(links.length).toBeGreaterThan(5);
    for (const link of links) {
      await page.goto('/');
      await page.locator('#primary-nav').getByRole('link', { name: link.name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${link.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
      await expect(page.locator('#primary-nav a[aria-current="page"]')).toHaveText(link.name);
    }
  });

  test('provider and library pages mark their parent section as current', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/providers/cloudflare/');
    await expect(page.locator('#primary-nav a[aria-current="page"]')).toHaveText('Providers');
    await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Providers' })).toHaveAttribute('href', '/providers/');
  });

  test('footer links and the brand link lead to real pages', async ({ page, request }) => {
    await page.goto('/about/');
    const hrefs = await page.locator('.site-footer a').evaluateAll((els) => els.map((a) => a.getAttribute('href') || ''));
    expect(hrefs).toContain('/sitemap/');
    for (const href of hrefs) expect((await request.get(href)).status(), href).toBe(200);
    await page.locator('.brand').click();
    await expect(page).toHaveURL(/\/$/);
  });

  test('documentation pages link previous and next in reading order', async ({ page }) => {
    await page.goto('/docs/');
    const order = await page.locator('.doc-list h2 a').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
    expect(order.length).toBeGreaterThan(2);
    await page.goto(order[0] || '/');
    const pager = page.getByRole('navigation', { name: 'Documentation pages' });
    await expect(pager.locator('[rel="prev"]')).toHaveCount(0);
    await expect(pager.locator('[rel="next"]')).toHaveAttribute('href', order[1] || '');
    await pager.locator('[rel="next"]').click();
    await expect(page).toHaveURL(new RegExp(`${order[1]}$`));
    await expect(pager.locator('[rel="prev"]')).toHaveAttribute('href', order[0] || '');
    await page.goto(order[order.length - 1] || '/');
    await expect(pager.locator('[rel="next"]')).toHaveCount(0);
    await expect(pager.getByRole('link', { name: 'All documentation' })).toHaveAttribute('href', '/docs/');
  });

  test('the site map links every provider and every documentation page', async ({ page, request }) => {
    await page.goto('/sitemap/');
    const hrefs = new Set(await page.locator('main a').evaluateAll((els) => els.map((a) => a.getAttribute('href'))));
    const providers = /** @type {{ slug: string }[]} */ (await (await request.get('/data/providers.json')).json());
    for (const p of providers) expect(hrefs.has(`/providers/${p.slug}/`), p.slug).toBe(true);
    for (const doc of await (await page.request.get('/docs/')).text().then((html) => [...html.matchAll(/<h2><a href="([^"]+)"/g)].map((m) => m[1]))) {
      expect(hrefs.has(doc), doc).toBe(true);
    }
  });
});

test.describe('AI-facing resources', () => {
  test('llms.txt lists the tools, docs, and every provider with working links', async ({ request }) => {
    const text = await (await request.get('/llms.txt')).text();
    expect(text).toMatch(/^# CDN Directory\n\n> /);
    const providers = /** @type {{ slug: string }[]} */ (await (await request.get('/data/providers.json')).json());
    for (const p of providers) expect(text, p.slug).toContain(`/providers/${p.slug}/)`);
    for (const m of text.matchAll(/\]\((https?:\/\/[^)]+)\)/g)) {
      const path = new URL(m[1]).pathname;
      expect((await request.get(path)).status(), path).toBe(200);
    }
  });

  test('the OpenAPI document describes the endpoints the server implements', async ({ request }) => {
    const spec = await (await request.get('/docs/openapi.json')).json();
    expect(Object.keys(spec.paths).sort()).toEqual(['/api/diagnose', '/api/health']);
    const health = await (await request.get('/api/health')).json();
    expect(health.status).toBe(spec.paths['/api/health'].get.responses['200'].content['application/json'].schema.properties.status.const);
  });
});
