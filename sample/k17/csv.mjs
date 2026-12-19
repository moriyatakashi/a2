const MAX_ROWS = 1000;
const MAX_COLS = 80;
const MAX_BYTES = 256 * 1024;

export function parseCSV(raw) {
  const source = raw.replace(/^\uFEFF/, "");
  const records = [];
  let row = [], field = "", state = "start", i = 0;
  const fail = reason => { throw Error(`CSVの${records.length + 1}件目: ${reason}`); };
  function cell() {
    row.push(field);
    if (row.length > MAX_COLS) fail("列が多すぎます。");
    field = "";
    state = "start";
  }
  function record() {
    cell();
    records.push(row);
    row = [];
    if (records.length > MAX_ROWS + 1) fail("データは1000行までです。");
  }
  while (i < source.length) {
    const ch = source[i++];
    if (state === "quoted") {
      if (ch !== '"') field += ch;
      else if (source[i] === '"') { field += '"'; i++; }
      else state = "closed";
    } else if (ch === ",") cell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && source[i] === "\n") i++;
      record();
    } else if (state === "closed") fail("閉じ引用符の後に余分な文字があります。");
    else if (ch === '"') {
      if (state !== "start") fail("引用符が不正です。");
      state = "quoted";
    } else {
      field += ch;
      state = "plain";
    }
  }
  if (state === "quoted") fail("閉じていない引用符があります。");
  if (row.length || state !== "start") record();
  const headers = records.shift();
  if (!headers || headers.some(h => !h.trim()) || new Set(headers).size !== headers.length)
    throw Error("空欄や重複のない見出しが必要です。");
  if (!records.length) throw Error("データ行がありません。");
  const rows = records.map((values, i) => {
    if (values.length !== headers.length) throw Error(`データ${i + 1}件目の列数が見出しと違います。`);
    return {row: i + 1, cells: Object.fromEntries(headers.map((h, j) => [h, values[j]]))};
  });
  return {headers, rows};
}

export function addVersion(tables, name, data) {
  const title = name.trim();
  if (!title || title.length > 80 || /[\r\n]/.test(title)) throw Error("表の名前を入力してください。");
  const versions = tables.get(title) ?? [];
  const snapshot = {title, version: versions.length + 1, ...data};
  tables.set(title, [...versions, snapshot]);
  return snapshot;
}

export function discussionText(snapshot, row) {
  return [`${snapshot.title} / v${snapshot.version} / データ行 ${row.row}`,
    ...snapshot.headers.map(h => `${h}: ${JSON.stringify(row.cells[h])}`)].join("\n");
}

function boot() {
  const $ = id => document.getElementById(id);
  const name = $("name"), file = $("file"), table = $("table"), version = $("version"), row = $("row");
  const tables = new Map();
  let candidate = null, request = 0;
  const status = text => { $("status").textContent = text; };
  function showPreview(raw) {
    candidate = parseCSV(raw);
    const data = $("preview-table");
    data.replaceChildren();
    const append = (parent, values, tag) => {
      const tr = parent.insertRow();
      for (const value of values) {
        const el = document.createElement(tag);
        if (tag === "th") el.scope = "col";
        el.textContent = value;
        tr.append(el);
      }
    };
    append(data.createTHead(), candidate.headers, "th");
    const tbody = data.createTBody();
    for (const entry of candidate.rows.slice(0, 10))
      append(tbody, candidate.headers.map(h => entry.cells[h]), "td");
    $("preview-info").textContent = `${candidate.rows.length}件・${candidate.headers.length}列（先頭10件まで表示）`;
    $("preview").hidden = false;
    status("CSV を確認できます。まだ追加していません。");
  }
  function reset() {
    candidate = null;
    $("preview").hidden = true;
    return ++request;
  }
  function options(select, entries) {
    select.replaceChildren(...entries.map(([id, label]) => new Option(label, String(id))));
  }
  const selected = () => tables.get(table.value)[Number(version.value) - 1];
  function share() {
    const snap = selected();
    $("quote").value = discussionText(snap, snap.rows[Number(row.value) - 1]);
  }
  function pickRows() {
    options(row, selected().rows.map(r => [r.row, `データ行 ${r.row}`]));
    share();
  }
  function pickVersions() {
    const entries = tables.get(table.value);
    options(version, entries.map(v => [v.version, `v${v.version}`]));
    version.value = String(entries.length);
    pickRows();
  }
  file.addEventListener("change", async () => {
    const token = reset();
    const input = file.files[0];
    if (!input) return status("ファイルは選択されていません。");
    try {
      if (input.size > MAX_BYTES) throw Error("試作では256KBまでです。");
      const bytes = await input.arrayBuffer();
      if (request !== token) return;
      showPreview(new TextDecoder("utf-8", {fatal: true}).decode(bytes));
    } catch (error) {
      if (request === token) status(error instanceof TypeError ? "UTF-8 の CSV を選んでください。" : error.message);
    }
  });
  $("demo").addEventListener("click", () => {
    reset();
    file.value = "";
    name.value = "坂のはがき";
    showPreview('ID,日付,題名,メモ\n001,2026-12-19,坂のはがき,上りと下りを別に記録\n002,2026-12-19,風のメモ,"朝, 夕方を比較"\n003,2026-12-20,紙の地図,');
  });
  $("add").addEventListener("click", () => {
    if (!candidate) return;
    try {
      const snap = addVersion(tables, name.value, candidate);
      reset();
      file.value = "";
      options(table, [...tables.keys()].map(key => [key, key]));
      table.value = snap.title;
      $("saved").hidden = false;
      pickVersions();
      status(`${snap.title} v${snap.version} をこの画面に追加しました。`);
    } catch (error) { status(error.message); }
  });
  table.addEventListener("change", pickVersions);
  version.addEventListener("change", pickRows);
  row.addEventListener("change", share);
}
if (typeof document !== "undefined") boot();
