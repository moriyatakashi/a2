// W-38: 外部CSSを追加するためにCSPを緩めず、共通の見た目のブロックを同期して保つ。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const pages = ["tasks/index.html", "days/index.html", "se/index.html", "tasks/k3/index.html",
  "daily-score/index.html", "schedule/index.html", "csv/index.html", "csv/daily-receipts/index.html", "sample/index.html"];
const theme = html => [...html.matchAll(/<style id="a2-common-theme">([\s\S]*?)<\/style>/g)];
const shared = theme(read(pages[0]))[0]?.[1];

test("トップと復旧用トップの基準色はそのまま", () => {
  for (const path of ["index.html", "normal.html"]) {
    const html = read(path);
    assert.match(html, /background:\s*#f1f0e7/);
    assert.match(html, /color:\s*#1e3935/);
    assert.equal(theme(html).length, 0);
  }
});
for (const path of pages) {
  test(path + "の共通見た目・既存CSP", () => {
    const html = read(path);
    const matches = theme(html);
    assert.equal(matches.length, 1);
    assert.equal(matches[0][1], shared);
    assert.match(shared, /:root, body \{ background-color: #f1f0e7; color: #1e3935; \}/);
    assert.match(shared, /nav a::after \{ content: none; \}/);
    assert.match(shared, /:where\(button\)/);
    if (html.includes("Content-Security-Policy")) assert.match(html, /style-src 'unsafe-inline'(?:;|")/);
  });
}
