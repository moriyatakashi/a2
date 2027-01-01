import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../schedule/schedule.js",import.meta.url),"utf8");
const html=readFileSync(new URL("../schedule/index.html",import.meta.url),"utf8");
const fn=src.slice(src.indexOf("function restoreChoice("),src.indexOf("function controls(){"));
const resume=new Function(fn+";return restoreChoice")();
const date="2027-02-07",user={uid:"fixture"},choice={uid:"fixture",date},data={candidates:[{date,available:true}],requests:[]};
test("同じ本人かつまだ依頼可能な日だけ復元",()=>{
 assert.equal(resume(choice,user,data),date);
 for(const [c,u,d] of [[choice,{uid:"other"},data],[choice,null,data],[null,user,data],[choice,user,{...data,requests:[{date}]}],[choice,user,{...data,candidates:[{date,available:false}]}]])assert.equal(resume(c,u,d),null);
});
const callback=src.slice(src.indexOf("onAuthStateChanged(fresh,async user=>"),src.lastIndexOf("controls();"));
function fixture({fail=false}={}){
 const vals={status:{textContent:""}},events=[],fresh={};
 const E=id=>vals[id]??={};
 const make=new Function("E","fresh","events","initial","data","fail",fn+"\n"+callback+`
 let generation=0,dataset=null,picked=null,signed=true,refreshNeeded=true,resumeChoice=initial,reconcileNeeded=false;
 let authCallback;
 function onAuthStateChanged(a,cb){authCallback=cb}
 function display(){events.push("display")}
 function controls(){events.push("controls")}
 async function loadList(){events.push("read");if(fail)throw Error("fixture");dataset=data}
 function message(){return "error"}
 return {authCallback,read:()=>({picked,resumeChoice,refreshNeeded})};
 `.replace("let authCallback;","var authCallback;"));
 // Callback registration runs before the lexical declarations, but only the mock assignment is immediate.
 return {...make(E,fresh,events,choice,data,fail),events,vals};
}
test("ログアウト経由の再認証でも、同じ本人に限り選んだ日を復元し、自動再送しない",async()=>{
 const f=fixture();await f.authCallback(null);assert.deepEqual(f.read().resumeChoice,choice);await f.authCallback(user);
 assert.equal(f.read().picked,date);assert.equal(f.read().resumeChoice,null);assert.equal(f.read().refreshNeeded,false);assert.match(f.vals.status.textContent,/担当を選んで/);assert.equal(f.events.filter(e=>e==="read").length,1);
 assert.doesNotMatch(callback,/schedule-add|runTransaction/);
});
test("別アカウントでは復元せず、明示ログアウトで保持データを消す",async()=>{
 const f=fixture();await f.authCallback({uid:"other"});assert.equal(f.read().picked,null);assert.equal(f.read().resumeChoice,null);
 assert.match(src,/E\("logout"\)\.onclick=async\(\)=>\{\s*busy=true;generation\+\+;challenge=null;dataset=null;picked=null;resumeChoice=null/);
});
test("保存中の選択を固定し、手元の再ログインボタンと結果を表示",()=>{
 assert.match(src,/radio\.disabled=busy\|\|!dataset\|\|dataset\.requests/);
 assert.match(src,/if\(!busy&&radio\.checked\)/);
 assert.match(src,/picked\?\.slice\(0,7\)===month/);
 assert.match(src,/E\("relogin"\)\.onclick=E\("login"\)\.onclick/);
 assert.match(html,/id="relogin" hidden/);assert.match(html,/id="input-status" aria-hidden="true"/);
});
