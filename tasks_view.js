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
    if (!hasFields(item, fields) && !hasFields(item, [...fields, "order"])) return null;
    const {id, owner, state, title} = item;
    if (typeof id !== "string" || id.length < 1 || id.length > 64 || /[^A-Za-z0-9_-]/.test(id) ||
        !owners.has(owner) || !states.has(state) ||
        typeof title !== "string" || title.length > 40 || /[\x00-\x1f\x7f]/.test(title)) return null;
    const task = {id, owner, state, title};
    if (Number.isInteger(item.order) && item.order >= 1 && item.order <= 9999) task.order = item.order;
    tasks.push(task);
  }
  return tasks;
}

export function rowsFor(tasks) {
  const sorted = tasks.slice().sort((a, b) =>
    (a.order ?? Infinity) - (b.order ?? Infinity) || numberOrder.compare(a.id, b.id));
  return sorted.map(({id, owner, state, title}) => [id, title || "（題名なし）", owners.get(owner), states.get(state)]);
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

export function bindTable(body, toggle) {
  let rows = [];
  function render() {
    const fragment = document.createDocumentFragment();
    for (const values of rows) {
      if (!toggle.checked && values.at(-1) === "済") continue;
      const tr = document.createElement("tr");
      for (const value of values) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      fragment.append(tr);
    }
    body.replaceChildren(fragment);
  }
  toggle.addEventListener("change", render);
  return {
    show(values, {presorted = false} = {}) {
      rows = presorted ? values.slice() : values.slice().sort((a, b) => numberOrder.compare(a[0], b[0]));
      render();
    },
    clear() {
      rows = [];
      toggle.checked = false;
      body.replaceChildren();
    }
  };
}
