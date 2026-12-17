import assert from 'node:assert/strict';
import test from 'node:test';
import {parseTasks, rowsFor, bindTable} from '../tasks_view.js';

const item = (id, extra = {}) => ({id, owner: 'koma', state: 'open', title: '', ...extra});
function element() {
  return {children: [], append(child) { this.children.push(child); },
    replaceChildren(fragment) { this.children = fragment.children; }};
}
function render(tasks) {
  globalThis.document = {createElement: element, createDocumentFragment: element};
  const body = element();
  const table = bindTable(body, {checked: true, addEventListener() {}});
  table.show(rowsFor(parseTasks({tasks})), {presorted: true});
  return body.children.map(row => row.children.map(cell => cell.textContent));
}

test('empty and old responses', () => {
  assert.deepEqual(render([]), []);
  assert.deepEqual(render([item('K-10'), item('K-2')]), [
    ['K-2', '（題名なし）', 'こま', '未着手'], ['K-10', '（題名なし）', 'こま', '未着手']]);
});
test('order first, numeric ties, missing last', () => {
  const rows = render([item('K-1'), item('K-10', {order: 9999}), item('K-2', {order: 9999}), item('K-11', {order: 1})]);
  assert.deepEqual(rows.map(row => row[0]), ['K-11', 'K-2', 'K-10', 'K-1']);
});
test('invalid values are ignored, unknown fields rejected', () => {
  for (const order of [null, false, '1', 0, 10000, 1.5]) {
    assert.deepEqual(render([item('K-1', {order}), item('K-2', {order: 3})]).map(row => row[0]), ['K-2', 'K-1']);
  }
  assert.equal(parseTasks({tasks: [item('K-1', {order: 1, unknown: 1})]}), null);
});
