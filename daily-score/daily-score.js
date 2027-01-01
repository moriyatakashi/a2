import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth, initializeAuth, browserPopupRedirectResolver, browserLocalPersistence, GoogleAuthProvider,
  signInWithPopup, getMultiFactorResolver, TotpMultiFactorGenerator, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
const settings={persistence:browserLocalPersistence,popupRedirectResolver:browserPopupRedirectResolver};
const fresh=initializeAuth(initializeApp({
  apiKey: "AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain: "sawa-roreki.firebaseapp.com",
  projectId: "sawa-roreki",
  appId: "1:745419768759:web:cc63690386424c42cd1e32"
},"a2-daily-score"),settings);
const oldConfig={
  apiKey: "AIzaSyDuPw8nMuFWx8ghV5ZeBGETeiNII3uk4l8",
  authDomain: "ab01-9f35a.firebaseapp.com",
  projectId: "ab01-9f35a",
  storageBucket: "ab01-9f35a.firebasestorage.app",
  messagingSenderId: "502154862201",
  appId: "1:502154862201:web:4ca0c72225af6bd0147ea8",
};
// a1の既存Googleログインだけ読み合わせる。a2旧専用の保存枠はこれまで通り維持。
const legacy=initializeAuth(initializeApp(oldConfig,"a2-daily-score-legacy"),settings);
const sharedLegacy=getAuth(initializeApp(oldConfig));
const E=id=>document.getElementById(id);
const pointsButtons=[...document.querySelectorAll("[data-points]")];
const localDay=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Tokyo"}).format(new Date());
E("day").value=localDay;E("month").value=localDay.slice(0,7);
let score=null,pending=null,busy=false,challenge=null,epoch=0,editing=null,legacyNeedsLogin=false,freshNeedsLogin=false;
const customPoints=E("custom-points");
function customScore(text){
  const value=text.trim();
  if(value==="")return null;
  return /^[0-9]{1,3}$/.test(value)&&Number(value)<=120?Number(value):NaN;
}
const writerName={owner:"本人",koma:"こま（代理）",suma:"すま（代理）"};
const categoryName={private:"プライベート",work:"仕事",other:"その他"};
const endpoint="https://asia-northeast2-sawa-roreki.cloudfunctions.net/sawa-owner-csv";
const oldBase="https://firestore.googleapis.com/v1/projects/ab01-9f35a/databases/(default)/documents/scores/";
class RequestError extends Error {constructor(status,code){super(code);this.status=status;this.code=code}}
async function req(url,token,options={},acceptMissing=false){
  const r=await fetch(url,{...options,credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),
    headers:{Authorization:"Bearer "+token,...(options.body?{"Content-Type":"application/json"}:{})}});
  if(acceptMissing&&r.status===404)return null;
  let body;try{body=await r.json()}catch{throw new RequestError(r.status,"unverified_response")}
  if(!r.ok)throw new RequestError(r.status,body?.error);
  return body;
}
function provider(){const p=new GoogleAuthProvider();p.setCustomParameters({prompt:"select_account"});return p}
async function newer(){
  const u=fresh.currentUser;
  if(!u)throw new RequestError(401,"login");
  const t=await u.getIdTokenResult(), c=t.claims;
  if(fresh.currentUser!==u || c.firebase?.sign_in_provider!=="google.com" ||
     c.firebase?.sign_in_second_factor!=="totp")throw new RequestError(403,"login");
  return {user:u,token:t.token};
}
function matchingOldAuth(){
  const n=fresh.currentUser;
  if(!n?.emailVerified||!n.email)return null;
  return [legacy,sharedLegacy].find(a=>{
    const o=a.currentUser;
    return o?.emailVerified&&o.email===n.email&&typeof o.uid==="string"&&!!o.uid;
  })??null;
}
async function legacyToken(expectedUid=null){
  const n=fresh.currentUser,a=matchingOldAuth(),o=a?.currentUser;
  try{
    if(!n||!o||(expectedUid!==null&&o.uid!==expectedUid))throw new RequestError(403,"legacy_login");
    const t=await o.getIdTokenResult();
    if(fresh.currentUser!==n||a.currentUser!==o||matchingOldAuth()!==a||t.claims.firebase?.sign_in_provider!=="google.com")
      throw new RequestError(403,"legacy_login");
    legacyNeedsLogin=false;
    return t.token;
  }catch(e){legacyNeedsLogin=true;throw new RequestError(403,"legacy_login");}
}
function isFreshAuthFailure(e){
  return e.status===401||["login","recent_auth_required","forbidden","auth/user-token-expired","auth/user-disabled","auth/invalid-user-token"].includes(e.code);
}
async function newApi(p){
  const startingUser=fresh.currentUser;
  try{
    const {token}=await newer();
    const result=await req(endpoint,token,{method:"POST",body:JSON.stringify(p)});
    if(fresh.currentUser===startingUser)freshNeedsLogin=false;
    return result;
  }catch(e){
    if(fresh.currentUser===startingUser&&isFreshAuthFailure(e))freshNeedsLogin=true;
    throw e;
  }
}
async function readOld(day,expectedUid=null){
  const q=new URLSearchParams({"mask.fieldPaths":"score"});
  return req(oldBase+day+"?"+q,await legacyToken(expectedUid),{},true);
}
function readOldPoints(doc){
  const f=doc?.fields?.score;
  if(!f)return null;
  return Number(f.integerValue??f.doubleValue);
}
async function writeOld(p){
  const current=await readOld(p.record.date,p.oldUid);
  if(readOldPoints(current)===p.record.points)return;
  if((current?.updateTime??null)!==p.oldTime)throw new RequestError(409,"old_changed");
  const q=new URLSearchParams({"updateMask.fieldPaths":"score"});
  if(p.oldTime)q.set("currentDocument.updateTime",p.oldTime);else q.set("currentDocument.exists","false");
  await req(oldBase+p.record.date+"?"+q,await legacyToken(p.oldUid),{method:"PATCH",body:JSON.stringify({fields:{score:{integerValue:String(p.record.points)}}})});
}
function linkText(e){if(e.code==="recent_auth_required")return "新の保存には6桁での再ログインが必要です。";
  if(e.code==="legacy_login")return "旧の日々記録に同じGoogleアカウントでログインしてください。";
  if(e.status===409||e.code==="old_changed")return "別の入力で更新されました。読み直して確認してください。";
  return "通信または認証を確認してください。";}
