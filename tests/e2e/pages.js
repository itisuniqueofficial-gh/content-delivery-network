/** Every page that must render without errors. Provider pages are added from the dataset. */
import fs from 'node:fs';

const providers = JSON.parse(fs.readFileSync(new URL('../../_site/data/providers.json', import.meta.url), 'utf8'));

export const CORE_PAGES = ['/', '/providers/', '/compare/?p=cloudflare,fastly,jsdelivr', '/url-builder/', '/diagnostics/', '/library/', '/library/charts/', '/docs/', '/docs/diagnostics-api/', '/faq/', '/about/', '/contact/', '/privacy/', '/status/', '/providers/cloudflare/', '/providers/stackpath/', '/404.html', '/docs/provider-data/', '/search/', '/sitemap/', '/docs/cdn-mapping/'];
export const PROVIDER_PAGES = providers.map((/** @type {{ slug: string }} */ p) => `/providers/${p.slug}/`);

/** Every URL in the built sitemap, as a site path. Keeps the full-site checks in step with the build. */
const sitemap = fs.readFileSync(new URL('../../_site/sitemap.xml', import.meta.url), 'utf8');
export const SITEMAP_PAGES = [...sitemap.matchAll(/<loc>https?:\/\/[^/]+([^<]*)<\/loc>/g)].map((m) => m[1] || '/');
/** Indexable pages plus pages that are deliberately noindex but still reachable. */
export const ALL_PAGES = [...new Set([...SITEMAP_PAGES, ...CORE_PAGES])];

/** Supported viewports, 320 px to ultrawide. */
export const VIEWPORTS = [
  { name: 'small-phone', width: 320, height: 640 },
  { name: 'phone-360', width: 360, height: 780 },
  { name: 'phone-375', width: 375, height: 812 },
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'large-phone', width: 430, height: 932 },
  { name: 'small-tablet', width: 576, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1024, height: 768 },
  { name: 'small-desktop', width: 1280, height: 800 },
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'full-hd', width: 1920, height: 1080 },
  { name: 'ultrawide', width: 3440, height: 1440 },
];
