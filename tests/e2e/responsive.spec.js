import { expect, test } from '@playwright/test';
import { auditLayout } from './layout-audit.js';
import { ALL_PAGES, CORE_PAGES, VIEWPORTS } from './pages.js';

/** @param {ReturnType<typeof auditLayout>} report */
function expectClean(report) {
  expect(report.overflowX, 'horizontal page overflow in px').toBeLessThanOrEqual(0);
  expect(report.outside, 'elements extending past the viewport').toEqual([]);
  expect(report.clippedText, 'text clipped by a non-scrolling container').toEqual([]);
  expect(report.overlaps, 'overlapping interactive controls').toEqual([]);
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const path of CORE_PAGES) {
      test(`no overflow, clipping, or overlap on ${path}`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expectClean(await page.evaluate(auditLayout));
      });
    }

    test('navigation is reachable', async ({ page }) => {
      await page.goto('/');
      const toggle = page.locator('[data-menu-toggle]');
      const nav = page.locator('#primary-nav');
      if (viewport.width < 992) {
        await expect(nav).toBeHidden();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(nav.getByRole('link', { name: 'Compare' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(nav).toBeHidden();
        await expect(toggle).toBeFocused();
      } else {
        await expect(toggle).toBeHidden();
        await expect(nav.getByRole('link', { name: 'Compare' })).toBeVisible();
      }
    });

    test('touch targets in the header are at least 24px', async ({ page }) => {
      await page.goto('/');
      const sizes = await page.locator('header a:visible, header button:visible').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return Math.min(r.width, r.height); }));
      for (const size of sizes) expect(size).toBeGreaterThanOrEqual(24);
    });
  });
}

// Every page in the sitemap, at the narrowest supported width and a common laptop width.
for (const viewport of VIEWPORTS.filter((v) => v.width === 320 || v.width === 1280)) {
  test.describe(`all pages at ${viewport.width}px`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });
    for (const path of ALL_PAGES.filter((p) => !CORE_PAGES.includes(p))) {
      test(`no overflow, clipping, or overlap on ${path}`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        expectClean(await page.evaluate(auditLayout));
      });
    }
  });
}

// WCAG 1.4.4: text resized to 200% must not cause loss of content or page-level overflow.
test.describe('text at 200%', () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  for (const path of CORE_PAGES) {
    test(`no overflow or clipping on ${path}`, async ({ page }) => {
      await page.goto(path);
      // CSSOM changes are allowed by the CSP; an injected <style> tag is not.
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      await page.waitForLoadState('networkidle');
      const report = await page.evaluate(auditLayout);
      expect(report.overflowX, 'horizontal page overflow in px').toBeLessThanOrEqual(0);
      expect(report.outside, 'elements extending past the viewport').toEqual([]);
      expect(report.clippedText, 'text clipped by a non-scrolling container').toEqual([]);
    });
  }
});

// A rendered diagnostics report with real-world unbreakable values: the Cloudflare report-to
// header, a long CSP, and long URLs in the redirect chain. These once widened the whole page.
const LONG = 'https://b.nel.cloudflare.com/report/v4?s=v2%3AAptqPdjSN1QZ6PsuQxxFkU2XXfIJIYl2btmzwZ8heztjyLRDX8uUaXwsYPWgEtqASL2eQcXmnvIB1E6xSlWVN7YqbgqypDzdYTkeLqa9c1ZugCmRFu69asZzN2FcyhahuPVIQ32wpwOo%2BcNi%2FG';
const LONG_REPORT = {
  ok: true, runtime: 'edge', requestedUrl: `https://example.com/${'a'.repeat(180)}`, finalUrl: `https://example.com/${'b'.repeat(180)}`, status: 200, statusText: 'OK',
  protocol: null, http3Advertised: true, tls: null, address: null,
  timing: { dnsMs: null, connectMs: null, tlsMs: null, ttfbMs: 12, totalMs: 12 }, contentType: 'application/javascript', contentLength: 44758,
  chain: [{ url: `https://example.com/${'a'.repeat(180)}`, status: 301, protocol: null, location: `https://example.com/${'b'.repeat(180)}` }, { url: `https://example.com/${'b'.repeat(180)}`, status: 200, protocol: null, location: null }],
  headers: {
    'report-to': JSON.stringify({ group: 'cf-nel', max_age: 604800, endpoints: [{ url: LONG }] }),
    'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'cross-origin-opener-policy': 'same-origin', etag: `"${'f'.repeat(120)}"`, 'cache-control': 'public, max-age=31536000, immutable',
  },
  cache: { status: 'HIT', statusHeader: 'cf-cache-status', cacheControl: 'public, max-age=31536000, immutable', age: 3, expires: null, etag: `"${'f'.repeat(120)}"`, lastModified: null, vary: 'Accept-Encoding', hints: ['Cloudflare'] },
  checkedAt: '2026-12-28T13:31:16.000Z', elapsedMs: 12,
};

test.describe('diagnostics report with long values', () => {
  for (const viewport of VIEWPORTS) {
    test(`fits the page at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.route('**/api/diagnose', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LONG_REPORT) }));
      await page.goto('/diagnostics/');
      await page.getByLabel('URL to inspect').fill('https://example.com/');
      await page.getByRole('button', { name: 'Run diagnostics' }).click();
      await expect(page.locator('[data-headers]')).toContainText('report-to');
      expectClean(await page.evaluate(auditLayout));
      // Narrow screens stack name above value at full width. Wider screens give the name a bounded
      // column (11rem, 16rem from 62rem) so neither header names nor values are squeezed.
      const widths = await page.locator('[data-headers] tr').first().evaluate((tr) => {
        const [th, td] = /** @type {HTMLElement[]} */ ([...tr.children]);
        return { row: tr.getBoundingClientRect().width, name: th.getBoundingClientRect().width, value: td.getBoundingClientRect().width };
      });
      if (viewport.width < 640) {
        expect(Math.abs(widths.name - widths.row), 'stacked name cell spans the row').toBeLessThanOrEqual(2);
      } else {
        const rem = 16;
        expect(widths.name).toBeGreaterThanOrEqual((viewport.width >= 992 ? 16 : 11) * rem - 1);
        expect(widths.name).toBeLessThanOrEqual((viewport.width >= 992 ? 16 : 11) * rem + 1);
        expect(widths.value).toBeGreaterThan(widths.name);
      }
    });
  }
});
