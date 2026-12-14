import {submitWhenComplete, bindTable, SE_ENDPOINT, parseEntries} from "../tasks_view.js";
import {clearChecks, showChecks} from "./checks.js";
import {keepState} from "./keep.js";
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {initializeAuth, browserPopupRedirectResolver, browserLocalPersistence, GoogleAuthProvider,
  signInWithPopup, getMultiFactorResolver, TotpMultiFactorGenerator, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Public Firebase web-app settings. No service key, token, or TOTP seed belongs here.
const app = initializeApp({
  apiKey: "AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain: "sawa-roreki.firebaseapp.com",
  projectId: "sawa-roreki",
  appId: "1:745419768759:web:cc63690386424c42cd1e32"
}, "a2-se");
const auth = initializeAuth(app, {
  persistence: browserLocalPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});

const el = id => document.getElementById(id);
const start = el("start"), logout = el("logout"), factor = el("factor"), code = el("code");
let generation = 0, timer, challenge = null, busy = false, active = true;

const entryTable = bindTable(el("rows"), el("show-done"));

function clearRows() {
  clearChecks();
  generation++;
  clearTimeout(timer);
  el("list").hidden = true;
  entryTable.clear();
}
function controls() {
  start.disabled = busy || !!challenge || !!auth.currentUser;
  logout.hidden = !auth.currentUser;
  factor.hidden = !challenge;
  for (const button of factor.querySelectorAll("button")) button.disabled = busy;
}
function message(text) { el("status").textContent = text; }
async function leave() {
  clearRows();
  challenge = null;
  code.value = "";
  try {
    await signOut(auth);
    message("ログアウトしました。");
  } catch {
    message("ログアウトを完了できません。もう一度ログアウトしてください。");
  }
  controls();
}
async function refresh(change = null) {
  clearRows();
  controls();
  if (!active || document.hidden || busy) return;
  const user = auth.currentUser;
  if (!user) {
    if (!challenge) message("Google と6桁でログインしてください。");
    return;
  }
  const id = generation;
  const current = () => generation === id && auth.currentUser === user;
  async function valid(result) {
    const claims = result.claims;
    const expires = Date.parse(result.expirationTime);
    if (!Number.isFinite(expires) || expires <= Date.now() || keepState(claims.auth_time, Math.floor(Date.now()/1000)) !== "keep" ||
        claims.firebase?.sign_in_provider !== "google.com" ||
        claims.firebase?.sign_in_second_factor !== "totp") {
      await leave();
      return false;
    }
    clearTimeout(timer);
    timer = setTimeout(() => { if (current()) refresh(); },
      expires - Date.now());
    return true;
  }
  try {
    message("瀬の試しを確認しています。");
    const result = await user.getIdTokenResult();
    if (!current() || !await valid(result) || !current()) return;
    const response = await fetch(SE_ENDPOINT, {headers: {Authorization: "Bearer " + result.token},
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000)});
    if (!current()) return;
    if (response.status === 401 || response.status === 403) { await leave(); return; }
    if (!response.ok) throw new Error();
    const entries = parseEntries(await response.json());
    if (!entries) throw new Error();
    if (!current()) return;
    const checks = await fetch(SE_ENDPOINT, {method: "POST",
      headers: {Authorization: "Bearer " + result.token, "Content-Type": "application/json"},
      body: JSON.stringify(change || {action: "check-get"}),
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000)});
    if (!current()) return;
    if (checks.status === 401 || checks.status === 403) {
      await leave();
      if (change) message("更新には再ログインが必要です。本人確認後にもう一度選んでください。");
      return;
    }
    if (!checks.ok) throw new Error();
    const data = await checks.json();
    const latest = await user.getIdTokenResult();
    if (!current() || !await valid(latest) || !current()) return;
    showChecks(data, change => { if (current()) refresh(change); });
    entryTable.show(entries.map(item => [item.番号, item.種別, item.状態]));
    el("list").hidden = !entries.length;
    message(entries.length ? "瀬の試しを表示しています。" : "瀬の試しは0件です。");
  } catch {
    if (current()) {
      clearRows();
      message("通信に失敗しました。ページを開き直して記録を確認してください。");
    }
  }
}
start.addEventListener("click", async () => {
  if (busy || challenge || auth.currentUser) return;
  busy = true;
  controls();
  try {
    await signInWithPopup(auth, provider);
    await leave();
    message("認証アプリの6桁が必要です。");
  } catch (error) {
    if (error.code === "auth/multi-factor-auth-required") {
      const resolver = getMultiFactorResolver(auth, error);
      const hint = resolver.hints.find(h => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
      if (hint) challenge = {resolver, uid: hint.uid};
    }
    message(challenge ? "認証アプリの6桁を入力してください。" : "ログインできませんでした。");
  } finally {
    busy = false;
    controls();
    if (challenge) code.focus();
  }
});
submitWhenComplete(code, factor);
factor.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy || !challenge || !/^[0-9]{6}$/.test(code.value)) return;
  busy = true;
  controls();
  const digits = code.value;
  code.value = "";
  try {
    await challenge.resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(challenge.uid, digits));
    challenge = null;
  } catch (error) {
    if (error.code !== "auth/invalid-verification-code") challenge = null;
    message("6桁を確認できませんでした。");
  } finally {
    busy = false;
    controls();
  }
  if (auth.currentUser) await refresh();
});
el("cancel").addEventListener("click", () => {
  challenge = null;
  code.value = "";
  controls();
  message("取り消しました。");
  start.focus();
});
logout.addEventListener("click", leave);
window.addEventListener("pagehide", () => { active = false; clearRows(); });
window.addEventListener("pageshow", () => { active = true; refresh(); });
document.addEventListener("visibilitychange", () => refresh());
onAuthStateChanged(auth, () => refresh());
