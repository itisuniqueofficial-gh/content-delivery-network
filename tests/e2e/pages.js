/** Every page that must render without errors. Provider pages are added from the dataset. */
import fs from 'node:fs';

const providers = JSON.parse(fs.readFileSync(new URL('../../_site/data/providers.json', import.meta.url), 'utf8'));

export const CORE_PAGES = ['/', '/providers/', '/compare/?p=cloudflare,fastly,jsdelivr', '/url-builder/', '/diagnostics/', '/library/', '/library/charts/', '/docs/', '/docs/diagnostics-api/', '/faq/', '/about/', '/contact/', '/privacy/', '/status/', '/providers/cloudflare/', '/providers/stackpath/', '/404.html', '/docs/provider-data/', '/search/'];
export const PROVIDER_PAGES = providers.map((/** @type {{ slug: string }} */ p) => `/providers/${p.slug}/`);
export const VIEWPORTS = [
  { name: 'small-phone', width: 320, height: 640 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'large-phone', width: 430, height: 932 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'small-laptop', width: 1280, height: 800 },
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'ultrawide', width: 3440, height: 1440 },
];
