// W-41: URL・ログイン・データを変更せず、既存入口とタイトル/見出しを揃える。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const entries = [
  ["csv/index.html", "資料", "csv/"],
  ["days/index.html", "日ごとの記録", "days/"],
  ["daily-score/index.html", "日々記録", "daily-score/"],
  ["sample/k14/index.html", "坂のはがき", "sample/k14/"],
  ["tasks/k3/index.html", "移行の確認", null],
];
for (const [path, label, href] of entries) {
  test(path + "の既存ページ名", () => {
    const html = read(path);
    assert.ok(html.includes("<title>" + label + "</title>"), "ブラウザの題");
    assert.ok(html.includes("<h1>" + label + "</h1>"), "画面の見出し");
    if (href) {
      for (const top of ["index.html", "normal.html"]) {
        const links = [...read(top).matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)];
        const link = links.find(m => m[1] === href);
        assert.ok(link, top + " の入口");
        assert.ok(link[2].replace(/<[^>]+>/g, " ").includes(label), top + " の行き先表示");
      }
    }
  });
}
