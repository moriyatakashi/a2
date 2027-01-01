import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { initializeAuth, browserPopupRedirectResolver, browserLocalPersistence, GoogleAuthProvider,
  signInWithPopup, getMultiFactorResolver, TotpMultiFactorGenerator, signOut, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
const settings={persistence:browserLocalPersistence,popupRedirectResolver:browserPopupRedirectResolver};
const fresh=initializeAuth(initializeApp({
  apiKey: "AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain: "sawa-roreki.firebaseapp.com",
  projectId: "sawa-roreki",
  appId: "1:745419768759:web:cc63690386424c42cd1e32"
},"a2-daily-score"),settings);
const E=id=>document.getElementById(id);
const endpoint="https://asia-northeast2-sawa-roreki.cloudfunctions.net/sawa-owner-csv";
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
async function newApi(p){
  const {token}=await newer();
  return req(endpoint,token,{method:"POST",body:JSON.stringify(p)});
}
let busy=false, challenge=null, signed=false, refreshNeeded=false, generation=0, dataset=null, picked=null, resumeChoice=null, reconcileNeeded=false;
const names={koma:"こま",suma:"すま",either:"どちらでも"};
const time=new Intl.DateTimeFormat("ja-JP",{timeZone:"Asia/Tokyo",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"});
function part(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n}
function message(e){
 if(e.code==="recent_auth_required")return "保存には6桁での再ログインが必要です。";
 if(e.status===409)return "同じ日付の依頼がすでにあります。";
 return "スケジュールを確認できませんでした。";
}
function restoreChoice(choice,user,data){
 if(!choice||!user||choice.uid!==user.uid||!data)return null;
 return data.candidates.some(c=>c.date===choice.date&&c.available)&&!data.requests.some(r=>r.date===choice.date)?choice.date:null;
}
function controls(){
 E("login").hidden=signed&&!refreshNeeded;E("login").disabled=busy||!!challenge;
 E("logout").hidden=!signed;E("logout").disabled=busy;E("mfa").hidden=!challenge;
 E("reload-list").hidden=!signed||!reconcileNeeded;E("reload-list").disabled=busy||!!challenge;
 E("relogin").hidden=!signed||!refreshNeeded;E("relogin").disabled=busy||!!challenge;
 E("input-status").textContent=E("status").textContent;
 for(const radio of E("candidates").querySelectorAll('input[name="schedule-day"]'))radio.disabled=busy||!dataset||dataset.requests.some(r=>r.date===radio.value)||reconcileNeeded;
 for(const id of Object.keys(names))E(id).disabled=!dataset||!picked||busy||reconcileNeeded;
}
function display(){
 const cand=E("candidates"),queue=E("queue");cand.replaceChildren();queue.replaceChildren();
 if(!dataset){E("content").hidden=true;controls();return}
 E("content").hidden=false;
 const records=new Map(dataset.requests.map(r=>[r.date,r]));
 const groups=new Map();
 for(const c of dataset.candidates){
  if(!c.available)continue;
  const month=c.date.slice(0,7);
  if(!groups.has(month)){const d=part("details");d.className="month";d.open=groups.size===0||picked?.slice(0,7)===month;d.append(part("summary",month.slice(0,4)+"年"+Number(month.slice(5))+"月"));groups.set(month,d);cand.append(d)}
  const label=part("label");label.className="date";
  const radio=part("input");radio.type="radio";radio.name="schedule-day";radio.value=c.date;
  radio.checked=picked===c.date;radio.disabled=!c.available||records.has(c.date);
  radio.addEventListener("change",()=>{if(!busy&&radio.checked){picked=c.date;controls()}});
  label.append(radio,part("span",Number(month.slice(5))+"月 第"+c.round+"回"),part("span",c.date.slice(5).replace("-","/")+"（日）"));groups.get(month).append(label);
 }
 E("count").textContent="依頼 "+records.size+"件";
 if(!records.size)queue.append(part("p","まだ依頼はありません。"));
 for(const r of [...records.values()].sort((a,b)=>a.date.localeCompare(b.date))){
  const c=dataset.candidates.find(x=>x.date===r.date);
  const when=new Date(r.requestedAt);
  const moment=Number.isFinite(when.getTime())?" ｜ 記録 "+time.format(when):"";
  const canAct=r.state==="unreceived"&&c?.available===true;
  const label=r.state==="withdrawn"?"取り下げ（依頼の再実行なし）":
       r.state==="unreceived"?(canAct?"未受取":"期限経過・未受取"):"状態未確認";
  const hint=canAct?"。"+(r.assignee==="either"?"どちらか一人にチャットで":"チャットで")+"「backup-check の "+r.date+" を見て」":"";
  queue.append(part("p",r.date+" 第"+(c?.round??"")+"回 ｜ "+(names[r.assignee]??"")+"・"+label+moment+hint));
 }
 controls();
}
async function loadList(epoch=generation){
 const data=await newApi({action:"schedule-list"});
 if(epoch!==generation)return;
 if(data.script!=="backup-check"||!Array.isArray(data.candidates)||!Array.isArray(data.requests))throw new RequestError(0,"unverified_response");
 dataset=data;if(picked&&!data.candidates.some(c=>c.date===picked&&c.available&&!data.requests.some(r=>r.date===picked)))picked=null;
 display();
}
E("login").onclick=async()=>{
  if(busy)return;
  const uid=fresh.currentUser?.uid;
  if(refreshNeeded&&picked&&uid)resumeChoice={uid,date:picked};
  else if(uid&&resumeChoice?.uid!==uid)resumeChoice=null;
  busy=true;controls();
  try{if(fresh.currentUser)await signOut(fresh);await signInWithPopup(fresh,provider());}
  catch(e){if(e.code==="auth/multi-factor-auth-required"){
    const m=getMultiFactorResolver(fresh,e);
    const hint=m.hints.find(x=>x.factorId===TotpMultiFactorGenerator.FACTOR_ID);
    if(hint){challenge={m,hint};E("status").textContent="認証アプリの6桁を入力してください。";}
  }if(!challenge)E("status").textContent="ログインを完了できませんでした。";}
  finally{busy=false;controls();if(challenge)E("code").focus();}
};
E("relogin").onclick=E("login").onclick;
E("mfa").onsubmit=async e=>{
  e.preventDefault();if(busy||!challenge||!/^\d{6}$/.test(E("code").value))return;
  busy=true;const {m,hint}=challenge;const code=E("code").value;E("code").value="";controls();
  try{await m.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid,code));challenge=null;}
  catch{E("status").textContent="6桁を確認できませんでした。";}
  finally{busy=false;controls();}
};
E("code").addEventListener("input",()=>{if(/^\d{6}$/.test(E("code").value)) E("mfa").requestSubmit()});
E("logout").onclick=async()=>{
 busy=true;generation++;challenge=null;dataset=null;picked=null;resumeChoice=null;signed=false;refreshNeeded=false;reconcileNeeded=false;E("code").value="";E("status").textContent="";display();
 try{await signOut(fresh)}finally{busy=false;controls()}
};
E("reload-list").onclick=async()=>{
 if(!signed||!fresh.currentUser||!reconcileNeeded||busy||challenge)return;
 const epoch=generation;busy=true;controls();
 try{
  await loadList(epoch);
  if(epoch===generation){reconcileNeeded=false;refreshNeeded=false;E("status").textContent="最新の一覧を確認しました。必要なら日付を選び直してください。";display();}
 }catch(e){
  if(epoch===generation){if(e.status===401||e.status===403||["recent_auth_required","auth/user-token-expired","auth/user-disabled","auth/invalid-user-token"].includes(e.code))refreshNeeded=true;E("status").textContent="一覧を確認できませんでした。依頼は再送していません。";}
 }finally{busy=false;controls()}
};
async function finishSave(epoch){
 try{
  if(epoch===generation)return;
  // 認証が切り替わった途中の保存は再送しない。新しい状態の一覧で確認する。
  picked=null;dataset=null;display();
  if(!signed||!fresh.currentUser){
   E("status").textContent="本人確認が変わりました。再ログイン後に一覧で確認してください。再送はしていません。";
   return;
  }
  const current=generation;
  try{
   await loadList(current);
   if(current===generation){refreshNeeded=false;E("status").textContent="本人確認が変わりました。最新の一覧で前の依頼を確認してください。再送はしていません。";}
  }catch(e){
   if(current===generation){refreshNeeded=true;E("status").textContent="一覧を確認できませんでした。ログインして読み直してください。再送はしていません。";}
  }
 }finally{busy=false;controls()}
}
for(const assignee of Object.keys(names))E(assignee).onclick=async()=>{
 if(!picked||busy||!dataset||reconcileNeeded)return;
 const date=picked, epoch=generation;let saved=false;
 busy=true;E("status").textContent="依頼を記録中…";controls();
 try{
  const r=await newApi({action:"schedule-add",script:"backup-check",date,assignee});
  if(epoch!==generation)return;
  if(r.saved!==true||r.date!==date)throw new RequestError(0,"unverified_response");
  saved=true;picked=null;refreshNeeded=false;await loadList(epoch);
  if(epoch===generation)E("status").textContent="依頼を記録しました。";
 }catch(e){
  if(epoch!==generation)return;
  if(e.code==="recent_auth_required")refreshNeeded=true;
  if(!saved&&e.code==="recent_auth_required"){
   E("status").textContent=message(e);
  }else{
   picked=null;reconcileNeeded=true;
   E("status").textContent=saved?"保存済みですが一覧を読み直せませんでした。":e.status===409?"同じ日付の依頼があります。":"依頼の保存結果が確認できません。";
   E("status").textContent+="「一覧を読み直す」で確認してください。再送していません。";
   if(!saved&&e.status===409)try{await loadList(epoch);if(epoch===generation){reconcileNeeded=false;E("status").textContent="同じ日付の依頼がすでにあります。最新の一覧を確認しました。";display();}}catch{}
  }
 }finally{await finishSave(epoch)}
};
onAuthStateChanged(fresh,async user=>{
 const epoch=++generation;dataset=null;picked=null;signed=!!user;display();
 if(!user)return;
 if(resumeChoice&&resumeChoice.uid!==user.uid)resumeChoice=null;
 try{await loadList(epoch);if(epoch===generation){
  const restored=restoreChoice(resumeChoice,user,dataset);resumeChoice=null;refreshNeeded=false;reconcileNeeded=false;
  if(restored){picked=restored;E("status").textContent="選んだ日付を復元しました。担当を選んで依頼してください。";display();}
  else{E("status").textContent="";controls();}
 }}
 catch(e){if(epoch===generation){refreshNeeded=true;E("status").textContent=message(e);controls()}}
});
controls();
