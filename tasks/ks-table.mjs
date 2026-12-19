// Read-only projection of tasks already authorized by the owner API.
// This module does not fetch, write, share, or widen access.
import {parseTasks, rowsFor, detailsFor} from "../tasks_view.js";

export const COLUMNS = Object.freeze([
  "番号","題名","担当","状態","目指すこと","いま","次","誰待ち","判断理由","関連資料"
]);

export function taskTables(payload) {
  const authorized = parseTasks(payload);
  if (!authorized) return null;
  const byNumber = detailsFor(authorized);
  const result = {K: [], S: [], other: []};
  for (const row of rowsFor(authorized)) {
    const section = /^(K|S)-[0-9]+(?:-[A-Za-z0-9]+)*$/i.exec(row[0])?.[1]?.toUpperCase() ?? "other";
    const detail = byNumber.get(row[0]);
    result[section].push([...row, detail?.goal ?? null, detail?.now ?? null, detail?.next ?? null,
      null, null, null]);
  }
  return result;
}
