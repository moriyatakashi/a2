import {ENDPOINT, SE_ENDPOINT, parseEntries, parseTasks, rowsFor, messageFor} from "../tasks_view.js";
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {initializeAuth, browserPopupRedirectResolver, inMemoryPersistence, GoogleAuthProvider,
  signInWithPopup, getMultiFactorResolver, TotpMultiFactorGenerator, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Public Firebase web-app settings. No service key, token, or TOTP seed belongs here.
const app = initializeApp({
  apiKey: "AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain: "sawa-roreki.firebaseapp.com",
  projectId: "sawa-roreki",
  appId: "1:745419768759:web:cc63690386424c42cd1e32"
});
const auth = initializeAuth(app, {
  persistence: inMemoryPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});

const el = id => document.getElementById(id);
const start = el("start"), factor = el("factor"), code = el("code"), status = el("status");
const list = el("list"), body = el("rows");
let generation = 0;

function closeList() {
  generation++;
  el("se-status").textContent = "";
  el("se-rows").replaceChildren();
  list.hidden = true;
  body.replaceChildren();
}
function dismissList() {
  closeList();
  status.textContent = "一覧を閉じました。";
}
el("close-list").addEventListener("click", () => {
  dismissList();
  start.focus();
});
window.addEventListener("pagehide", dismissList);

async function showEntries(user, attempt) {
  const current = () => attempt === generation && auth.currentUser === user;
  if (!current()) return;
  const report = message => {
    if (!current()) return;
    el("se-status").textContent = message;
    list.hidden = false;
  };
  try {
    const token = await user.getIdToken();
    if (!current()) return;
    const response = await fetch(SE_ENDPOINT, {
      headers: {Authorization: "Bearer " + token}, cache: "no-store",
      credentials: "omit", redirect: "error", signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error();
    const entries = parseEntries(await response.json());
    if (!entries) throw new Error();
    if (!current()) return;
    for (const row of entries) {
      const tr = document.createElement("tr");
      for (const value of [row.番号, row.種別, row.状態]) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      el("se-rows").append(tr);
    }
    report(entries.length ? "試行を表示しています。" : "瀬の試しは0件です。");
  } catch {
    report("瀬の試しを取得できません。");
  }
}

async function showTasks(user, attempt) {
  try {
    const token = await user.getIdToken();
    const response = await fetch(ENDPOINT, {
      headers: {Authorization:"Bearer "+token},
      cache:"no-store", credentials:"omit", redirect:"error"
    });
    if (!response.ok) return messageFor(response.status);
    const tasks = parseTasks(await response.json());
    if (!tasks) return "一覧の形式を確認できず、読めません。";
    if (attempt !== generation) return "一覧を閉じました。";
    if (!tasks.length) return "やりとりは0件です。";
    const rows = document.createDocumentFragment();
    for (const values of rowsFor(tasks)) {
      const tr = document.createElement("tr");
      for (const value of values) {
        const td = document.createElement("td");
        td.textContent = value;
        tr.append(td);
      }
      rows.append(tr);
    }
    body.replaceChildren(rows);
    list.hidden = false;
    return "一覧を表示しています。";
  } catch {
    return "一覧を読めません。もう一度試してください。";
  }
}
let challenge = null;
let running = false;
function update(message) {
  status.textContent = message;
  factor.hidden = !challenge;
  start.disabled = running || !!challenge;
  for (const button of factor.querySelectorAll("button")) button.disabled = running;
}
const loginErrors = {
  "auth/popup-blocked":"Google の画面を開けませんでした。Safari で開き直すか、ポップアップの設定を確認してください。",
  "auth/popup-closed-by-user":"ログイン画面が閉じられました。もう一度押せます。",
  "auth/unauthorized-domain":"このページのドメインが沢の Firebase で承認されていません。",
  "auth/operation-not-allowed":"沢の Firebase で Google ログインが有効ではありません。",
  "auth/network-request-failed":"Google に接続できませんでした。通信状況を確認してもう一度押してください。"
};
start.addEventListener("click", async () => {
  if (running || challenge) return;
  running = true;
  closeList();
  update("Google のログイン画面を開いています。");
  let message;
  try {
    await signInWithPopup(auth, provider);
    await signOut(auth);
    message = "Google ログインは成功しました。6桁と票の閲覧はまだです。";
  } catch (error) {
    if (error?.code === "auth/multi-factor-auth-required") {
      try {
        const resolver = getMultiFactorResolver(auth, error);
        const hint = resolver.hints.find(item => item.factorId === TotpMultiFactorGenerator.FACTOR_ID);
        if (hint) challenge = {resolver, uid:hint.uid};
      } catch { /* Keep the confirmation screen closed if no challenge can be read. */ }
      message = challenge ? "沢用の認証アプリに出ているコードを入力してください。" : "沢用の6桁が確認できません。票は開いていません。";
    } else {
      message = loginErrors[error?.code] || "ログインを確認できませんでした。票は開いていません。";
    }
  } finally {
    running = false;
    update(message);
    if (challenge) code.focus();
  }
});
factor.addEventListener("submit", async event => {
  event.preventDefault();
  const active = challenge;
  if (running || !active || !/^[0-9]{6}$/.test(code.value)) return;
  const attempt = generation;
  const digits = code.value;
  code.value = "";
  running = true;
  update("6桁を確認しています。");
  let message;
  try {
    const {user} = await active.resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(active.uid, digits));
    challenge = null;
    try {
      [message] = await Promise.all([showTasks(user, attempt), showEntries(user, attempt)]);
    } finally {
      await signOut(auth);
    }
    if (attempt !== generation) message = "一覧を閉じました。";
  } catch (error) {
    closeList();
    if (error?.code === "auth/invalid-verification-code") {
      message = "コードが一致しません。認証アプリの最新のコードで試してください。";
    } else {
      challenge = null;
      message = "6桁を確認できませんでした。Google ログインからやり直してください。";
    }
  } finally {
    running = false;
    update(message);
    (challenge ? code : start).focus();
  }
});
el("cancel").addEventListener("click", () => {
  challenge = null;
  code.value = "";
  update("取り消しました。");
  start.focus();
});
update("Google と6桁でログインすると、本人にだけ一覧を表示します。");
