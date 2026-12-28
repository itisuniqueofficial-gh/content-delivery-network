import { expect, test } from '@playwright/test';
import { CORE_PAGES, VIEWPORTS } from './pages.js';

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const path of CORE_PAGES) {
      test(`no overflow or overlap on ${path}`, async ({ page }) => {
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const report = await page.evaluate(() => {
          const doc = document.documentElement;
          const overflowX = doc.scrollWidth - doc.clientWidth;
          /** @type {string[]} */
          const clipped = [];
          for (const el of document.querySelectorAll('body *')) {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            if (rect.width === 0 || style.visibility === 'hidden' || !el.checkVisibility() || el.closest('.sr-only, pre')) continue;
            if (rect.right > doc.clientWidth + 1 || rect.left < -1) clipped.push(`${el.tagName.toLowerCase()}.${el.className}`.slice(0, 80));
          }
          // Interactive controls must not overlap each other.
          const controls = [...document.querySelectorAll('a, button, input, select, summary')]
            .filter((el) => !el.closest('.sr-only') && el.checkVisibility({ visibilityProperty: true }) && el.getBoundingClientRect().width > 0)
            .map((el) => ({ el, r: el.getBoundingClientRect() }));
          /** @type {string[]} */
          const overlaps = [];
          for (let i = 0; i < controls.length; i += 1) {
            for (let j = i + 1; j < controls.length; j += 1) {
              const a = controls[i]; const b = controls[j];
              if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
              const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
              const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
              if (x > 2 && y > 2) overlaps.push(`${a.el.textContent?.trim().slice(0, 30)} / ${b.el.textContent?.trim().slice(0, 30)}`);
            }
          }
          return { overflowX, clipped: clipped.slice(0, 5), overlaps: overlaps.slice(0, 5) };
        });
        expect(report.overflowX, 'horizontal page overflow in px').toBeLessThanOrEqual(0);
        expect(report.clipped, 'elements extending past the viewport').toEqual([]);
        expect(report.overlaps, 'overlapping interactive controls').toEqual([]);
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
