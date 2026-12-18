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
