import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const daily=read("daily-score/daily-score.js"),schedule=read("schedule/schedule.js");
const config=s=>({api:s.match(/apiKey:\s*"([^"]+)"/)?.[1],app:s.match(/appId:\s*"([^"]+)"/)?.[1],name:s.match(/\},"([^"]+)"\),settings\)/)?.[1],project:s.match(/projectId:\s*"([^"]+)"/)?.[1]});
test("本人認証は日々・予定・タスク一覧だけ共用、旧記録は専用枠とa1の既存枠",()=>{
 const a=config(daily),b=config(schedule);
 assert.ok(a.api&&a.app&&a.project);assert.deepEqual(a,b);assert.equal(a.name,"a2-daily-score");
 assert.match(daily,/"a2-daily-score-legacy"\),settings/);assert.match(daily,/getAuth\(initializeApp\(oldConfig\)\)/);assert.match(daily,/ab01-9f35a/);
 const task=read("tasks/auth.js");assert.match(task,/"a2-daily-score"\)/);
 const tc=config(task.replace(/}, "a2-daily-score"\);/,'}, "a2-daily-score"),settings)'));assert.equal(tc.api,a.api);assert.equal(tc.app,a.app);assert.equal(tc.project,a.project);
 for(const p of ["se/auth.js","csv/owner.mjs"])assert.doesNotMatch(read(p),/"a2-daily-score"/);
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
 assert.match(read("daily-score/index.html"),/ログアウト（日々記録・予定・タスク一覧・旧専用）/);
 assert.match(read("schedule/index.html"),/本人ログアウト（日々記録・予定・タスク一覧）/);
});

function oldHarness(){
  class RequestError extends Error{constructor(status,code){super(code);this.status=status}}
  const fresh={currentUser:null},legacy={currentUser:null},sharedLegacy={currentUser:null};
  const code=daily.slice(daily.indexOf("function matchingOldAuth(){"),daily.indexOf("async function newApi(p){"));
  const make=new Function("fresh","legacy","sharedLegacy","RequestError","let legacyNeedsLogin=false;"+code+";return {matchingOldAuth,legacyToken,needsLogin:()=>legacyNeedsLogin};");
  return {fresh,legacy,sharedLegacy,...make(fresh,legacy,sharedLegacy,RequestError)};
}
const fictUser=(uid,email="owner@example.invalid",provider="google.com")=>({uid,emailVerified:true,email,getIdTokenResult:async()=>({token:uid,claims:{firebase:{sign_in_provider:provider}}})});
test("a1ログインが一致すれば旧専用の再ログインは不要",async()=>{
  const h=oldHarness();h.fresh.currentUser=fictUser("new");h.sharedLegacy.currentUser=fictUser("old-a1");
  assert.equal(h.matchingOldAuth(),h.sharedLegacy);assert.equal(await h.legacyToken("old-a1"),"old-a1");assert.equal(h.needsLogin(),false);
});
test("専用ログインがあれば従来の枠を優先",async()=>{
  const h=oldHarness();h.fresh.currentUser=fictUser("new");h.sharedLegacy.currentUser=fictUser("old-a1");h.legacy.currentUser=fictUser("old-specific");
  assert.equal(h.matchingOldAuth(),h.legacy);assert.equal(await h.legacyToken("old-specific"),"old-specific");
});
test("別人・メール未確認・新側未認証・旧UID不一致は拒否",async()=>{
  const h=oldHarness();h.sharedLegacy.currentUser=fictUser("old-a1");
  await assert.rejects(h.legacyToken(),e=>e.status===403);
  h.fresh.currentUser=fictUser("new","other@example.invalid");assert.equal(h.matchingOldAuth(),null);
  await assert.rejects(h.legacyToken(),e=>e.status===403);
  h.fresh.currentUser=fictUser("new");h.sharedLegacy.currentUser.emailVerified=false;
  await assert.rejects(h.legacyToken(),e=>e.status===403);
  h.sharedLegacy.currentUser=fictUser("old-a1");await assert.rejects(h.legacyToken("different"),e=>e.status===403);
});
test("Google以外、トークン取得失敗、途中ログアウト、旧枠切替を拒否",async()=>{
  for(const scenario of ["provider","failed","fresh-out","old-out","switch"]){
    const h=oldHarness();h.fresh.currentUser=fictUser("new");h.sharedLegacy.currentUser=fictUser("old-a1","owner@example.invalid",scenario==="provider"?"password":"google.com");
    if(scenario!=="provider")h.sharedLegacy.currentUser.getIdTokenResult=async()=>{
      if(scenario==="failed")throw Error("expired");
      if(scenario==="fresh-out")h.fresh.currentUser=null;
      if(scenario==="old-out")h.sharedLegacy.currentUser=null;
      if(scenario==="switch")h.legacy.currentUser=fictUser("other-old-uid");
      return {token:"fiction",claims:{firebase:{sign_in_provider:"google.com"}}};
    };
    await assert.rejects(h.legacyToken(),e=>e.status===403);assert.equal(h.needsLogin(),true);
  }
});
test("a1共用枠のログイン・ログアウトを勝手に操作しない。保存は初回の旧UIDに固定",()=>{
  assert.doesNotMatch(daily,/sign(?:InWithPopup|Out)\(sharedLegacy/);
  assert.match(daily,/onAuthStateChanged\(sharedLegacy,controls\)/);
  assert.match(daily,/readOld\(day,oldUid\)/);assert.match(daily,/readOld\(p.record.date,p.oldUid\)/);
  assert.match(daily,/legacyToken\(p.oldUid\),\{method:"PATCH"/);
  assert.match(daily,/pending=\{ownerUid,oldNeeded,oldUid,/);
});

test("旧ログインは本人点数または旧保存が未完の再試行だけで必要",()=>{
  const code=daily.slice(daily.indexOf("function requiresLegacyForInput("),daily.indexOf("function controls(){"));
  const needs=new Function(code+";return requiresLegacyForInput;")();
  for(const p of [0,75,85,120])assert.equal(needs("owner",p,null),true);
  for(const p of [null,NaN,undefined])assert.equal(needs("owner",p,null),false);
  for(const writer of ["koma","suma"])assert.equal(needs(writer,85,null),false);
  assert.equal(needs("owner",null,{oldNeeded:true,oldDone:false}),true);
  assert.equal(needs("owner",85,{oldNeeded:true,oldDone:true}),false);
  assert.equal(needs("owner",85,{oldNeeded:false,oldDone:false}),false);
});
test("旧ログインをフォームの保存前に表示する。フォームを誤送信しない",()=>{
  const html=read("daily-score/index.html");
  const start=html.indexOf('<form id="form">'),login=html.indexOf('id="legacy-login"'),save=html.indexOf('id="save"');
  assert.ok(start<login&&login<save);
  assert.match(html,/<button type="button" id="legacy-login" hidden>/);
  assert.match(daily,/E\("legacy-login"\)\.hidden=!signed\|\|!oldNeeded/);
  assert.match(daily,/E\("writer"\)\.addEventListener\("change",controls\)/);
});
test("旧認証が必要なのに未ログインなら月履歴の先行読取もしない。競合・UID固定は維持",()=>{
  const code=daily.slice(daily.indexOf('E("form").onsubmit'),daily.indexOf('E("retry").onclick'));
  assert.ok(code.indexOf('if(oldNeeded&&!oldUid)')<code.indexOf('await records('));
  assert.ok(code.indexOf('current?.requestId!==editing.requestId')<code.indexOf('await readOld(day,oldUid)'));
  assert.match(code,/pending=\{ownerUid,oldNeeded,oldUid,/);
});
