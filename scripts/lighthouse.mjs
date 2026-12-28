#!/usr/bin/env node
// Runs Lighthouse (mobile emulation, default throttling) against the built site served by the
// bundled Node server, and fails when a score or Core Web Vitals lab metric misses its budget.
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';
import * as chromeLauncher from 'chrome-launcher';
import lighthouse from 'lighthouse';

const PORT = 4180;
const PAGES = ['/', '/providers/', '/providers/cloudflare/', '/compare/?p=cloudflare,fastly,jsdelivr', '/url-builder/', '/diagnostics/', '/library/'];
const BUDGET = { performance: 0.9, accessibility: 1, 'best-practices': 0.95, seo: 1, lcpMs: 2500, cls: 0.1, tbtMs: 200 };

const server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', STATIC_DIR: '_site', LOG_LEVEL: 'silent' }, stdio: 'inherit' });
const stop = () => server.kill();
process.on('exit', stop);

for (let i = 0; i < 50; i += 1) {
  try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch { /* not ready */ }
  await new Promise((r) => setTimeout(r, 100));
}

const chrome = await chromeLauncher.launch({ chromePath: chromium.executablePath(), chromeFlags: ['--headless=new', '--no-sandbox'] });
const failures = [];
const rows = [];
try {
  // Discarded warm-up run: the first audit in a fresh Chrome pays one-time startup and compile
  // costs that land in TBT of whichever page comes first. Budgets are unchanged.
  await lighthouse(`http://127.0.0.1:${PORT}/`, { port: chrome.port, output: 'json', logLevel: 'error' });
  for (const path of PAGES) {
    const result = await lighthouse(`http://127.0.0.1:${PORT}${path}`, { port: chrome.port, output: 'json', logLevel: 'error' });
    if (!result) throw new Error(`No Lighthouse result for ${path}`);
    const { categories, audits } = result.lhr;
    const score = (/** @type {string} */ id) => categories[id]?.score ?? 0;
    const lcp = audits['largest-contentful-paint'].numericValue ?? Infinity;
    const cls = audits['cumulative-layout-shift'].numericValue ?? Infinity;
    const tbt = audits['total-blocking-time'].numericValue ?? Infinity;
    rows.push({ path, perf: score('performance'), a11y: score('accessibility'), bp: score('best-practices'), seo: score('seo'), lcp: Math.round(lcp), cls: Number(cls.toFixed(3)), tbt: Math.round(tbt) });
    for (const id of ['performance', 'accessibility', 'best-practices']) {
      if (score(id) < /** @type {number} */ (BUDGET[/** @type {'performance'} */ (id)])) failures.push(`${path}: ${id} ${score(id)} < ${BUDGET[/** @type {'performance'} */ (id)]}`);
    }
    // robots meta and canonical checks fail on 127.0.0.1 only because the canonical host differs; ignore is-crawlable for noindex pages.
    const seoFails = Object.values(categories.seo.auditRefs).map((ref) => audits[ref.id]).filter((a) => a.score === 0 && a.id !== 'canonical');
    for (const a of seoFails) failures.push(`${path}: SEO audit ${a.id} failed ${JSON.stringify(/** @type {any} */ (a.details)?.items?.slice(0, 3) ?? [])}`);
    if (lcp > BUDGET.lcpMs) failures.push(`${path}: LCP ${Math.round(lcp)} ms > ${BUDGET.lcpMs}`);
    if (cls > BUDGET.cls) failures.push(`${path}: CLS ${cls} > ${BUDGET.cls}`);
    if (tbt > BUDGET.tbtMs) failures.push(`${path}: TBT ${Math.round(tbt)} ms > ${BUDGET.tbtMs} (lab proxy for INP)`);
  }
} finally {
  await chrome.kill();
  stop();
}
console.table(rows);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log('Lighthouse budget met.');