function requiresLegacyForInput(writer,points,pending){
  return pending ? pending.oldNeeded===true&&!pending.oldDone : writer==="owner"&&Number.isInteger(points);
}
function controls(){
  const signed=!!fresh.currentUser;
  E("login").hidden=signed&&!pending&&!freshNeedsLogin;
  E("login").textContent=signed?"Google と6桁で再ログイン":"Google と6桁でログイン";
  E("login").disabled=busy||!!challenge; E("mfa").hidden=!challenge;
  const oldAuth=matchingOldAuth();
  const typed=customScore(customPoints.value),points=typed===null?score:typed;
  const oldNeeded=requiresLegacyForInput(E("writer").value,points,pending);
  E("legacy-help").hidden=!signed||!oldNeeded;
  E("legacy-login").hidden=!signed||!oldNeeded||(!legacyNeedsLogin&&!!oldAuth);E("legacy-login").disabled=busy;
  E("legacy-session").hidden=!signed||!oldNeeded||!oldAuth||legacyNeedsLogin;
  E("legacy-session").textContent=oldAuth===sharedLegacy?"旧記録：a1のログインを利用（保存時に確認）":"旧記録：専用ログイン済み（保存時に確認）";
  E("logout").hidden=!signed&&!legacy.currentUser;E("logout").disabled=busy;
  E("retry").hidden=!pending;E("retry").disabled=busy;
  E("discard").hidden=!pending;E("discard").disabled=busy;E("save").disabled=busy||!!pending;
  const locked=busy||!!pending;
  customPoints.disabled=locked;
  for(const id of ["day","writer","category"])E(id).disabled=locked;
  E("note").readOnly=locked;
  for(const b of pointsButtons)b.disabled=busy||!!pending;
}
E("login").onclick=async()=>{
  if(busy)return;busy=true;controls();
  try{if(fresh.currentUser)await signOut(fresh);await signInWithPopup(fresh,provider());}
  catch(e){if(e.code==="auth/multi-factor-auth-required"){
    const m=getMultiFactorResolver(fresh,e);
    const hint=m.hints.find(x=>x.factorId===TotpMultiFactorGenerator.FACTOR_ID);
    if(hint){challenge={m,hint};E("status").textContent="認証アプリの6桁を入力してください。";}
  }if(!challenge)E("status").textContent="ログインを完了できませんでした。";}
  finally{busy=false;controls();if(challenge)E("code").focus();}
};
E("mfa").onsubmit=async e=>{
  e.preventDefault();if(busy||!challenge||!/^\d{6}$/.test(E("code").value))return;
  busy=true;const {m,hint}=challenge;const code=E("code").value;E("code").value="";controls();
  try{await m.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid,code));challenge=null;}
  catch{E("status").textContent="6桁を確認できませんでした。";}
  finally{busy=false;controls();}
};
E("code").addEventListener("input",()=>{if(/^\d{6}$/.test(E("code").value)) E("mfa").requestSubmit()});
E("legacy-login").onclick=async()=>{
  if(busy)return;busy=true;controls();try{
    await signInWithPopup(legacy,provider());await legacyToken();E("status").textContent="旧のログインを確認しました。";
  }catch(e){await signOut(legacy);E("status").textContent=linkText(e);}finally{busy=false;controls();}
};
E("logout").onclick=async()=>{
  busy=true;epoch++;pending=null;challenge=null;legacyNeedsLogin=false;freshNeedsLogin=false;E("note").value="";E("code").value="";
  score=null;editing=null;customPoints.value="";customPoints.setCustomValidity("");renderScores();
  E("result").textContent="";E("records").replaceChildren();E("content").hidden=true;E("history").hidden=true;controls();
  try{await Promise.all([signOut(fresh),signOut(legacy)]);}finally{busy=false;controls();}
};
async function records(month){return (await newApi({action:"hibi-list",month})).records;}
async function show({saved=false}={}){
  const gen=++epoch, month=E("month").value;
  E("records").replaceChildren();E("content").hidden=true;E("history").hidden=true;
  if(!fresh.currentUser)return;
  try{
    const list=await records(month);
    if(gen!==epoch)return;
    for(const r of list.slice().sort((a,b)=>b.date.localeCompare(a.date))){
      const li=document.createElement("li"),t=document.createElement("strong"),p=document.createElement("p");
      t.textContent=[r.date,r.points==null?"":r.points+"点",categoryName[r.category],writerName[r.writer]].filter(Boolean).join(" ｜ ");
      p.textContent=r.note;
      const edit=document.createElement("button");edit.type="button";edit.className="quiet";edit.textContent="この記録を編集";
      edit.addEventListener("click",()=>loadRecord(r));li.append(t,p,edit);E("records").append(li);
    }
    E("history-status").textContent=list.length?list.length+"件":"この月はまだ記録がありません";
    E("content").hidden=false;E("history").hidden=false;E("status").textContent="";
  }catch(e){if(gen===epoch)E("status").textContent=saved?"記録は保存済みです。月の一覧を読み直せませんでした。通信または認証を確認してください。":linkText(e); }
  finally{if(gen===epoch)controls();}
}
function loadRecord(r){
  if(busy||pending)return;
  if((score!==null||customPoints.value.trim()||E("note").value.trim()||E("category").value||E("writer").value!=="owner")&&
      !window.confirm("入力中の内容を、この記録に置き換えますか？"))return;
  E("day").value=r.date;
  E("writer").value=r.writer;
  E("category").value=r.category;
  E("note").value=r.note;
  const preset=pointsButtons.some(b=>Number(b.dataset.points)===r.points);
  score=preset?r.points:null;
  customPoints.value=r.points===null||preset?"":String(r.points);
  customPoints.setCustomValidity("");
  renderScores();
  E("details").open=!!(r.note||r.category);
  editing={date:r.date,requestId:r.requestId};
  E("result").textContent="既存の記録を読み込みました。変更してから記録してください。";
  controls();
  E("form").scrollIntoView({block:"start"});
}
E("day").addEventListener("change",()=>{editing=null;});
E("writer").addEventListener("change",controls);
function renderScores(){
  for(const k of pointsButtons)k.setAttribute("aria-pressed",String(Number(k.dataset.points)===score));
}
customPoints.oninput=()=>{
  score=null;
  renderScores();
  customPoints.setCustomValidity("");
  controls();
};
for(const b of pointsButtons)b.onclick=()=>{
  if(busy||pending)return;
  const p=Number(b.dataset.points);score=score===p?null:p;
  customPoints.value="";customPoints.setCustomValidity("");
  renderScores();
  if(score!==null&&score!==85)E("details").open=true;
  controls();
};
function assertPendingOwner(uid){
  if(typeof uid!=="string"||!uid||fresh.currentUser?.uid!==uid)throw new RequestError(403,"login");
}
async function perform(){
  const p=pending;if(!p)return;
  try{
    assertPendingOwner(p.ownerUid);
    if(!p.newDone){
      const saved=await newApi(p.record);
      if(saved.record?.requestId!==p.record.requestId)throw new RequestError(503,"unverified_response");
      p.newDone=true;
    }
    if(p.oldNeeded&&!p.oldDone){assertPendingOwner(p.ownerUid);await writeOld(p);p.oldDone=true;}
    E("result").textContent="新：保存済み ／ 旧："+(p.oldNeeded?"保存済み":"対象外");
    pending=null;editing=null;
    E("note").value="";E("category").value="";score=null;customPoints.value="";customPoints.setCustomValidity("");renderScores();
    E("month").value=p.record.date.slice(0,7);await show({saved:true});
  }catch(e){
    E("result").textContent=(p.newDone?"新：保存済み ／ 旧：未確認。":"新：未確認 ／ 旧：書き込みなし。")+linkText(e);
  }
}
E("form").onsubmit=async e=>{
  e.preventDefault();if(busy||pending)return;
  const day=E("day").value, who=E("writer").value, note=E("note").value.trim(),category=E("category").value;
  const typed=customScore(customPoints.value),points=typed===null?score:typed;
  if(Number.isNaN(points)){
    customPoints.setCustomValidity("0〜120の整数を入力してください。");
    customPoints.reportValidity();return;
  }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||(points===null&&!note))return;
  busy=true;controls();try{
    const ownerUid=fresh.currentUser?.uid;
    assertPendingOwner(ownerUid);
    const oldNeeded=requiresLegacyForInput(who,points,null);
    const oldUid=oldNeeded?matchingOldAuth()?.currentUser?.uid:null;
    if(oldNeeded&&!oldUid){legacyNeedsLogin=true;throw new RequestError(403,"legacy_login");}
    const list=await records(day.slice(0,7)), current=list.find(r=>r.date===day);
    if(editing?.date===day&&current?.requestId!==editing.requestId){
      E("result").textContent="別の入力で更新されました。月の記録からもう一度読み込んでください。";
      await show();return;
    }
    const previous=oldNeeded?await readOld(day,oldUid):null;
    const previousPoints=readOldPoints(previous);
    const removed=[current?.note&&!note?"出来事":"",current?.points!=null&&points===null?"点数":""].filter(Boolean);
    const warning=removed.length?"（新の日々記録から現在の"+removed.join("・")+"が消えます）":"";
    if((current||(previousPoints!==null&&previousPoints!==points))&&!window.confirm(day+" の既存の記録を更新しますか？"+warning))return;
    assertPendingOwner(ownerUid);
    pending={ownerUid,oldNeeded,oldUid,oldTime:previous?.updateTime??null,record:{action:"hibi-save",date:day,points,
      category,note,writer:who,requestId:crypto.randomUUID(),expected:current?.requestId??null}};
    await perform();
  }catch(e){E("result").textContent="書き込みは開始していません。"+linkText(e);}
  finally{busy=false;controls();}
};
E("retry").onclick=async()=>{if(busy||!pending)return;busy=true;controls();try{await perform();}finally{busy=false;controls();}};
E("discard").onclick=async()=>{pending=null;E("result").textContent="再試行を中止しました。済んだ保存は取り消していません。";controls();await show()};
E("month").onchange=show;
onAuthStateChanged(fresh,()=>{controls();void show()});
onAuthStateChanged(legacy,controls);
onAuthStateChanged(sharedLegacy,controls);
controls();
