import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const src=readFileSync(new URL("../csv/owner.mjs",import.meta.url),"utf8");
const html=readFileSync(new URL("../csv/index.html",import.meta.url),"utf8");
const extract=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const pure=extract("function recentOwnerToken(","async function finishRecent(");
const now=Date.parse("2027-01-01T00:00:00Z"), good={claims:{sub:"owner",email_verified:true,auth_time:now/1000-5,firebase:{sign_in_provider:"google.com",sign_in_second_factor:"totp"}},expirationTime:new Date(now+3600000).toISOString()};
test("再認証の結果は同じ本人・Google/TOTP・有効期限・5分以内をすべて必要とする",()=>{
 const f=new Function(pure+";return recentOwnerToken;")();
 assert.equal(f(good,"owner",now),true);
 for(const v of [{...good,claims:{...good.claims,sub:"other"}},{...good,claims:{...good.claims,email_verified:false}},{...good,claims:{...good.claims,auth_time:now/1000-301}},{...good,claims:{...good.claims,auth_time:now/1000+6}},{...good,claims:{...good.claims,firebase:{sign_in_provider:"google.com"}}},{...good,expirationTime:new Date(now).toISOString()}]) assert.equal(f(v,"owner",now),false);
});
function fixture({popupDirect=false,tokenGood=true}={}){
 const fields=new Map(),el=id=>{if(!fields.has(id))fields.set(id,{value:"",hidden:false,disabled:false,focus(){}});return fields.get(id)};
 el("csv-paste").value="fixture,draft";el("table-id").value="fixture";const events=[];
 const user={uid:"owner",getIdTokenResult:async()=>({ ...good, claims:{...good.claims,auth_time:Math.floor(Date.now()/1000)-5,sub:tokenGood?"owner":"other"},expirationTime:new Date(Date.now()+3600000).toISOString()})},auth={currentUser:user};
 const scope={el,auth,provider:{},code:el("code"),factor:el("factor"),controls(){},say:s=>events.push(s),clear:()=>{events.push("clear");el("csv-paste").value=""},clearPlan:()=>events.push("clearPlan"),refresh:async()=>events.push("refresh"),reauthenticateWithPopup:async()=>{events.push("reauth");if(!popupDirect)throw {code:"auth/multi-factor-auth-required"}},getMultiFactorResolver:()=>({hints:[{factorId:"totp",uid:"hint"}],resolveSignIn:async()=>({user})}),TotpMultiFactorGenerator:{FACTOR_ID:"totp",assertionForSignIn:()=>({})}};
 const names=Object.keys(scope);
 const h=new Function(...names,"let active=true,epoch=1,reauthNeeded=true,busy=false,authBusy=false,challenge=null;"+extract("function recentOwnerToken(","start.onclick =")+extract("factor.onsubmit =","el(\"cancel\").onclick")+";return {needed:()=>reauthNeeded,challenge:()=>challenge,shift(){epoch++}};")(...Object.values(scope));
 return {...h,el,auth,user,events};
}
test("明示再認証→6桁成功でも入力を消さず、再読込・自動送信をしない",async()=>{
 const f=fixture();await f.el("reauth").onclick();assert.ok(f.challenge()?.reauth);assert.equal(f.needed(),true);f.el("code").value="123456";await f.el("factor").onsubmit({preventDefault(){}});assert.equal(f.needed(),false);assert.equal(f.el("csv-paste").value,"fixture,draft");assert.equal(f.events.includes("refresh"),false);assert.equal(f.events.includes("clear"),false);assert.ok(f.events.includes("clearPlan"));
});
test("ポップアップだけで6桁が確認できない場合と別UIDのトークンは再認証完了にしない",async()=>{
 const a=fixture({popupDirect:true});await a.el("reauth").onclick();assert.equal(a.needed(),true);assert.equal(a.challenge(),null);assert.equal(a.el("csv-paste").value,"fixture,draft");
 const b=fixture({tokenGood:false});await b.el("reauth").onclick();b.el("code").value="123456";await b.el("factor").onsubmit({preventDefault(){}});assert.equal(b.needed(),true);assert.equal(b.el("csv-paste").value,"fixture,draft");
});
test("認証切替・画面の世代切替で古い入力を再開しない。従来の保存条件は維持",async()=>{
 const f=fixture();await f.el("reauth").onclick();f.shift();f.el("code").value="123456";await f.el("factor").onsubmit({preventDefault(){}});assert.equal(f.needed(),true);
 const a=fixture();await a.el("reauth").onclick();a.auth.currentUser={uid:"other"};a.el("code").value="123456";await a.el("factor").onsubmit({preventDefault(){}});assert.equal(a.needed(),true);assert.equal(a.el("csv-paste").value,"");
 assert.match(src,/if \(reauthNeeded\) return;\s*clearPlan\(\)/);assert.match(src,/if \(!plan \|\| reauthNeeded\) return/);
 assert.match(html,/id="reauth" type="button" hidden/);assert.doesNotMatch(extract("function recentOwnerToken(","start.onclick ="),/ownerCall\(|newApi\(|fetch\(/);
});
