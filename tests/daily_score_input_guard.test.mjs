import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../daily-score/daily-score.js",import.meta.url),"utf8");
const extract=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const controlSrc=extract("function requiresLegacyForInput(","E(\"login\").onclick");
const apiSrc=extract("function isFreshAuthFailure(","async function readOld(");
const submitSrc=extract('E("form").onsubmit','E("retry").onclick');
function fixture(){
 const els=new Map(), E=id=>{if(!els.has(id))els.set(id,{value:"",hidden:false,disabled:false,readOnly:false,textContent:"",setCustomValidity(){},reportValidity(){}});return els.get(id)};
 const person={uid:"fixture"},fresh={currentUser:person},legacy={currentUser:null},sharedLegacy={currentUser:null};
 E("day").value="2027-01-01";E("writer").value="koma";E("note").value="fixture";E("category").value="work";
 const customPoints=E("custom-points"), pointsButtons=[{}];let resolveRecords,fail=null,performed=null;
 const records=()=>new Promise(resolve=>resolveRecords=resolve);
 const scope={E,customPoints,pointsButtons,fresh,legacy,sharedLegacy,endpoint:"fixture",provider(){},matchingOldAuth:()=>null,customScore:()=>null,newer:async()=>({token:"fixture"}),req:async()=>{if(fail)throw fail;return {};},records,readOld:async()=>null,readOldPoints:()=>null,window:{confirm:()=>true},crypto:{randomUUID:()=>"fixture"},assertPendingOwner(uid){assert.equal(uid,"fixture")},linkText:()=>"fixture",show:async()=>{},RequestError:Error};
 const args=Object.keys(scope);
 const helper=new Function(...args,"capture",`let busy=false,pending=null,challenge=null,score=null,legacyNeedsLogin=false,freshNeedsLogin=false,editing=null;${controlSrc}\n${apiSrc}\nasync function perform(){capture(pending)}\n${submitSrc}\nreturn {controls,newApi,setBusy(v){busy=v;controls()},setPending(v){pending=v;controls()},flag:()=>freshNeedsLogin,pending:()=>pending}`);
 return {...helper(...Object.values(scope),p=>performed=p),E,person,fresh,pointsButtons, failWith(e){fail=e},resolveRecords:()=>resolveRecords([]),performed:()=>performed};
}
test("保存中と部分保存の再試行待ちでは日付・記録者・分類・本文も保護する",()=>{
 const f=fixture();f.controls();assert.equal(f.E("note").readOnly,false);
 for(const lock of ["busy","pending"]){lock==="busy"?f.setBusy(true):f.setPending({oldNeeded:false});for(const id of ["day","writer","category","custom-points","save"])assert.equal(f.E(id).disabled,true,id);assert.equal(f.E("note").readOnly,true);assert.equal(f.pointsButtons[0].disabled,true);lock==="busy"?f.setBusy(false):f.setPending(null);}
 assert.equal(f.E("note").readOnly,false);assert.equal(f.E("category").disabled,false);
});
test("認証拒否だけ再ログインを案内し、通信不良では余計なログインを出さない",async()=>{
 const f=fixture();f.controls();assert.equal(f.E("login").hidden,true);
 f.failWith({status:503,code:"unverified_response"});await assert.rejects(f.newApi({}));f.controls();assert.equal(f.E("login").hidden,true);
 f.failWith({status:403,code:"forbidden"});await assert.rejects(f.newApi({}));f.controls();assert.equal(f.flag(),true);assert.equal(f.E("login").hidden,false);assert.match(f.E("login").textContent,/再ログイン/);assert.equal(f.E("note").value,"fixture");
 f.failWith(null);await f.newApi({});f.controls();assert.equal(f.E("login").hidden,true);
});
test("非同期読取中に欄が変わっても、日付・分類・本文の保存値が混ざらない",async()=>{
 const f=fixture();const ongoing=f.E("form").onsubmit({preventDefault(){}});assert.equal(f.E("category").disabled,true);assert.equal(f.E("note").readOnly,true);
 f.E("category").value="private";f.E("day").value="2027-01-02";f.E("note").value="changed";
 f.resolveRecords();await ongoing;
 const p=f.performed();assert.equal(p.record.category,"work");assert.equal(p.record.date,"2027-01-01");assert.equal(p.record.note,"fixture");assert.equal(p.record.writer,"koma");assert.equal(p.ownerUid,"fixture");
 assert.equal(f.E("note").readOnly,true);
});
