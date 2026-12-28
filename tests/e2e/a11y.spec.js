import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { CORE_PAGES, PROVIDER_PAGES } from './pages.js';

const PAGES = [...new Set([...CORE_PAGES, ...PROVIDER_PAGES])];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const theme of ['light', 'dark']) {
  test.describe(`axe ${theme} theme`, () => {
    for (const path of PAGES) {
      test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
        await page.addInitScript((t) => localStorage.setItem('theme', t), theme);
        await page.goto(path);
        await page.waitForLoadState('networkidle');
        const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        const summary = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`);
        expect(summary).toEqual([]);
      });
    }
  });
}

test('interactive states are accessible: open menu, comparison table, builder result', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/compare/?p=cloudflare,fastly');
  await page.locator('[data-menu-toggle]').click();
  await expect(page.locator('.cmp-table')).toBeVisible();
  let results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await page.goto('/url-builder/');
  await page.getByRole('button', { name: 'jQuery on jsDelivr' }).click();
  await page.locator('#b-package').fill('Bad Name');
  await page.locator('#b-package').blur();
  results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test('keyboard: skip link, visible focus, and no traps', async ({ page }) => {
  await page.goto('/providers/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  const seen = new Set();
  for (let i = 0; i < 60; i += 1) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const style = getComputedStyle(el);
      return { key: `${el.tagName}#${el.id}.${el.textContent?.trim().slice(0, 20)}${el.getAttribute('value') || ''}`, outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 2 };
    });
    if (!info) continue;
    expect(info.outline, `focus indicator on ${info.key}`).toBe(true);
    seen.add(info.key);
  }
  expect(seen.size).toBeGreaterThan(30);
});

test('reduced motion disables button transforms', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Search' });
  await button.hover();
  expect(await button.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
});
