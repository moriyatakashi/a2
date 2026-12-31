import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const daily=read("daily-score/daily-score.js"),schedule=read("schedule/schedule.js");
const config=s=>({api:s.match(/apiKey:\s*"([^"]+)"/)?.[1],app:s.match(/appId:\s*"([^"]+)"/)?.[1],name:s.match(/\},"([^"]+)"\),settings\)/)?.[1],project:s.match(/projectId:\s*"([^"]+)"/)?.[1]});
test("本人認証だけ同じSDKの保存枠、旧記録は別名のまま",()=>{
 const a=config(daily),b=config(schedule);
 assert.ok(a.api&&a.app&&a.project);assert.deepEqual(a,b);assert.equal(a.name,"a2-daily-score");
 assert.match(daily,/"a2-daily-score-legacy"\),settings/);assert.match(daily,/ab01-9f35a/);
 for(const p of ["tasks/auth.js","se/auth.js","csv/owner.mjs"])assert.doesNotMatch(read(p),/"a2-daily-score"/);
});
for(const [label,source] of [["日々記録",daily],["予定",schedule]]){
 test(label+" Google/TOTP・認証切替を拒否する既存条件",async()=>{
  const code=source.slice(source.indexOf("async function newer(){"),source.indexOf("\n}",source.indexOf("async function newer(){"))+2);
  class RequestError extends Error{constructor(status,code){super(code);this.status=status}}
  const fresh={currentUser:null},f=new Function("fresh","RequestError",code+";return newer;")(fresh,RequestError);
  await assert.rejects(f(),e=>e.status===401);
  for(const firebase of [{sign_in_provider:"google.com"},{sign_in_provider:"password",sign_in_second_factor:"totp"}]){
   fresh.currentUser={getIdTokenResult:async()=>({token:"fiction",claims:{firebase}})};await assert.rejects(f(),e=>e.status===403);
  }
  const firebase={sign_in_provider:"google.com",sign_in_second_factor:"totp"};
  fresh.currentUser={getIdTokenResult:async()=>({token:"fiction",claims:{firebase}})};assert.equal((await f()).token,"fiction");
  fresh.currentUser={getIdTokenResult:async()=>{fresh.currentUser=null;return{token:"fiction",claims:{firebase}}}};await assert.rejects(f(),e=>e.status===403);
  assert.match(source,/recent_auth_required/);
 });
}
test("旧記録への二重保存は元の本人UID以外で続行しない",()=>{
 const code=daily.slice(daily.indexOf("function assertPendingOwner("),daily.indexOf("async function perform()"));
 class RequestError extends Error{constructor(status,code){super(code);this.status=status}}
 const fresh={currentUser:{uid:"fiction-a"}},f=new Function("fresh","RequestError",code+";return assertPendingOwner;")(fresh,RequestError);
 f("fiction-a");assert.throws(()=>f("fiction-b"),e=>e.status===403);assert.throws(()=>f(undefined),e=>e.status===403);
 fresh.currentUser=null;assert.throws(()=>f("fiction-a"),e=>e.status===403);
 const perform=daily.slice(daily.indexOf("async function perform()"),daily.indexOf('E("form").onsubmit'));
 assert.ok(perform.indexOf("assertPendingOwner(p.ownerUid)")<perform.indexOf("await newApi(p.record)"));
 assert.match(perform,/assertPendingOwner\(p.ownerUid\);await writeOld\(p\)/);
 assert.match(daily,/pending=\{ownerUid,/);
});
test("予定の再送防止・共用ログアウト案内を維持",()=>{
 assert.match(schedule,/finally\{await finishSave\(epoch\)\}/);
 assert.match(read("daily-score/index.html"),/ログアウト（日々記録・予定・旧記録）/);
 assert.match(read("schedule/index.html"),/本人ログアウト（日々記録・予定）/);
});
