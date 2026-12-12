import assert from 'node:assert/strict';
import test from 'node:test';
import { indexedLink } from '../browser-state.mjs';
import { defaultFilters, readSearch, searchParams } from '../search-parameters.mjs';
import { parseSearch } from '../search-syntax.mjs';

test('v5 mode survives a URL round trip without adding arguments to the v4 RPC', () => {
  const search = readSearch(new URLSearchParams('q=java&scope=both&fuzzy=true'));
  assert.equal(search.options.scope, 'both');
  assert.equal(search.options.fuzzy, 'true');
  assert.ok(!('p_scope' in search.args));
  assert.deepEqual(readSearch(searchParams(search.q, search.ext, search.page, search.options)), search);
  assert.throws(() => readSearch(new URLSearchParams('q=java&scope=other')));
});

test('v5 distinguishes quoted terms from terms eligible for approximation', () => {
  assert.deepEqual(parseSearch('"spring" -javascript OR debian', true), [
    [{ text: 'spring', exclude: false, phrase: true }, { text: 'javascript', exclude: true }],
    [{ text: 'debian', exclude: false }],
  ]);
});

test('a shared search retains the full query and translates filters to RPC arguments', () => {
  const search = readSearch(searchParams('"spring boot" -javascript OR debian', ' PDF, EPUB ', 2, {
    ...defaultFilters, min: '1.5', from: '2024-02-29', directory: '/cursos/', includeUnknown: 'false', sort: 'name',
  }));
  assert.equal(search.ext, 'pdf,epub');
  assert.equal(search.page, 2);
  assert.equal(search.args.p_min_bytes, 1572864);
  assert.equal(search.args.p_include_unknown, false);
  assert.deepEqual(search.args.p_groups, [
    [{ text: 'spring boot', exclude: false }, { text: 'javascript', exclude: true }],
    [{ text: 'debian', exclude: false }],
  ]);
  assert.deepEqual(readSearch(searchParams(search.q, search.ext, search.page, search.options)), search);
});

for (const query of ['q=java&q=linux', 'q=java&page=1e1', 'q=java&page=101', 'q=java&extension=.pdf', 'q=java&from=2025-02-29', 'q=java&from=0000-01-01', 'q=java&directory=%00', 'q=java&min=2&max=1', 'q=java&sort=unknown', 'q=java&includeUnknown=yes', 'q=java+OR+-linux']) {
  test('rejects invalid parameters ' + query, () => {
    assert.throws(() => readSearch(new URLSearchParams(query)));
  });
}

test('external links are constrained to the HTTPS index origin', () => {
  assert.equal(indexedLink('https://elhacker.info/manual.pdf'), 'https://elhacker.info/manual.pdf');
  for (const value of ['javascript:void(0)', 'http://elhacker.info/', 'https://elhacker.info.example.org/', 'https://user@elhacker.info/', '//elhacker.info/']) {
    assert.equal(indexedLink(value), undefined);
  }
});
