import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildComparison, filterDifferences, MAX_PROVIDERS, parseSelection, toMarkdown, toText, tri } from '../../assets/js/lib/compare.js';

const providers = [
  { slug: 'a', name: 'Alpha', category: 'full-stack-cdn', status: 'operational', http2: true, http3: true, ipv6: null, tls: true, purge: true, api: true, free_tier: true, free_tier_note: 'Limits apply.', pricing_model: 'Usage', protocols: ['HTTP/2'], security: [], coverage: 'Global', cache: 'Rules' },
  { slug: 'b', name: 'Be|ta', category: 'static-asset-cdn', status: 'operational', http2: true, http3: false, ipv6: null, tls: true, purge: true, api: false, free_tier: false, pricing_model: 'Usage', protocols: [], security: ['WAF'], coverage: 'Global', cache: 'Rules' },
  ...['c', 'd', 'e', 'f'].map((s) => ({ slug: s, name: s, category: 'edge-platform', status: 'operational' })),
];
const categories = { 'full-stack-cdn': 'Full-stack CDN', 'static-asset-cdn': 'Static asset CDN', 'edge-platform': 'Edge' };

test('tri maps null to Not verified, never to No', () => {
  assert.equal(tri(true), 'Yes');
  assert.equal(tri(false), 'No');
  assert.equal(tri(null), 'Not verified');
  assert.equal(tri(undefined), 'Not verified');
});

test('parseSelection keeps known unique slugs and caps the count', () => {
  assert.deepEqual(parseSelection('a,b,a,nope,,', providers), ['a', 'b']);
  assert.equal(parseSelection('a,b,c,d,e,f', providers).length, MAX_PROVIDERS);
  assert.deepEqual(parseSelection(null, providers), []);
});

test('rows differ only when values differ', () => {
  const cmp = buildComparison(providers, ['a', 'b'], categories);
  const rows = Object.fromEntries(cmp.groups.flatMap((g) => g.rows).map((r) => [r.id, r]));
  assert.equal(rows.http2.differs, false);
  assert.equal(rows.http3.differs, true);
  assert.equal(rows.ipv6.differs, false, 'both unverified');
  assert.equal(rows.free.values[0], 'Yes. Limits apply.');
  assert.equal(rows.category.values[1], 'Static asset CDN');
});

test('filterDifferences drops identical rows and empty groups', () => {
  const cmp = filterDifferences(buildComparison(providers, ['a', 'b'], categories));
  const ids = cmp.groups.flatMap((g) => g.rows.map((r) => r.id));
  assert.ok(ids.includes('http3'));
  assert.ok(!ids.includes('http2'));
  assert.ok(cmp.groups.every((g) => g.rows.length > 0));
});

test('markdown escapes pipes and has a header separator', () => {
  const md = toMarkdown(buildComparison(providers, ['a', 'b'], categories)).split('\n');
  assert.equal(md[0], '| Attribute | Alpha | Be\\|ta |');
  assert.equal(md[1], '| --- | --- | --- |');
  assert.ok(md.some((l) => l.startsWith('| HTTP/3 | Yes | No |')));
});

test('text report names every provider per row', () => {
  const text = toText(buildComparison(providers, ['a', 'b'], categories));
  assert.match(text, /CDN comparison: Alpha vs Be\|ta/);
  assert.match(text, /HTTP\/3 \(differs\)\n {2}Alpha: Yes\n {2}Be\|ta: No/);
});
