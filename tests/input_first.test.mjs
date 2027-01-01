// 本人の入力を先に出す。従来の入口とメンテ復旧の経路を落とさない。
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const hrefs = html => [...html.matchAll(/<a href="([^"]+)"/g)].map(m => m[1]);
const primary = html => hrefs(html.match(/<nav[\s\S]*?<\/nav>/)[0]);
const expected = [
  "daily-score/", "https://moriyatakashi.github.io/a1/src/m8/", "https://moriyatakashi.github.io/a1/src/m12/",
  "https://moriyatakashi.github.io/a3/bbs/#composer", "https://moriyatakashi.github.io/a3/contact/#composer",
  "tasks/", "schedule/", "csv/", "sample/home-timer/"
];
test("入力5入口を管理4入口より先に並べる", () => {
  assert.deepEqual(primary(read("index.html")), expected);
  assert.deepEqual(primary(read("normal.html")), expected);
});
test("旧入口と朝の一文の読取を維持", () => {
  const html = read("index.html");
  for (const path of ["tasks/", "schedule/", "csv/", "daily-score/", "days/", "sample/k14/", "sample/home-timer/", "sample/"]) {
    assert.ok(hrefs(html).includes(path), path);
  }
  assert.match(html, /<p id="daily"><\/p>/);
  assert.match(html, /<script type="module" src="\.\/daily\.js"><\/script>/);
  assert.match(html, /style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'/);
  assert.equal(new Set(hrefs(html)).size, hrefs(html).length, "同じ入口を重複させない");
  for (const url of ["https://moriyatakashi.github.io/a3/bbs/", "https://moriyatakashi.github.io/a3/contact/"]) assert.ok(hrefs(html).includes(url), url);
});
test("メンテ中も新しい主要入口をすべて残す", () => {
  assert.deepEqual(primary(read("maint.html")), [expected[0], "days/", ...expected.slice(1)]);
  assert.ok(read("index.html").match(/<details>[\s\S]*?<\/details>/)?.[0].includes('href="days/"'));
});

test("見本とタイマーから入力入口に直接戻る", () => {
  const card = read("sample/k14/index.html");
  assert.match(card, /href="\.\.\/">sample に戻る/);
  assert.match(card, /href="\.\.\/\.\.\/"[^>]*min-height:44px[^>]*>入力入口（a2）/);
  const timer = read("sample/home-timer/index.html");
  assert.match(timer, /Safariでこのページを開いている間に鳴ります。[^<]*<\/p>\s*<a href="\.\.\/\.\.\/"[^>]*min-height:44px[^>]*>タイマー終了後、入力入口（a2）へ戻る/);
});
