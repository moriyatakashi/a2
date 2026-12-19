export const ENDPOINT = "https://asia-northeast2-sawa-roreki.cloudfunctions.net/sawa-owner-csv";

export async function ownerCall(token, body, send = fetch) {
  if (typeof token !== "string" || !token || /\s/.test(token)) throw Error("authentication_required");
  const headers = {Authorization: "Bearer " + token};
  if (body) headers["Content-Type"] = "application/json";
  const response = await send(ENDPOINT, {method: body ? "POST" : "GET", headers,
    body: body ? JSON.stringify(body) : undefined, redirect: "error", credentials: "omit",
    cache: "no-store", signal: AbortSignal.timeout(10000)});
  let result;
  try { result = await response.json(); } catch { throw Error("http_" + response.status); }
  if (!response.ok) throw Error(typeof result?.error === "string" ? result.error : "http_" + response.status);
  return result;
}

export function importPlan(form, tables) {
  const tableId = form.tableId.trim(), name = form.name.trim();
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(tableId) || !name || name.length > 80 || /[\r\n]/.test(name))
    throw Error("表IDは英小文字・数字・ハイフン、名前は80文字までです。");
  if (typeof form.csv !== "string" || !form.csv) throw Error("CSVを選んでください。");
  const existing = tables.find(t => t.tableId === tableId);
  return Object.freeze({action:"csv-import", tableId, name, csv:form.csv,
    expectedVersion: existing?.latestVersion ?? 0, dryRun:true});
}

export function commitPlan(plan, output) {
  if (output?.dryRun !== true || output.tableId !== plan.tableId || output.name !== plan.name ||
      output.version !== plan.expectedVersion + 1 || !Number.isInteger(output.rowCount) ||
      output.rowCount <= 0 || !Array.isArray(output.columns) || !output.columns.length)
    throw Error("確認結果が一致しません。");
  return Object.freeze({...plan, dryRun:false});
}

export async function readCsvInput(file, pasted) {
  const limit = 128 * 1024;
  const hasPaste = pasted.trim().length !== 0;
  if (hasPaste && file) throw Error("ファイル選択を解除するか、貼り付け欄を空にしてください。");
  if (hasPaste) {
    if (new TextEncoder().encode(pasted).length > limit) throw Error("CSVは128 KiBまでです。");
    return pasted;
  }
  if (!file || !file.size) throw Error("CSVファイルを選ぶか、CSVを貼り付けてください。");
  if (file.size > limit) throw Error("CSVは128 KiBまでです。");
  try {
    return new TextDecoder("utf-8", {fatal:true}).decode(await file.arrayBuffer());
  } catch {
    throw Error("UTF-8のCSVを選んでください。");
  }
}

const VIEW_MAX_ROWS = 100, VIEW_MAX_COLS = 40, VIEW_BATCH = 4;

export async function loadTableRows(table, read, current = () => true) {
  const {tableId, latestVersion:version, rowCount, columns} = table ?? {};
  if (typeof tableId !== "string" || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(tableId) ||
      !Number.isInteger(version) || version < 1 || version > 999999 ||
      !Number.isInteger(rowCount) || rowCount < 1 || rowCount > VIEW_MAX_ROWS ||
      !Array.isArray(columns) || !columns.length || columns.length > VIEW_MAX_COLS ||
      columns.some(column => typeof column !== "string")) throw Error("表の情報が不正です。");
  const rows = [];
  for (let start = 1; start <= rowCount; start += VIEW_BATCH) {
    if (!current()) return [];
    const batch = Array.from({length:Math.min(VIEW_BATCH,rowCount-start+1)}, (_,i) => {
      const row = start+i;
      return read({action:"csv-row", tableId, version, row}).then(data => {
        if (data?.tableId !== tableId || data.row !== row || data.version !== version ||
            !Array.isArray(data.columns) || data.columns.length !== columns.length ||
            columns.some((column,j) => data.columns[j] !== column) ||
            !Array.isArray(data.values) || data.values.length !== columns.length ||
            data.values.some(value => typeof value !== "string")) throw Error("行の応答が不正です。");
        return data.values;
      });
    });
    rows.push(...await Promise.all(batch));
  }
  return current() ? rows : [];
}

export function makeTable(doc, table, rows) {
  const node = doc.createElement("table"), caption = doc.createElement("caption");
  const head = doc.createElement("thead"), header = doc.createElement("tr");
  const body = doc.createElement("tbody");
  caption.textContent = `${table.name} v${table.latestVersion}`;
  for (const column of table.columns) {
    const th = doc.createElement("th");
    th.scope = "col";
    th.textContent = column;
    header.append(th);
  }
  head.append(header);
  for (const values of rows) {
    const tr = doc.createElement("tr");
    for (const value of values) {
      const cell = doc.createElement("td");
      cell.textContent = value;
      tr.append(cell);
    }
    body.append(tr);
  }
  node.append(caption,head,body);
  return node;
}
