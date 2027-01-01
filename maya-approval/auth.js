import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {initializeAuth,browserPopupRedirectResolver,inMemoryPersistence,GoogleAuthProvider,
        signInWithPopup,getMultiFactorResolver,TotpMultiFactorGenerator,onAuthStateChanged,signOut}
  from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {numberOf,validJob,allowedToApprove,request} from "./client.mjs";

// Separate short-lived approval session, never save the six digits or bearer token.
const app=initializeApp({apiKey:"AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain:"sawa-roreki.firebaseapp.com",projectId:"sawa-roreki",
  appId:"1:745419768759:web:cc63690386424c42cd1e32"},"a2-maya-approval");
const auth=initializeAuth(app,{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
const el=id=>document.getElementById(id);
let busy=false,challenge=null,epoch=0,shown=null;
const n=numberOf(new URLSearchParams(location.search).get("number")||"");if(n!==null)el("number").value=n;
function say(s){el("status").textContent=s;}
function clear(){shown=null;el("job").hidden=true;el("body").textContent="";el("job-title").textContent="";}
function controls(){
  el("login").disabled=busy||!!challenge;
  el("login").textContent=auth.currentUser?"Google＋6桁で再確認":"Google＋6桁で本人確認";
  el("logout").hidden=!auth.currentUser;el("logout").disabled=busy;
  el("read").disabled=busy||!!challenge||!auth.currentUser||numberOf(el("number").value)===null;
  el("number").disabled=busy;
  el("factor").hidden=!challenge;el("verify").disabled=busy;el("cancel").disabled=busy;
  el("approve").disabled=busy||!!challenge||!auth.currentUser||
    shown?.user!==auth.currentUser||!allowedToApprove(shown?.job,numberOf(el("number").value));
}
function reset(){epoch++;clear();controls();}
function changed(){reset();say("依頼番号を確認し、読み直してください。");}
el("number").oninput=changed;
function recent(c){const t=Number(c?.auth_time),now=Math.floor(Date.now()/1000);return Number.isFinite(t)&&now-t>=-5&&now-t<=300&&c.firebase?.sign_in_provider==="google.com"&&c.firebase?.sign_in_second_factor==="totp";}
async function token(user,id){
  if(!user||auth.currentUser!==user||epoch!==id)throw Error("authentication_required");
  const r=await user.getIdTokenResult();
  if(auth.currentUser!==user||epoch!==id||!recent(r.claims))throw Error("owner_totp_required");
  return r.token;
}
function message(error,post=false){
  if(["authentication_required","owner_totp_required","auth/user-token-expired"].includes(error?.message)||error?.code==="auth/user-token-expired")
    return "Google＋6桁で本人再確認してください。";
  if(["body_changed","expired_or_changed","already_claimed","not_eligible"].includes(error?.message))
    return "依頼が変更・期限切れ・受領済み、または対象外です。読み直してください。";
  return post?"承認結果を確認できません。再送せず、依頼を読み直して状態を確認してください。":"依頼を確認できません。番号と接続を確認してください。";
}
el("login").onclick=async()=>{
  if(busy||challenge)return;
  busy=true;reset();el("code").value="";controls();
  try{
    if(auth.currentUser)await signOut(auth);
    const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:"select_account"});
    await signInWithPopup(auth,provider);
  }catch(e){
    if(e.code==="auth/multi-factor-auth-required"){
      const resolver=getMultiFactorResolver(auth,e);
      const hint=resolver.hints.find(x=>x.factorId===TotpMultiFactorGenerator.FACTOR_ID);
      if(hint)challenge={resolver,hint};else say("6桁認証が設定されていません。");
    }else say("本人確認できませんでした。");
  }finally{busy=false;controls();}
};
el("verify").onclick=async()=>{
  if(busy||!challenge||!/^\d{6}$/.test(el("code").value)){say("6桁を入力してください。");return;}
  const digits=el("code").value;el("code").value="";busy=true;controls();
  try{await challenge.resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(challenge.hint.uid,digits));challenge=null;say("本人確認完了。依頼を読んでください。");}
  catch(e){say("6桁の確認に失敗しました。");if(e.code!=="auth/invalid-verification-code")challenge=null;}
  finally{busy=false;controls();}
};
el("cancel").onclick=()=>{challenge=null;el("code").value="";reset();};
el("logout").onclick=async()=>{busy=true;reset();try{await signOut(auth);say("ログアウトしました。");}finally{busy=false;controls();}};
onAuthStateChanged(auth,()=>{reset();if(auth.currentUser)say("本人確認後、依頼を読んでください。");});
el("read").onclick=async()=>{
  if(busy)return;const user=auth.currentUser,number=numberOf(el("number").value);
  if(!user||number===null)return;
  clear();const id=++epoch;busy=true;controls();
  try{
    const job=await request(fetch,await token(user,id),{number});
    if(id!==epoch||auth.currentUser!==user)return;
    if(!validJob(job,number)){say("対象の依頼がありません。");return;}
    shown={user,job};el("job-title").textContent=`AI板 ${job.number}　${job.author}`;el("body").textContent=job.body;el("job").hidden=false;
    say({unapproved:"全文を確認してください。",approved:"承認済みです。",already_claimed:"受領済みです。",expired_or_changed:"期限切れまたは変更済みです。新しい依頼番号にしてください。"}[job.status]);
  }catch(e){if(id===epoch)say(message(e));}
  finally{busy=false;controls();}
};
el("approve").onclick=async()=>{
  if(busy||!shown)return;
  const {user,job}=shown,number=numberOf(el("number").value);
  if(auth.currentUser!==user||!allowedToApprove(job,number))return;
  // No auto-retry: immediately discard the confirmation even if the result is lost.
  shown=null;const id=++epoch;busy=true;controls();
  try{
    const out=await request(fetch,await token(user,id),{number,job});
    if(id!==epoch||auth.currentUser!==user)return;
    if(out.status==="approved")say(out.wake?.called===number?"承認済み・まやを起動しました。":"承認済み。起動は未確認です。定時巡回が拾えます。");
    else if(out.status==="already_approved")say("すでに承認済みです。再起動はしていません。");
    else say("結果不明です。読み直してください。");
  }catch(e){if(id===epoch)say(message(e,true));}
  finally{busy=false;controls();}
};
setInterval(()=>{if(shown&&!busy){const u=auth.currentUser,id=epoch;token(u,id).catch(()=>{if(id===epoch){reset();say("本人確認の5分が過ぎました。再確認してください。");}});}},15000);
controls();
