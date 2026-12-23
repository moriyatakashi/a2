import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const nav = html => [...html.match(/<nav[\s\S]*?<\/nav>/)[0].matchAll(/href="([^"]+)"/g)].map(match => match[1]);

test('normal.html（メンテから戻す版）は今のトップと同じ', () => {
  assert.equal(read('normal.html'), read('index.html'));
});
test('maint.html から、トップの入口すべてに行ける', () => {
  const entries = nav(read('maint.html'));
  for (const href of nav(read('index.html'))) assert.ok(entries.includes(href), href);
});
