import assert from 'node:assert/strict';
import test from 'node:test';
import { parseListing } from './listing.mjs';
import { conditionalHeaders, observation, shouldReconcile } from './state.mjs';

const directory = 'https://elhacker.info/cursos/';
const row = (href, size = '-', date = '-') => `<tr><td class="link"><a href="${href}">File</a></td><td class="size">${size}</td><td class="date">${date}</td></tr>`;
const fancy = rows => `<table id="list"><thead><tr><th>File Name</th><th>File Size</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>`;

test('FancyIndex supplies direct files, metadata and authoritative reconciliation', () => {
  const listing = parseListing(fancy(row('../') + row('java.pdf','2 MiB','2025-Jan-01 01:02') + row('subdir/')), directory);
  assert.deepEqual(listing.entries, [directory + 'java.pdf']);
  assert.deepEqual([...listing.children], [directory + 'subdir/']);
  assert.deepEqual(listing.metadata.get(directory + 'java.pdf'), { size_bytes: 2097152, remote_modified: '2025-01-01T01:02:00.000Z' });
  assert.equal(shouldReconcile(true, listing), true);
  assert.equal(shouldReconcile(false, listing), false);
  assert.equal(shouldReconcile(true, listing, true), false);
});

test('ambiguous and malformed listings cannot reconcile', () => {
  const partial = parseListing(fancy(row('ok.pdf') + row('https://elsewhere.invalid/file.pdf')), directory);
  const generic = parseListing('<a href="ok.pdf">PDF</a>', directory);
  for (const listing of [partial, generic]) assert.equal(shouldReconcile(true, listing), false);
  assert.throws(() => parseListing('<h1>Access denied</h1>', directory), /Unrecognized listing/);
});

test('an empty recognized index supplies an empty set for the SQL safety guard', () => {
  const listing = parseListing(fancy(row('../')), directory);
  assert.deepEqual(listing.entries, []);
  assert.equal(shouldReconcile(true, listing), true);
});

test('304 preserves validators and schedules a full check within 21 days', () => {
  const previous = {
    last_scanned: '2025-01-01T00:00:00Z', http_full_scan: '2025-01-01T00:00:00Z',
    http_etag: '"tag"', http_last_modified: 'Wed, 01 Jan 2025 00:00:00 GMT',
    review_days: 4, changed_scans: 2, unchanged_scans: 4, last_changed_at: '2025-01-01T00:00:00Z',
  };
  assert.deepEqual(conditionalHeaders(previous, Date.parse('2025-01-20')), {
    'If-None-Match': '"tag"', 'If-Modified-Since': previous.http_last_modified,
  });
  assert.deepEqual(conditionalHeaders(previous, Date.parse('2025-01-22')), {});
  assert.deepEqual(conditionalHeaders(previous, Date.parse('2025-01-02'), true), {});
  const { base, history } = observation(previous, 'not-modified', '2025-01-20T00:00:00Z');
  assert.equal(base.next_scan, '2025-01-22T00:00:00.000Z');
  assert.equal(history.changed_scans, 2);
  assert.equal(history.unchanged_scans, 5);
  assert.ok(!('http_full_scan' in history));
  assert.ok(!('http_etag' in history));
});

test('a fresh successful response clears superseded validators and records changes', () => {
  const now = '2025-01-07T00:00:00Z';
  const previous = { last_scanned: '2025-01-01T00:00:00Z', changed_scans: 2 };
  const { base, history } = observation(previous, 'changed', now);
  assert.equal(base.next_scan, '2025-01-08T00:00:00.000Z');
  assert.equal(history.changed_scans, 3);
  assert.equal(history.http_full_scan, now);
  assert.equal(history.http_etag, null);
});
