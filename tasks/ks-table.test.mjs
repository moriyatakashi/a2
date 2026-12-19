import assert from "node:assert/strict";
import {COLUMNS, taskTables} from "./ks-table.mjs";
const tasks = [
  { id:"K-120", owner:"koma", state:"open", title:"架空の確認", order:3 },
  { id:"S-200", owner:"suma", state:"done", title:"架空の記録", order:2 },
  { id:"K-100", owner:"suma", state:"doing", title:"架空の見本", order:1,
    detail:{goal:"見本を作る",now:"列を確認",next:"差異を見る"} },
  { id:"other", owner:"koma", state:"open", title:"架空の未分類" },
];
const original = JSON.stringify(tasks);
const groups = taskTables({tasks});
assert.deepEqual(groups.K.map(x=>x[0]),["K-100","K-120"]);
assert.deepEqual(groups.S.map(x=>x[0]),["S-200"]);
assert.deepEqual(groups.other.map(x=>x[0]),["other"]);
assert.equal(groups.K[0].length,COLUMNS.length);
assert.deepEqual(groups.K[0].slice(4),["見本を作る","列を確認","差異を見る",null,null,null]);
assert.deepEqual(groups.S[0].slice(4),[null,null,null,null,null,null]);
assert.equal(JSON.stringify(tasks),original);
assert.equal(taskTables({tasks:[{...tasks[0],inaccessible_extra:"must not display"}]}),null);
assert.deepEqual(taskTables({tasks:[tasks[0]]}).S,[]);
console.log("PASS authorized fields only, separate K/S, existing order, unknowns stay empty, no original mutation");
