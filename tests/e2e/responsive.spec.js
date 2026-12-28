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
