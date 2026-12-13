const labels = {umbrella: "傘", dome: "ドーム", score: "前日の点数"};
const items = Object.keys(labels);
const el = id => document.getElementById(id);
const mark = value => value === true ? "○" : value === false ? "×" : "";

function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

export function clearChecks() {
  el("checks").hidden = true;
  for (const id of ["choices", "history", "rates"]) el(id).replaceChildren();
}

export function showChecks({rows, rates}, save) {
  clearChecks();
  if (!Array.isArray(rows) || rows.length !== 14 || !rates) throw new Error();
  for (const [index, row] of rows.entries()) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
        !items.every(item => [true, false, null].includes(row[item]))) throw new Error();
    const tr = document.createElement("tr");
    tr.append(element("th", row.date));
    const group = document.createElement("fieldset");
    if (index < 2) group.append(element("legend", row.date));
    for (const item of items) {
      const value = row[item];
      tr.append(element("td", mark(value)));
      if (index < 2) {
        const button = element("button", labels[item] + " " + (mark(value) || "空欄"));
        button.type = "button";
        button.addEventListener("click", () => save({action: "check-set", date: row.date,
          item, value: value === null ? true : value === true ? false : null}));
        group.append(button);
      }
    }
    if (index < 2) el("choices").append(group);
    el("history").append(tr);
  }
  for (const item of items) {
    const {yes, answered} = rates[item];
    if (![yes, answered].every(Number.isInteger) || yes < 0 || yes > answered || answered > 14)
      throw new Error();
    el("rates").append(element("li", labels[item] + "　○ " + yes + "／答えた " + answered));
  }
  el("checks").hidden = false;
}
