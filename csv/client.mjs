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
