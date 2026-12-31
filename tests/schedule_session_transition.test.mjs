import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../schedule/schedule.js",import.meta.url),"utf8");
const fn=src.slice(src.indexOf("async function finishSave("),src.indexOf("for(const assignee of Object.keys(names))E(assignee).onclick"));
function fixture({fail=false,shift=false,signed=true,generation=2}={}){
 const events=[],status={textContent:""},fresh={currentUser:signed?{uid:"fixture"}:null};
 const build=new Function("events","status","fresh","fail","shift","signed","generation",fn+`
 let busy=true,picked="2027-01-01",dataset={},refreshNeeded=false;
 function E(){return status}
 function display(){events.push("display")}
 function controls(){events.push("controls")}
 async function loadList(epoch){events.push("read:"+epoch);if(shift)generation++;if(fail)throw Error("fixture")}
 return {finishSave,state:()=>({busy,picked,dataset,refreshNeeded,generation})};
 `);
 return {...build(events,status,fresh,fail,shift,signed,generation),events,status};
}
test("同じ認証なら一覧を余分に読まず操作解除",async()=>{const f=fixture();await f.finishSave(2);assert.equal(f.state().busy,false);assert.deepEqual(f.events,["controls"]);assert.ok(f.state().dataset);});
test("別画面でログアウト：再送も読取もせず操作解除",async()=>{const f=fixture({signed:false});await f.finishSave(1);assert.equal(f.state().busy,false);assert.equal(f.state().picked,null);assert.equal(f.state().dataset,null);assert.deepEqual(f.events,["display","controls"]);assert.match(f.status.textContent,/再送はしていません/);});
test("再認証済み：今の一覧を1回だけ読む",async()=>{const f=fixture();await f.finishSave(1);assert.deepEqual(f.events,["display","read:2","controls"]);assert.equal(f.state().busy,false);assert.equal(f.state().refreshNeeded,false);assert.match(f.status.textContent,/最新の一覧/);});
test("読取失敗：ロックを解除し再ログインを案内",async()=>{const f=fixture({fail:true});await f.finishSave(1);assert.equal(f.state().busy,false);assert.equal(f.state().refreshNeeded,true);assert.match(f.status.textContent,/読み直し/);});
test("読取中に再度認証変更：古い案内を出さない",async()=>{const f=fixture({shift:true});await f.finishSave(1);assert.equal(f.state().busy,false);assert.equal(f.state().generation,3);assert.equal(f.status.textContent,"");});
test("保存処理から必ず解除し、共用後もTOTP検査と再送防止を維持",()=>{assert.match(src,/finally\{await finishSave\(epoch\)\}/);assert.match(src,/"a2-daily-score"\),settings/);assert.match(src,/sign_in_second_factor!=="totp"/);assert.match(src,/recent_auth_required/);assert.doesNotMatch(fn,/schedule-add|newApi|fetch\(/);assert.match(src,/dataset=null;picked=null;signed=!!user/);});
