export const ENDPOINT = "https://sawa-owner-tasks-qr4p4ojpcq-dt.a.run.app";

const owners = new Map([["koma", "こま"], ["suma", "すま"]]);
const states = new Map([["open", "未着手"], ["doing", "作業中"], ["done", "済"]]);

function hasFields(value, fields) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Reflect.ownKeys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
}

export function parseTasks(payload) {
  if (!hasFields(payload, ["tasks"]) || !Array.isArray(payload.tasks) || payload.tasks.length > 200) return null;
  const tasks = [];
  for (const item of payload.tasks) {
    if (!hasFields(item, ["id", "owner", "state", "title"])) return null;
    const {id, owner, state, title} = item;
    if (typeof id !== "string" || id.length < 1 || id.length > 64 || /[^A-Za-z0-9_-]/.test(id) ||
        !owners.has(owner) || !states.has(state) ||
        typeof title !== "string" || title.length > 40 || /[\x00-\x1f\x7f]/.test(title)) return null;
    tasks.push({id, owner, state, title});
  }
  return tasks;
}

export function rowsFor(tasks) {
  return tasks.map(({id, owner, state, title}) => [id, title || "（題名なし）", owners.get(owner), states.get(state)]);
}

export function messageFor(status) {
  if (status === 401 || status === 403) return "一覧の閲覧を許可されていません。";
  if (status === 503) return "今は一覧を読めません。";
  return "今は一覧を利用できません。";
}

export const SE_ENDPOINT = "https://sawa-owner-se-qr4p4ojpcq-dt.a.run.app";

export function parseEntries(payload) {
  if (!hasFields(payload, ["entries"]) || !Array.isArray(payload.entries) || payload.entries.length > 1) return null;
  for (const item of payload.entries) {
    if (!hasFields(item, ["番号", "種別", "状態"]) ||
        item.番号 !== 1 || item.種別 !== "試行" || item.状態 !== "未着手") return null;
  }
  return payload.entries;
}
