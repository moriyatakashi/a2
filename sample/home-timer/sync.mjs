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
},"a2-home-timer"),settings);

const endpoint="https://asia-northeast2-sawa-roreki.cloudfunctions.net/sawa-owner-csv";
function provider(){const p=new GoogleAuthProvider();p.setCustomParameters({prompt:"select_account"});return p}
export const ready=fresh.authStateReady();
export async function connect(){
 if(fresh.currentUser)return null;
 try{await signInWithPopup(fresh,provider());return null}
 catch(e){
  if(e.code!=="auth/multi-factor-auth-required")throw e;
  const resolver=getMultiFactorResolver(fresh,e);
  const hint=resolver.hints.find(x=>x.factorId===TotpMultiFactorGenerator.FACTOR_ID);
  if(!hint)throw e;
  return async code=>resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid,code));
 }
}
export function disconnect(){return signOut(fresh)}
export async function request(payload){
 const user=fresh.currentUser;
 if(!user)throw new Error("login_required");
 const result=await user.getIdTokenResult(), fb=result.claims.firebase;
 if(fresh.currentUser!==user||fb?.sign_in_provider!=="google.com"||fb?.sign_in_second_factor!=="totp"){
  throw new Error("login_required")
 }
 const before=Date.now();
 const response=await fetch(endpoint,{method:"POST",credentials:"omit",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(8000),headers:{
  Authorization:"Bearer "+result.token,"Content-Type":"application/json"
 },body:JSON.stringify(payload)});
 const midpoint=before+(Date.now()-before)/2;
 if(fresh.currentUser!==user)throw new Error("login_required");
 if([401,403].includes(response.status))throw new Error("login_required");
 if(!response.ok&&response.status!==409)throw new Error("sync_unavailable");
 return {conflict:response.status===409,body:await response.json(),midpoint};
}
