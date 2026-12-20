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
},"a2-tasks"),settings);

const el=id=>document.getElementById(id);
const endpoint="https://sawa-owner-se-qr4p4ojpcq-dt.a.run.app";
const say=text=>{el("status").textContent=text};
let kind="ae",revision=0,challenge=null,busy=false,expiry;
const provider=new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});
function invalidate(){
 revision++;clearTimeout(expiry);el("reader").hidden=true;el("records").replaceChildren();
}
function controls(){
 el("login").hidden=!!fresh.currentUser;
 el("login").disabled=busy||!!challenge;
 el("logout").hidden=!fresh.currentUser;
 el("factor").hidden=!challenge;
}
async function ask(payload,user,version){
 const result=await user.getIdTokenResult();const f=result.claims.firebase;
 if(fresh.currentUser!==user||revision!==version)throw Error("superseded");
 if(f?.sign_in_provider!=="google.com"||f?.sign_in_second_factor!=="totp")throw Error("login");
 const response=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+result.token,"Content-Type":"application/json"},
  cache:"no-store",credentials:"omit",redirect:"error",signal:AbortSignal.timeout(15000),body:JSON.stringify(payload)});
 if(fresh.currentUser!==user||revision!==version)throw Error("superseded");
 if([401,403].includes(response.status))throw Error("login");
 if(!response.ok)throw Error("read");
 return response.json();
}
async function refresh(){
 invalidate();controls();
 const user=fresh.currentUser,version=revision;
 if(!user){say(challenge?"認証アプリの6桁を入力してください。":"ログインすると、瀬の控えを読めます。");return}
 say("読み込み中");
 try{
  const {rows}=await ask({action:"k3-list",kind},user,version);
  if(revision!==version||fresh.currentUser!==user)return;
  if(!Array.isArray(rows)||rows.length>100||rows.some(row=>!row||typeof row.title!=="string"||typeof row.id!=="string"||!/^[A-Za-z0-9_-]{1,96}$/.test(row.id)))throw Error("read");
  const frag=document.createDocumentFragment();
  for(const row of rows){
   const panel=document.createElement("details");panel.className="record";
   const heading=document.createElement("summary");
   heading.textContent=(Number.isSafeInteger(row.seq)?kind+"-"+row.seq+"　":"")+(row.title||"題名なし")+(row.done?"（済）":"");
   const detail=document.createElement("div");
   let loaded=false,loading=false;
   panel.append(heading,detail);frag.append(panel);
   panel.addEventListener("toggle",async()=>{
    if(!panel.open||loaded||loading||revision!==version)return;
    loading=true;detail.textContent="読み込み中";
    try{
     const data=await ask({action:"k3-notes",kind,id:row.id},user,version);
     if(revision!==version||fresh.currentUser!==user)return;
     if(typeof data.body!=="string"||!Array.isArray(data.notes)||data.notes.length>200)throw Error("read");
     const story=document.createElement("article"), body=document.createElement("p");
     body.textContent=data.body;story.append(body);
     const noteHeading=document.createElement("h3");noteHeading.textContent="メモ";
     const parts=[story,noteHeading];
     for(const note of data.notes){
      if(!note||typeof note.text!=="string"||typeof note.when!=="string")throw Error("read");
      const entry=document.createElement("article"), when=document.createElement("time"), text=document.createElement("p");
      const date=new Date(note.when);
      when.textContent=Number.isFinite(date.valueOf())?new Intl.DateTimeFormat("ja-JP",{dateStyle:"medium",timeZone:"Asia/Tokyo"}).format(date):"";
      text.textContent=note.text;entry.append(when,text);parts.push(entry);
     }
     if(!data.notes.length){const p=document.createElement("p");p.textContent="メモなし";parts.push(p)}
     detail.replaceChildren(...parts);loaded=true;
    }catch(e){if(revision!==version)return;if(e.message==="login"){await leave();return}detail.textContent="読み込めませんでした。閉じて開き直してください。"}
    finally{loading=false}
   });
  }
  el("records").replaceChildren(frag);el("reader").hidden=false;say(rows.length+"件");
  const age=(await user.getIdTokenResult()).claims.auth_time;
  if(revision===version){const until=(Number(age)+86400)*1000-Date.now();
   if(!Number.isFinite(until)||until<=0){await leave();return}
   expiry=setTimeout(()=>{if(revision===version)void leave()},until)}
 }catch(e){if(revision!==version)return;if(e.message==="login"){await leave();return}say("瀬の控えを読み込めませんでした。")}
}
async function leave(){
 invalidate();challenge=null;el("verify").value="";
 try{await signOut(fresh);say("ログアウトしました。")}catch{say("ログアウトできませんでした。")}controls();
}
el("login").onclick=async()=>{
 if(busy||challenge)return;busy=true;controls();
 try{await signInWithPopup(fresh,provider)}
 catch(e){
  if(e.code==="auth/multi-factor-auth-required"){
   const r=getMultiFactorResolver(fresh,e), hint=r.hints.find(x=>x.factorId===TotpMultiFactorGenerator.FACTOR_ID);
   if(hint){challenge={r,hint};say("認証アプリの6桁を入力してください。")}
   else say("認証アプリが登録されていません。");
  }else say("ログインできませんでした。");
 }finally{busy=false;controls()}
};
el("factor").onsubmit=async e=>{
 e.preventDefault();
 const code=el("verify").value;
 if(!challenge||busy||!/^[0-9]{6}$/.test(code))return;
 busy=true;el("verify").value="";
 try{await challenge.r.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(challenge.hint.uid,code));challenge=null}
 catch{say("6桁を確認できませんでした。")}
 finally{busy=false;controls()}
};
el("verify").oninput=()=>{if(/^[0-9]{6}$/.test(el("verify").value))el("factor").requestSubmit()};
el("cancel").onclick=()=>{if(!busy){challenge=null;el("verify").value="";void refresh()}};
el("logout").onclick=()=>void leave();
for(const v of ["ae","bc"])el(v).onclick=()=>{if(v!==kind){kind=v;for(const k of ["ae","bc"])el(k).setAttribute("aria-pressed",String(kind===k));void refresh()}};
onAuthStateChanged(fresh,()=>void refresh());
window.addEventListener("pagehide",invalidate);
window.addEventListener("pageshow",e=>{if(e.persisted)void refresh()});
