import { expect, test as base } from '@playwright/test';

/** Console text that means the browser blocked something because of a security header. */
const POLICY_MESSAGE = /Content Security Policy|Content-Security-Policy|Trusted ?Type|Permissions-Policy|Cross-Origin-(Embedder|Resource|Opener)-Policy|blocked by CORS/i;

/**
 * Every browser test fails if the page logs a CSP, Trusted Types, Permissions-Policy, or
 * cross-origin policy problem, so each workflow also verifies the security headers.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    /** @type {string[]} */
    const violations = [];
    page.on('console', (message) => { if (POLICY_MESSAGE.test(message.text())) violations.push(message.text().slice(0, 300)); });
    page.on('pageerror', (error) => { if (POLICY_MESSAGE.test(error.message)) violations.push(error.message.slice(0, 300)); });
    await use(page);
    expect(violations, 'security policy violations reported by the browser').toEqual([]);
  },
});

export { expect };
