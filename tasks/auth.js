import {submitWhenComplete, bindTable, ENDPOINT, parseTasks, rowsFor, detailsFor} from "../tasks_view.js?v=k3-material-1";
import {keepState} from "../se/keep.js";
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
}, "a2-daily-score");
const auth = initializeAuth(app, {
  persistence: browserLocalPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});

const el = id => document.getElementById(id);
const start = el("start"), logout = el("logout"), factor = el("factor"), code = el("code");
let generation = 0, timer, challenge = null, busy = false, active = true, blockedUser = null, reading = false, leaving = false;

const taskTable = bindTable(el("rows"), el("show-done"));

function clearRows() {
  generation++;
  reading = false;
  clearTimeout(timer);
  el("list").hidden = true;
  taskTable.clear();
}
function controls() {
  const needsLogin = !!auth.currentUser && blockedUser === auth.currentUser;
  start.disabled = busy || !!challenge || (!!auth.currentUser && !needsLogin);
  start.textContent = needsLogin ? "Google と6桁で共通再ログイン" : "Google と6桁でログイン";
  logout.hidden = !auth.currentUser;
  el("reopen-list").hidden = !auth.currentUser || needsLogin;
  el("reopen-list").disabled = busy || !!challenge || reading || leaving;
  factor.hidden = !challenge;
  for (const button of factor.querySelectorAll("button")) button.disabled = busy;
}
function message(text) { el("status").textContent = text; }
function blockSession(user) {
  if (auth.currentUser !== user) return;
  blockedUser = user;
  clearRows();
  message("一覧の本人確認ができません。必要なら共通再ログインしてください。");
  controls();
}
async function leave() {
  if (leaving) return;
  leaving = true;
  blockedUser = null;
  clearRows();
  challenge = null;
  code.value = "";
  controls();
  try {
    await signOut(auth);
    message("ログアウトしました。");
  } catch {
    message("ログアウトを完了できません。もう一度ログアウトしてください。");
  } finally {
    leaving = false;
    controls();
  }
}
async function refresh() {
  clearRows();
  controls();
  if (!active || document.hidden || busy || leaving) return;
  const user = auth.currentUser;
  if (!user) {
    if (!challenge) message("Google と6桁でログインしてください。");
    return;
  }
  if (blockedUser === user) return;
  const id = generation;
  reading = true;
  controls();
  const current = () => generation === id && auth.currentUser === user;
  async function valid(result) {
    const claims = result.claims;
    const expires = Date.parse(result.expirationTime);
    if (!Number.isFinite(expires) || expires <= Date.now() || keepState(claims.auth_time, Math.floor(Date.now()/1000)) !== "keep" ||
        claims.firebase?.sign_in_provider !== "google.com" ||
        claims.firebase?.sign_in_second_factor !== "totp") {
      blockSession(user);
      return false;
    }
    clearTimeout(timer);
    timer = setTimeout(() => { if (current()) refresh(); },
      expires - Date.now());
    return true;
  }
  try {
    message("一覧を確認しています。");
    const result = await user.getIdTokenResult();
    if (!current() || !await valid(result) || !current()) return;
    const response = await fetch(ENDPOINT, {headers: {Authorization: "Bearer " + result.token},
      cache: "no-store", credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000)});
    if (!current()) return;
    if (response.status === 401 || response.status === 403) { blockSession(user); return; }
    if (!response.ok) throw new Error();
    const tasks = parseTasks(await response.json());
    if (!tasks) throw new Error();
    const latest = await user.getIdTokenResult();
    if (!current() || !await valid(latest) || !current()) return;
    taskTable.show(rowsFor(tasks), {presorted: true, details: detailsFor(tasks), showSaved: true});
    el("list").hidden = !tasks.length;
    message(tasks.length ? "一覧を表示しています。" : "やりとりは0件です。");
  } catch (error) {
    if (current()) {
      if (["auth/user-token-expired","auth/user-disabled","auth/invalid-user-token"].includes(error?.code)) blockSession(user);
      else {
        clearRows();
        message("通信に失敗しました。「一覧を読み直す」で確認してください。");
        controls();
      }
    }
  } finally {
    if (current()) { reading = false; controls(); }
  }
}
start.addEventListener("click", async () => {
  if (busy || challenge || (auth.currentUser && auth.currentUser !== blockedUser)) return;
  busy = true;
  controls();
  try {
    // 共通セッションの切替は本人が再ログインを押した時だけ。
    if (auth.currentUser) await signOut(auth);
    blockedUser = null;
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
el("close-list").addEventListener("click", () => {
  clearRows();
  controls();
  message("一覧を閉じました。");
  el("reopen-list").focus();
});
el("reopen-list").addEventListener("click", async () => {
  if (!auth.currentUser || blockedUser === auth.currentUser || busy || challenge || reading || leaving) return;
  await refresh();
});
logout.addEventListener("click", leave);
window.addEventListener("pagehide", () => { active = false; clearRows(); });
window.addEventListener("pageshow", () => { active = true; refresh(); });
document.addEventListener("visibilitychange", () => refresh());
onAuthStateChanged(auth, () => refresh());
