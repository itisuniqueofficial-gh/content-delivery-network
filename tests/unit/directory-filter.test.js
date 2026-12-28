import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildQuery, defaultCriteria, describeCount, matchesRow, parseQuery, sortRows } from '../../assets/js/lib/directory-filter.js';

const row = (over = {}) => ({ slug: 'a', name: 'alpha', category: 'full-stack-cdn', categoryName: 'full-stack cdn', status: 'operational', search: 'alpha full-stack cdn reverse proxy', flags: { free: 'true', http3: '', ipv6: 'false', purge: 'true', image: '', api: 'true' }, score: 5, ...over });

test('search requires every token and is case-insensitive', () => {
  const c = defaultCriteria();
  c.q = 'ALPHA proxy';
  assert.equal(matchesRow(row(), c), true);
  c.q = 'alpha nothing';
  assert.equal(matchesRow(row(), c), false);
});

test('flags require a verified true value, not unknown', () => {
  const c = defaultCriteria();
  c.flags.http3 = true;
  assert.equal(matchesRow(row(), c), false, 'unknown does not match');
  c.flags.http3 = false;
  c.flags.free = true;
  assert.equal(matchesRow(row(), c), true);
  c.flags.ipv6 = true;
  assert.equal(matchesRow(row(), c), false, 'explicit false does not match');
});

test('status and category filters', () => {
  const c = defaultCriteria();
  assert.equal(matchesRow(row({ status: 'discontinued' }), c), false, 'discontinued hidden by default');
  c.status = 'all';
  assert.equal(matchesRow(row({ status: 'discontinued' }), c), true);
  c.category = 'edge-platform';
  assert.equal(matchesRow(row(), c), false);
});

test('sorting is stable and does not mutate the input', () => {
  const rows = [row({ name: 'b', score: 2 }), row({ name: 'a', score: 2 }), row({ name: 'c', score: 7 })];
  assert.deepEqual(sortRows(rows, 'name').map((r) => r.name), ['a', 'b', 'c']);
  assert.deepEqual(sortRows(rows, 'features').map((r) => r.name), ['c', 'a', 'b']);
  assert.equal(rows[0].name, 'b');
});

test('query string round trip keeps only non-default values', () => {
  const c = parseQuery('?q=bunny&category=static-asset-cdn&free=1&sort=features&status=all&bogus=1', ['static-asset-cdn']);
  assert.equal(c.q, 'bunny');
  assert.equal(c.flags.free, true);
  assert.equal(buildQuery(c), 'q=bunny&category=static-asset-cdn&status=all&sort=features&free=1');
  assert.equal(buildQuery(defaultCriteria()), '');
});

test('parseQuery ignores unknown categories and sort modes', () => {
  const c = parseQuery('?category=evil&sort=drop', ['edge-platform']);
  assert.equal(c.category, 'all');
  assert.equal(c.sort, 'name');
});

test('describeCount', () => {
  assert.equal(describeCount(30, 30), '30 providers');
  assert.equal(describeCount(1, 30), '1 of 30 providers match');
  assert.equal(describeCount(1, 1), '1 provider');
});
