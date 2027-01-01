import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../tasks/auth.js",import.meta.url),"utf8");
const code=src.slice(src.indexOf("function clearRows()"),src.indexOf('start.addEventListener("click"'));
function fixture({claims={auth_time:1,firebase:{sign_in_provider:"google.com",sign_in_second_factor:"totp"}},status=200,tokenError=null}={}){
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{textContent:"",hidden:false,disabled:false,value:"",querySelectorAll(){return []}});return nodes.get(id)};
 const events=[],user={getIdTokenResult:async()=>{if(tokenError)throw tokenError;return {claims,expirationTime:new Date(Date.now()+3600000).toISOString(),token:"fixture"}}},auth={currentUser:user};
 const scope={el,start:el("start"),logout:el("logout"),factor:el("factor"),code:el("code"),auth,taskTable:{clear(){events.push("clear")},show(){events.push("show")}},keepState:()=> "keep",clearTimeout(){},setTimeout(){},document:{hidden:false},ENDPOINT:"fixture",fetch:async()=>{events.push("fetch");return {status,ok:status===200,json:async()=>[{id:"fixture"}]}},parseTasks:x=>x,rowsFor:x=>x,detailsFor:x=>x,signOut:async()=>{events.push("signout");auth.currentUser=null}};
 const names=Object.keys(scope);
 const run=new Function(...names,"let generation=0,timer,challenge=null,busy=false,active=true,blockedUser=null,reading=false,leaving=false;"+code+";return {refresh,leave,blocked:()=>blockedUser};");
 return {...run(...Object.values(scope)),el,auth,user,events};
}
test("日々記録と同じ有効な本人TOTPセッションでタスク一覧を読む",async()=>{
 const f=fixture();await f.refresh();assert.ok(f.events.includes("fetch"));assert.ok(f.events.includes("show"));assert.equal(f.events.includes("signout"),false);
});
test("タスク一覧の認証拒否は共通ログインを勝手に切らない",async()=>{
 for(const options of [{claims:{firebase:{sign_in_provider:"google.com"}}},{status:403},{status:401},{tokenError:{code:"auth/user-token-expired"}}]){
  const f=fixture(options);await f.refresh();assert.equal(f.blocked(),f.user);assert.equal(f.auth.currentUser,f.user);assert.equal(f.events.includes("show"),false);assert.equal(f.events.includes("signout"),false);assert.equal(f.el("list").hidden,true);assert.equal(f.el("start").disabled,false);assert.match(f.el("start").textContent,/共通再ログイン/);
  const num=f.events.filter(x=>x==="fetch").length;await f.refresh();assert.equal(f.events.filter(x=>x==="fetch").length,num);
 }
});
test("本人が明示ログアウトを押す時だけ共通セッションを切る",async()=>{
 const f=fixture({status:403});await f.refresh();await f.leave();assert.equal(f.auth.currentUser,null);assert.equal(f.events.filter(x=>x==="signout").length,1);
 assert.match(src,/if \(auth.currentUser\) await signOut\(auth\);\s*blockedUser = null;\s*await signInWithPopup/);
});
