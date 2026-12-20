import assert from 'node:assert/strict';
import test from 'node:test';
import {bindTable, parseTasks, rowsFor} from '../tasks_view.js';

const row = (id, state = "open") => ({id, title: "架空の見本", owner: "koma", state});
const detail = {goal: "目標", now: "準備中", next: "次を試す"};

function element(tag) {
  return {tag, children: [], listeners: {}, attributes: {},
    append(child) { this.children.push(child); },
    replaceChildren(fragment) { this.children = fragment ? fragment.children : []; },
    addEventListener(name, fn) { this.listeners[name] = fn; },
    setAttribute(name, value) { this.attributes[name] = value; }};
}

function mount(rows, details) {
  globalThis.document = {createElement: element, createDocumentFragment: element};
  const body = element("tbody");
  const toggle = {...element("input"), checked: false};
  const table = bindTable(body, toggle);
  table.show(rowsFor(parseTasks({tasks: rows})), {presorted: true, details});
  return {body, toggle, table};
}

test('when a detail is available the number opens the three fields in place', () => {
  const {body} = mount([row("K-99-3")], new Map([["K-99-3", detail]]));
  const [entry, panel] = body.children;
  const button = entry.children[0].children[0];
  assert.equal(button.textContent, "K-99-3");
  assert.equal(panel.hidden, true);
  assert.equal(button.attributes["aria-controls"], panel.id);
  assert.equal(panel.children[0].colSpan, 4);
  assert.deepEqual(panel.children[0].children[0].children.map(x => x.textContent),
    ["目指すこと", "目標", "いま", "準備中", "次", "次を試す"]);
  button.listeners.click();
  assert.equal(panel.hidden, false);
  assert.equal(button.attributes["aria-expanded"], "true");
  button.listeners.click();
  assert.equal(panel.hidden, true);
  assert.equal(button.attributes["aria-expanded"], "false");
});

test('missing or invalid details leave the original number and row in place', () => {
  for (const invalid of [undefined, {goal: "x"}, {...detail, next: " "},
    {...detail, now: "x\ny"}, {...detail, unknown: true}]) {
    const {body} = mount([row("K-99-3")], new Map([["K-99-3", invalid]]));
    assert.equal(body.children.length, 1);
    assert.equal(body.children[0].children[0].textContent, "K-99-3");
  }
});

test('HTML-looking detail appears as plain text', () => {
  const {body} = mount([row("K-99-3")], new Map([["K-99-3", {...detail, now: "<b>試し</b>"}]]));
  const field = body.children[1].children[0].children[0].children[3];
  assert.equal(field.textContent, "<b>試し</b>");
  assert.deepEqual(field.children, []);
});

test('hidden completed rows stay hidden and clearing drops displayed details', () => {
  const {body, table, toggle} = mount([row("K-99-3", "done")], new Map([["K-99-3", detail]]));
  assert.deepEqual(body.children, []);
  toggle.checked = true;
  toggle.listeners.change();
  assert.equal(body.children.length, 2);
  table.clear();
  assert.deepEqual(body.children, []);
  table.show(rowsFor(parseTasks({tasks: [row("K-99-3")]})));
  assert.equal(body.children.length, 1);
});

test('details sent by 沢 inside each task reach the table', async () => {
  const {detailsFor} = await import('../tasks_view.js');
  const tasks = parseTasks({tasks: [{...row("K-1"), detail}, {...row("K-2"), order: 5, detail: {goal: "a"}}, row("K-3")]});
  assert.equal(tasks.length, 3);
  assert.deepEqual(tasks[0].detail, detail);
  assert.equal(tasks[1].detail, undefined);
  assert.equal(tasks[1].order, 5);
  assert.deepEqual([...detailsFor(tasks)], [["K-1", detail]]);
  assert.equal(parseTasks({tasks: [{...row("K-1"), extra: 1}]}), null);
  const {body} = mount([{...row("K-1"), detail}], detailsFor(parseTasks({tasks: [{...row("K-1"), detail}]})));
  assert.equal(body.children.length, 2);
});

test('only the owner K-13 detail shows the direct link to bkp13', () => {
  const {body, table} = mount([], null);
  table.show(rowsFor(parseTasks({tasks: [row("K-13"), row("K-14"), row("K-13-1")]})),
    {showSaved: true});
  const panels = body.children.filter(r => r.className === "task-detail");
  assert.deepEqual(panels.map(p => p.children[0].children.filter(x => x.tag === "a").length), [1, 0, 0]);
  assert.equal(panels[0].hidden, true);
  body.children[0].children[0].children[0].listeners.click();
  assert.equal(panels[0].hidden, false);
  const link = panels[0].children[0].children[1];
  assert.equal(link.textContent, "控えの手順を見る");
  assert.equal(link.href, new URL("../csv/?table=bkp13", import.meta.url).href);
});

test('sample rows without owner context do not get the material link', () => {
  const {body} = mount([row("K-13")], new Map([["K-13", detail]]));
  assert.equal(body.children[1].children[0].children.some(x => x.tag === "a"), false);
});
