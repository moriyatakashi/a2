import {ownerCall, importPlan, commitPlan, readCsvInput, withCsvDefaults, renamePlan} from "./client.mjs?v=csv-auto-1";
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {initializeAuth, browserPopupRedirectResolver, inMemoryPersistence, GoogleAuthProvider,
  signInWithPopup, getMultiFactorResolver, TotpMultiFactorGenerator, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Public Firebase web-app settings. No service key, token, or TOTP seed belongs here.
const app = initializeApp({
  apiKey: "AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain: "sawa-roreki.firebaseapp.com",
  projectId: "sawa-roreki",
  appId: "1:745419768759:web:cc63690386424c42cd1e32"
}, "a2-csv");
const auth = initializeAuth(app, {
  persistence: inMemoryPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});


const el = id => document.getElementById(id);
const start = el("start"), factor = el("factor"), code = el("code");
let challenge, authBusy = false, epoch = 0, edit = 0, busy = false, tables = [], plan = null;
const say = text => { el("status").textContent = text; };
function clearPlan() { edit++; plan = null; el("plan").textContent = ""; el("save").hidden = true; }
function clear() {
  epoch++;
  busy = false;
  tables = [];
  clearPlan();
  el("workspace").hidden = true;
  el("catalog").replaceChildren();
  for (const id of ["table-id","name","file","csv-paste","version","quote"]) el(id).value = "";
  el("clear-file").hidden = true;
  el("row").value = "1";
}
function renameAvailability() {
  const target = tables.find(t => t.tableId === el("table-id").value.trim());
  const candidate = el("name").value.trim();
  el("rename").disabled = busy || !target || !candidate || target.name === candidate;
}
function controls() {
  renameAvailability();
  start.disabled = authBusy || !!challenge || !!auth.currentUser;
  factor.hidden = !challenge;
  el("logout").hidden = !auth.currentUser;
  for (const id of ["reload","inspect","save","read","new-table"]) el(id).disabled = busy;
  for (const button of factor.querySelectorAll("button")) button.disabled = authBusy;
}
function describe(error) {
  const labels = {
    name_changed:"名前が変わりました。一覧を読み直してから確認し直してください。",
    version_changed:"版が変わりました。一覧を読み直してから確認し直してください。",
    recent_auth_required:"保存には直近5分以内の認証が必要です。ログアウトして入り直してください。",
    owner_totp_required:"本人の Google＋6桁認証が必要です。",
    authentication_required:"ログインが必要です。",
    not_found:"その表・版・行は見つかりません。",
    csv_unavailable:"保存口を利用できません。",
    http_404:"保存口はまだ利用できません。公開・接続を確認してください。"
  };
  return labels[error.message] ?? error.message;
}
async function call(user, payload) {
  const result = await user.getIdTokenResult();
  const claims = result.claims.firebase;
  if (claims?.sign_in_provider !== "google.com" || claims?.sign_in_second_factor !== "totp")
    throw Error("owner_totp_required");
  if (auth.currentUser !== user) throw Error("authentication_required");
  return ownerCall(result.token, payload);
}
function renderCatalog(items) {
  if (!Array.isArray(items) || items.some(t => !/^[a-z0-9][a-z0-9-]{0,39}$/.test(t.tableId) ||
      typeof t.name !== "string" || !Number.isInteger(t.latestVersion))) throw Error("一覧の形式が不正です。");
  tables = items;
  el("catalog").replaceChildren(...tables.map(t => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${t.name}（${t.tableId} / v${t.latestVersion}）`;
    button.onclick = () => {
      clearPlan();
      el("name").value = t.name; el("table-id").value = t.tableId; el("version").value = "";
      el("quote").value = "";
      renameAvailability();
    };
    item.append(button);
    return item;
  }));
}
async function run(work, writing = false) {
  const user = auth.currentUser, id = epoch;
  if (busy || !user) return;
  busy = true;
  controls();
  const current = () => epoch === id && auth.currentUser === user;
  try { await work(user,current); }
  catch(error) {
    if (current()) say(writing ? `保存を確認できません。再送せず、一覧を読み直してください。 ${describe(error)}` : describe(error));
  } finally {
    if (current()) { busy = false; controls(); }
  }
}
async function refresh() {
  clear(); controls();
  if (!auth.currentUser) { if (!challenge && !authBusy) say("Google と認証アプリの6桁でログインしてください。"); return; }
  await run(async (user,current) => {
    const data = await call(user);
    if (!current()) return;
    renderCatalog(data.tables);
    el("workspace").hidden = false;
    say("本人用の一覧を開きました。");
  });
}
el("reload").onclick = refresh;
el("file").addEventListener("change", () => { el("clear-file").hidden = !el("file").files.length; });
el("clear-file").onclick = () => { el("file").value = ""; el("clear-file").hidden = true; clearPlan(); };
for (const id of ["table-id","name","file","csv-paste"]) {
  el(id).addEventListener("input", () => { clearPlan(); renameAvailability(); });
  el(id).addEventListener("change", clearPlan);
}
el("new-table").onclick = () => {
  clearPlan();
  for (const id of ["table-id","name","version","quote"]) el(id).value = "";
  renameAvailability();
};
el("inspect").onclick = () => run(async (user,current) => {
  clearPlan();
  const seq = edit, file = el("file").files[0];
  const csv = await readCsvInput(file, el("csv-paste").value);
  if (!current() || seq !== edit) return;
  const filled = withCsvDefaults({tableId:el("table-id").value,name:el("name").value,csv},tables);
  const input = importPlan(filled,tables);
  el("table-id").value = filled.tableId;
  el("name").value = filled.name;
  const summary = await call(user,input);
  if (!current() || seq !== edit) return;
  plan = commitPlan(input,summary);
  el("plan").textContent = `${summary.name} / v${summary.version} / ${summary.rowCount}行 / 列：${summary.columns.join("・")}`;
  el("save").hidden = false;
  say("件数と列を確認してください。まだ保存していません。");
});
el("save").onclick = () => run(async (user,current) => {
  if (!plan) return;
  const request = plan;
  clearPlan();
  const savedEdit = edit;
  const result = await call(user,request);
  if (!current()) return;
  if (result?.dryRun !== false || result?.tableId !== request.tableId || result.version !== request.expectedVersion+1)
    throw Error("保存応答が一致しません。");
  if (edit === savedEdit) {
    el("file").value = "";
    el("clear-file").hidden = true;
    el("csv-paste").value = "";
    if (request.expectedVersion === 0) {
      el("table-id").value = "";
      el("name").value = "";
    }
  }
  const data = await call(user);
  if (!current()) return;
  renderCatalog(data.tables);
  say(`${result.name} v${result.version} を ${result.rowCount} 行保存しました。`);
}, true);
el("rename").onclick = () => run(async (user,current) => {
  const target = tables.find(t => t.tableId === el("table-id").value.trim());
  const request = renamePlan(target, el("name").value);
  clearPlan();
  const result = await call(user, request);
  if (!current()) return;
  if (result?.tableId !== request.tableId || result?.name !== request.name ||
      result?.version !== request.expectedVersion) throw Error("改名の応答が一致しません。");
  renderCatalog(tables.map(table => table.tableId === result.tableId ? {...table, name:result.name} : table));
  say("表の名前を変更しました。行と版はそのままです。");
}, true);
el("read").onclick = () => run(async (user,current) => {
  el("quote").value = "";
  const tableId = el("table-id").value.trim(), version = el("version").value, row = Number(el("row").value);
  const data = await call(user,{action:"csv-row",tableId,row,...(version ? {version:Number(version)} : {})});
  if (!current()) return;
  if (data.tableId !== tableId || data.row !== row || !Array.isArray(data.columns) ||
      !Array.isArray(data.values) || data.columns.length !== data.values.length) throw Error("行の応答が不正です。");
  el("quote").value = [`${data.name} [${data.tableId}] / v${data.version} / データ行 ${data.row}`,
    ...data.columns.map((col,i)=>`${col}: ${JSON.stringify(data.values[i])}`)].join("\n");
  say("行を開きました。");
});
start.onclick = async () => {
  if (authBusy || challenge || auth.currentUser) return;
  authBusy = true; controls();
  try { await signInWithPopup(auth,provider); await signOut(auth); say("認証アプリの6桁が必要です。"); }
  catch (err) {
    if (err.code === "auth/multi-factor-auth-required") {
      const resolver = getMultiFactorResolver(auth, err);
      const hint = resolver.hints.find(h=>h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
      if (hint) challenge = {resolver,uid:hint.uid};
    }
    say(challenge ? "認証アプリの6桁を入力してください。" : "ログインできませんでした。");
  } finally { authBusy = false; controls(); }
};
factor.onsubmit = async event => {
  event.preventDefault();
  if (authBusy || !challenge || !/^[0-9]{6}$/.test(code.value)) return;
  authBusy = true; controls();
  const digits = code.value; code.value = "";
  try {
    await challenge.resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(challenge.uid,digits));
    challenge = null;
  } catch(err) {
    if (err.code !== "auth/invalid-verification-code") challenge = null;
    say("6桁を確認できませんでした。");
  } finally { authBusy = false; controls(); }
  if (auth.currentUser) await refresh();
};
el("cancel").onclick = () => { challenge = null; code.value = ""; controls(); say("取り消しました。"); };
el("logout").onclick = async () => {
  clear();
  try { await signOut(auth); say("ログアウトしました。"); }
  catch { say("ログアウトを完了できません。もう一度お試しください。"); }
};
window.addEventListener("pagehide", clear);
window.addEventListener("pageshow", event => { if (event.persisted) refresh(); });
onAuthStateChanged(auth, () => { if (!authBusy) refresh(); });
