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
    const fields = ["id", "owner", "state", "title"];
    const extra = ["order", "detail"].filter(key => item !== null && typeof item === "object" && Object.hasOwn(item, key));
    if (!hasFields(item, [...fields, ...extra])) return null;
    const {id, owner, state, title} = item;
    if (typeof id !== "string" || id.length < 1 || id.length > 64 || /[^A-Za-z0-9_-]/.test(id) ||
        !owners.has(owner) || !states.has(state) ||
        typeof title !== "string" || title.length > 40 || /[\x00-\x1f\x7f]/.test(title)) return null;
    const task = {id, owner, state, title};
    if (Number.isInteger(item.order) && item.order >= 1 && item.order <= 9999) task.order = item.order;
    if (readDetail(item.detail)) task.detail = item.detail;
    tasks.push(task);
  }
  return tasks;
}

export function rowsFor(tasks) {
  const sorted = tasks.slice().sort((a, b) =>
    (a.order ?? Infinity) - (b.order ?? Infinity) || numberOrder.compare(a.id, b.id));
  return sorted.map(({id, owner, state, title}) => [id, title || "（題名なし）", owners.get(owner), states.get(state)]);
}

// 3欄（目指すこと・いま・次）を番号ごとにまとめる。bindTable の show(..., {details}) に渡す。
export function detailsFor(tasks) {
  return new Map(tasks.filter(task => task.detail).map(task => [task.id, task.detail]));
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

export function submitWhenComplete(input, form) {
  input.addEventListener("input", () => {
    if (!form.hidden && /^[0-9]{6}$/.test(input.value)) form.requestSubmit();
  });
}

const numberOrder = new Intl.Collator("ja", {numeric: true});

// Details arrive as an optional "detail" field of each task (沢 owner_view).
// Malformed details are ignored; the task page can still show its saved fields.
const taskMaterials = new Map([
  ["K-13", {label: "控えの手順を見る", path: "./csv/?table=bkp13"}],
  ["K-3", {label: "移行の確認", path: "./tasks/k3/"}],
]);
const detailFields = [["goal", "目指すこと"], ["now", "いま"], ["next", "次"]];
let tableSerial = 0;

function readDetail(value) {
  if (!hasFields(value, detailFields.map(([key]) => key))) return null;
  if (!detailFields.every(([key]) => typeof value[key] === "string" &&
      value[key].trim().length > 0 && value[key].length <= 120 &&
      !/[\x00-\x1f\x7f]/.test(value[key]))) return null;
  return detailFields.map(([key, label]) => [label, value[key].trim()]);
}

function mountDetail(numberCell, taskId, detail, row, fragment, panelId, material) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "task-number";
  button.textContent = taskId;
  button.setAttribute("aria-label", taskId + " の詳細");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", panelId);
  numberCell.textContent = "";
  numberCell.append(button);
  fragment.append(row);

  const panel = document.createElement("tr");
  panel.id = panelId;
  panel.className = "task-detail";
  panel.hidden = true;
  const cell = document.createElement("td");
  cell.colSpan = row.children.length;
  const fields = document.createElement("dl");
  for (const [label, value] of detail) {
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    fields.append(term);
    fields.append(description);
  }
  cell.append(fields);
  if (material) {
    const link = document.createElement("a");
    link.className = "task-material";
    link.href = new URL(material.path, import.meta.url).href;
    link.textContent = material.label;
    cell.append(link);
  }
  panel.append(cell);
  fragment.append(panel);
  button.addEventListener("click", () => {
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
  });
}

export function bindTable(body, toggle) {
  let rows = [];
  let detailsById = new Map();
  let showSavedFields = false;
  const tableId = ++tableSerial;
  function render() {
    const fragment = document.createDocumentFragment();
    let rowIndex = 0;
    for (const values of rows) {
      if (!toggle.checked && values.at(-1) === "済") continue;
      const tr = document.createElement("tr");
      for (const value of values) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      const detail = readDetail(detailsById.get(values[0])) ?? (showSavedFields
        ? [["題名", values[1]], ["担当", values[2]], ["状態", values[3]]]
        : null);
      if (detail) mountDetail(tr.children[0], values[0], detail, tr, fragment, "task-detail-" + tableId + "-" + (++rowIndex), showSavedFields ? taskMaterials.get(values[0]) : null);
      else fragment.append(tr);
    }
    body.replaceChildren(fragment);
  }
  toggle.addEventListener("change", render);
  return {
    show(values, {presorted = false, details = null, showSaved = false} = {}) {
      showSavedFields = showSaved === true;
      detailsById = details instanceof Map ? new Map(details) : new Map();
      rows = presorted ? values.slice() : values.slice().sort((a, b) => numberOrder.compare(a[0], b[0]));
      render();
    },
    clear() {
      rows = [];
      detailsById = new Map();
      showSavedFields = false;
      toggle.checked = false;
      body.replaceChildren();
    }
  };
}
