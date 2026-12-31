import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../daily-score/daily-score.js",import.meta.url),"utf8");
const html=readFileSync(new URL("../daily-score/index.html",import.meta.url),"utf8");
function harness({initialScore=null,busy=false,pending=null,allow=true}={}){
 const fields=Object.fromEntries(["day","writer","category","note","details","result","form"].map(k=>[k,{value:k==="writer"?"owner":"",open:false,scrollIntoView(){this.scrolled=true}}]));
 const customPoints={value:"",setCustomValidity(s){this.validity=s}};
 const pointsButtons=[75,80,85,90,95].map(p=>({dataset:{points:String(p)}}));
 const E=id=>fields[id];let calls=0;
 const window={confirm(){calls++;return allow}};
 const body=src.slice(src.indexOf("function loadRecord(r){"),src.indexOf('E("day").addEventListener("change"'));
 const make=new Function("E","customPoints","pointsButtons","window","busy","pending","initialScore",body+";let score=initialScore,editing=null;function renderScores(){};function controls(){};return {loadRecord,read:()=>({score,editing})};");
 return {...make(E,customPoints,pointsButtons,window,busy,pending,initialScore),fields,customPoints,calls:()=>calls};
}
const record={date:"2027-01-01",writer:"owner",category:"private",note:"架空の出来事",points:85,requestId:"fake-1"};
test("既存の点数・出来事・分類・記録者を入力欄に復元する",()=>{
 const h=harness();h.loadRecord(record);assert.equal(h.fields.day.value,record.date);assert.equal(h.read().score,85);assert.equal(h.customPoints.value,"");assert.equal(h.fields.note.value,record.note);assert.equal(h.fields.category.value,"private");assert.equal(h.fields.writer.value,"owner");assert.equal(h.fields.details.open,true);assert.equal(h.fields.form.scrolled,true);assert.deepEqual(h.read().editing,{date:record.date,requestId:record.requestId});
});
test("任意点数の0と87と未入力、代理記録を正確に扱う",()=>{
 for(const p of [0,87,null]){const h=harness();h.loadRecord({...record,points:p,writer:"suma",category:"",note:""});assert.equal(h.read().score,null);assert.equal(h.customPoints.value,p===null?"":String(p));assert.equal(h.fields.writer.value,"suma");assert.equal(h.fields.details.open,false);}
});
test("未保存の入力は確認し、キャンセル時は保持する",()=>{const h=harness({initialScore:90,allow:false});h.fields.note.value="途中";h.loadRecord(record);assert.equal(h.calls(),1);assert.equal(h.read().score,90);assert.equal(h.fields.note.value,"途中");assert.equal(h.read().editing,null)});
test("保存中・再試行待ちには読み込みを許可しない",()=>{for(const options of [{busy:true},{pending:{}}]){const h=harness(options);h.loadRecord(record);assert.equal(h.read().editing,null);assert.equal(h.fields.day.value,"");}});
test("編集ボタン・競合拒否・消去前の警告・キャッシュ更新",()=>{assert.match(src,/edit\.textContent="この記録を編集"/);assert.ok(src.includes('current?.requestId!==editing.requestId'));assert.ok(src.indexOf('current?.requestId!==editing.requestId')<src.indexOf("const previous=oldNeeded?"));assert.ok(src.includes("新の日々記録から現在の"));assert.match(html,/daily-score\.js\?v=legacy-only-when-needed-20270101/);});
