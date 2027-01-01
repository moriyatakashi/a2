import {ownerCall, importPlan, commitPlan, readCsvInput, loadTableRows, makeTable} from "./client.mjs?v=csv-table-1";
import {submitWhenComplete} from "../tasks_view.js";
import {keepState} from "../se/keep.js";
import {PILOT_ID, pilotRoute, rowLink, historicalRow, mountPilot} from "./focus.mjs?v=csv-focus-1";
import {MATERIAL_ID, MATERIAL_TABLE, materialFrom, renderMaterial} from "./material.mjs?v=csv-service-1";
import {initializeApp} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {initializeAuth, browserPopupRedirectResolver, browserLocalPersistence, GoogleAuthProvider,
  signInWithPopup, reauthenticateWithPopup, getMultiFactorResolver, TotpMultiFactorGenerator, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

// Public Firebase web-app settings. No service key, token, or TOTP seed belongs here.
const app = initializeApp({
  apiKey: "AIzaSyDC02m-6rtywp6qmXQ8LGQ-VSfXBIRvxO8",
  authDomain: "sawa-roreki.firebaseapp.com",
  projectId: "sawa-roreki",
  appId: "1:745419768759:web:cc63690386424c42cd1e32"
}, "a2-csv");
const auth = initializeAuth(app, {
  persistence: browserLocalPersistence,
  popupRedirectResolver: browserPopupRedirectResolver
});
const provider = new GoogleAuthProvider();
provider.setCustomParameters({prompt:"select_account"});


const el = id => document.getElementById(id);
const start = el("start"), factor = el("factor"), code = el("code");
let challenge, authBusy = false, epoch = 0, edit = 0, busy = false, tables = [], plan = null;
let active = true, sessionTimer, reauthNeeded = false, catalogRefreshNeeded = false, workspaceUser = null;
const say = text => { el("status").textContent = text; };
function clearPlan() { edit++; plan = null; el("plan").textContent = ""; el("save").hidden = true; }
function clearMaterial() {
  el("material-panel").hidden = true;
  el("material-status").textContent = "";
  el("material-body").replaceChildren();
}
function clearTablePreview() {
  clearMaterial();
  el("table-preview").hidden = true;
  el("table-preview-status").textContent = "";
  el("table-preview-hint").hidden = true;
  el("table-focus-controls").hidden = true;
  el("table-focus-controls").replaceChildren();
  const scroll = el("table-preview-scroll");
  scroll.hidden = true;
  scroll.replaceChildren();
  scroll.scrollLeft = 0;
  scroll.scrollTop = 0;
}
function clear() {
  clearTablePreview();
  clearTimeout(sessionTimer);
  epoch++;
  busy = false;
  reauthNeeded = false;
  catalogRefreshNeeded = false;
  workspaceUser = null;
  tables = [];
  clearPlan();
  el("workspace").hidden = true;
  el("catalog").replaceChildren();
  for (const id of ["table-id","name","file","csv-paste","version","quote"]) el(id).value = "";
  el("clear-file").hidden = true;
  el("row").value = "1";
}
function controls() {
  start.disabled = authBusy || !!challenge || !!auth.currentUser;
  factor.hidden = !challenge;
  el("logout").hidden = !auth.currentUser;
  const locked = busy || authBusy || !!challenge;
  el("logout").disabled = locked;
  el("reauth").hidden = !reauthNeeded || !auth.currentUser;
  el("reauth").disabled = locked;
  for (const id of ["reload","read","material-open","table-id","name","file","csv-paste","clear-file","version","row"]) el(id).disabled = locked;
  for (const id of ["inspect","save"]) el(id).disabled = locked || reauthNeeded || catalogRefreshNeeded;
  for (const button of el("catalog").querySelectorAll("button")) button.disabled = locked;
  for (const button of factor.querySelectorAll("button")) button.disabled = authBusy;
}
function describe(error) {
  const labels = {
    version_changed:"版が変わりました。一覧を読み直してから確認し直してください。",
    recent_auth_required:"保存には直近5分以内の本人確認が必要です。",
    owner_totp_required:"本人の Google＋6桁認証が必要です。",
    authentication_required:"ログインが必要です。",
    not_found:"その表・版・行は見つかりません。",
    csv_unavailable:"保存口を利用できません。",
    http_404:"保存口はまだ利用できません。公開・接続を確認してください。"
  };
  return labels[error.message] ?? error.message;
}
const rejectedSession = error => ["authentication_required","owner_totp_required","http_401",
  "auth/user-token-expired","auth/user-disabled","auth/invalid-user-token"].includes(error.message)
  || ["auth/user-token-expired","auth/user-disabled","auth/invalid-user-token"].includes(error.code);
async function leave(message = "ログアウトしました。") {
  challenge = null;
  code.value = "";
  clear();
  try { await signOut(auth); say(message); }
  catch { say("ログアウトを完了できません。もう一度お試しください。"); }
  controls();
}
async function tokenFor(user) {
  const id = epoch;
  const result = await user.getIdTokenResult();
  if (!active || auth.currentUser !== user || epoch !== id) throw Error("authentication_required");
  const claims = result.claims ?? {};
  const expires = Date.parse(result.expirationTime), now = Date.now();
  if (!Number.isFinite(expires) || expires <= now ||
      keepState(claims.auth_time, Math.floor(now / 1000)) !== "keep" ||
      claims.firebase?.sign_in_provider !== "google.com" ||
      claims.firebase?.sign_in_second_factor !== "totp") throw Error("owner_totp_required");
  clearTimeout(sessionTimer);
  sessionTimer = setTimeout(checkSession, expires - now);
  return result.token;
}
async function checkSession() {
  const user = auth.currentUser, id = epoch;
  if (!user || !active || document.hidden) return;
  try { await tokenFor(user); }
  catch (error) {
    if (id !== epoch || auth.currentUser !== user || !active) return;
    if (rejectedSession(error)) await leave("本人確認が切れました。もう一度ログインしてください。");
    else {
      clear();
      controls();
      say("本人確認を確認できませんでした。ページを開き直してください。");
    }
  }
}
async function call(user, payload) {
  return ownerCall(await tokenFor(user), payload);
}
function showTable(table, route = null) {
  return run(async (user, current) => {
    clearTablePreview();
    el("table-preview").hidden = false;
    el("table-preview-status").textContent = `${table.name} を読み込んでいます。`;
    try {
      let actual = table, entries;
      const old = route?.version !== undefined && route.version !== table.latestVersion;
      if (old) {
        const data = await call(user,{action:"csv-row",tableId:table.tableId,version:route.version,row:route.row});
        ({table:actual,entries}=historicalRow(data,route));
      } else {
        const values = await loadTableRows(table, payload => call(user, payload), current);
        entries = values.map((row,i)=>({number:i+1,values:row}));
      }
      if (!current()) return;
      if (route?.row && !entries.some(entry=>entry.number===route.row)) throw Error("その行は見つかりません。");
      const scroll = el("table-preview-scroll"), hint = el("table-preview-hint");
      function draw(displayTable, rows, visible) {
        if (!current()) return;
        scroll.replaceChildren(...(visible ? [makeTable(document,displayTable,rows)] : []));
        scroll.hidden = hint.hidden = !visible;
      }
      if(table.tableId === PILOT_ID) {
        const focus = el("table-focus-controls");
        focus.replaceChildren(mountPilot(document,{table:actual,entries,requestedRow:route?.row,
          href:window.location.href,rerender:draw}));
        focus.hidden = false;
        if (!old && table.tableId === MATERIAL_TABLE) el("material-panel").hidden = false;
        el("table-preview-status").textContent = old
          ? `${actual.name} v${actual.latestVersion} の参照行を表示中。最新版は表名をタップすると開けます。`
          : `${actual.name} v${actual.latestVersion}`;
      } else {
        draw(actual,entries.map(x=>x.values),true);
        el("table-preview-status").textContent = `${entries.length} 行・${actual.columns.length} 列`;
      }
    } catch (error) {
      if (rejectedSession(error)) throw error;
      if (current()) el("table-preview-status").textContent =
        `表を表示できませんでした。 ${describe(error)}`;
    }
  });
}
function chooseTable(table) {
  clearPlan();
  el("name").value = table.name;
  el("table-id").value = table.tableId;
  el("version").value = "";
  el("quote").value = "";
}
function catalogRoute(href, catalog) {
  const url = new URL(href);
  const ids = url.searchParams.getAll("table");
  if (ids.length !== 1) return null;
  const table = catalog.find(t => t.tableId === ids[0]) ??
    catalog.find(t => typeof t.alias === "string" && /^[a-z0-9]{5}$/.test(t.alias) && t.alias === ids[0]);
  if (!table) return null;
  if (table.tableId === PILOT_ID) {
    url.searchParams.set("table", table.tableId);
    return pilotRoute(url.href);
  }
  if (url.searchParams.has("version") || url.searchParams.has("row")) return null;
  return {tableId:table.tableId};
}
function renderCatalog(items) {
  clearTablePreview();
  if (!Array.isArray(items) || items.some(t => !/^[a-z0-9][a-z0-9-]{0,39}$/.test(t.tableId) ||
      typeof t.name !== "string" || !Number.isInteger(t.latestVersion))) throw Error("一覧の形式が不正です。");
  tables = items;
  el("catalog").replaceChildren(...tables.map(t => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    const alias = typeof t.alias === "string" && /^[a-z0-9]{5}$/.test(t.alias) ? `${t.alias} ` : "";
    button.textContent = `${alias}${t.name}（${t.tableId} / v${t.latestVersion}）`;
    button.disabled = busy;
    button.onclick = () => {
      if (busy) return;
      chooseTable(t);
      if (t.tableId === PILOT_ID) {
        window.history.replaceState(null,"",rowLink(window.location.href,{}));
      } else {
        const url = new URL(window.location.href); url.search = ""; url.hash = "";
        if (alias) url.searchParams.set("table",t.alias);
        window.history.replaceState(null,"",url.href);
      }
      return showTable(t);
    };
    item.append(button);
    return item;
  }));
}
async function run(work, writing = false) {
  const user = auth.currentUser, id = epoch;
  if (busy || authBusy || challenge || !user) return;
  busy = true;
  controls();
  const current = () => epoch === id && auth.currentUser === user;
  try { await work(user,current); }
  catch(error) {
    if (current() && error.message === "recent_auth_required") {
      clearPlan();
      reauthNeeded = true;
      say("保存の本人確認が必要です。入力は残しています。6桁で再確認し、改めて件数確認してください。");
    } else if (current() && rejectedSession(error)) {
      await leave(writing ? "本人確認が切れました。再送せず、ログイン後に一覧を読み直してください。"
                          : "本人確認が切れました。もう一度ログインしてください。");
    } else if (current()) {
      if (writing) catalogRefreshNeeded = true;
      say(writing ? `保存を確認できません。再送せず、一覧を読み直してください。 ${describe(error)}` : describe(error));
    }
  } finally {
    if (current()) { busy = false; controls(); }
  }
}
async function refresh() {
  if (!active || document.hidden || authBusy || challenge) return;
  clear(); controls();
  if (!auth.currentUser) { if (!challenge && !authBusy) say("Google と認証アプリの6桁でログインしてください。"); return; }
  await run(async (user,current) => {
    const data = await call(user);
    if (!current()) return;
    renderCatalog(data.tables);
    workspaceUser = user;
    el("workspace").hidden = false;
    say("本人用の一覧を開きました。");
  });
  const route = catalogRoute(window.location.href,tables);
  if(route && active && auth.currentUser && !el("workspace").hidden) {
    const chosen = tables.find(t=>t.tableId===route.tableId);
    if(chosen){
      chooseTable(chosen);
      await showTable(chosen, route);
      if (new URL(window.location.href).searchParams.get("material") === MATERIAL_ID &&
          !el("material-panel").hidden) await openMaterial();
    }
  }
}
function openMaterial() {
  return run(async (user,current) => {
    if (el("material-panel").hidden) return;
    el("material-status").textContent = "関連資料を読み込んでいます。";
    el("material-body").replaceChildren();
    try {
      const material = materialFrom(await call(user,{action:"material-get",tableId:MATERIAL_TABLE,materialId:MATERIAL_ID}));
      if (!current() || el("material-panel").hidden) return;
      el("material-body").replaceChildren(renderMaterial(document,material));
      el("material-status").textContent = "図を表示しました。";
      const url = new URL(window.location.href);
      url.searchParams.set("table",MATERIAL_TABLE);
      url.searchParams.set("material",MATERIAL_ID);
      window.history.replaceState(null,"",url.href);
    } catch(error) {
      if(rejectedSession(error)) throw error;
      if(current()) el("material-status").textContent = error.message === "not_found"
        ? "この資料はまだ登録されていません。"
        : "今はこの資料を開けません。";
    }
  });
}
el("material-open").onclick = openMaterial;
el("reload").onclick = () => run(async (user,current) => {
  if (workspaceUser !== user) { clear(); controls(); say("本人確認が変わりました。ページを開き直してください。"); return; }
  clearPlan();
  const data = await call(user);
  if (!current()) return;
  renderCatalog(data.tables);
  catalogRefreshNeeded = false;
  say("最新の一覧を読み直しました。入力は残しています。保存する場合は改めて件数を確認してください。");
});
el("file").addEventListener("change", () => { el("clear-file").hidden = !el("file").files.length; });
el("clear-file").onclick = () => { el("file").value = ""; el("clear-file").hidden = true; clearPlan(); };
for (const id of ["table-id","name","file","csv-paste"]) {
  el(id).addEventListener("input", clearPlan);
  el(id).addEventListener("change", clearPlan);
}
el("inspect").onclick = () => run(async (user,current) => {
  if (catalogRefreshNeeded) return;
  if (reauthNeeded) return;
  clearPlan();
  const seq = edit, file = el("file").files[0];
  const csv = await readCsvInput(file, el("csv-paste").value);
  if (!current() || seq !== edit) return;
  const input = importPlan({tableId:el("table-id").value,name:el("name").value,csv},tables);
  const summary = await call(user,input);
  if (!current() || seq !== edit) return;
  plan = commitPlan(input,summary);
  el("plan").textContent = `${summary.name} / v${summary.version} / ${summary.rowCount}行 / 列：${summary.columns.join("・")}`;
  el("save").hidden = false;
  say("件数と列を確認してください。まだ保存していません。");
});
el("save").onclick = () => run(async (user,current) => {
  if (catalogRefreshNeeded) return;
  if (!plan || reauthNeeded) return;
  const request = plan;
  clearPlan();
  const result = await call(user,request);
  if (!current()) return;
  if (result?.dryRun !== false || result?.tableId !== request.tableId || result.version !== request.expectedVersion+1)
    throw Error("保存応答が一致しません。");
  el("file").value = "";
  el("clear-file").hidden = true;
  el("csv-paste").value = "";
  try {
    const data = await call(user);
    if (!current()) return;
    renderCatalog(data.tables);
    say(`${result.name} v${result.version} を ${result.rowCount} 行保存しました。`);
  } catch (error) {
    if (!current()) return;
    if (rejectedSession(error)) {
      await leave("CSVは保存済みです。本人確認が切れました。ログイン後に一覧を読み直してください。");
      return;
    }
    catalogRefreshNeeded = true;
    if (error.message === "recent_auth_required") reauthNeeded = true;
    clearTablePreview();
    tables = [];
    el("catalog").replaceChildren();
    say("CSVは保存済みです。一覧を読み直せませんでした。再送せず、一覧を読み直してください。");
  }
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
function recentOwnerToken(result, uid, now) {
  const c = result?.claims, expires = Date.parse(result?.expirationTime), seconds = Math.floor(now / 1000);
  return !!c && c.sub === uid && c.email_verified === true && Number.isFinite(expires) && expires > now &&
    Number.isSafeInteger(c.auth_time) && c.auth_time > 0 && seconds - c.auth_time >= -5 && seconds - c.auth_time <= 300 &&
    c.firebase?.sign_in_provider === "google.com" && c.firebase?.sign_in_second_factor === "totp";
}
async function finishRecent(attempt, credential) {
  const {user, id} = attempt;
  if (!active || epoch !== id || auth.currentUser !== user || credential?.user?.uid !== user.uid) {
    if (auth.currentUser !== user) clear();
    return false;
  }
  const result = await user.getIdTokenResult();
  if (!active || epoch !== id || auth.currentUser !== user || !recentOwnerToken(result,user.uid,Date.now())) return false;
  reauthNeeded = false;
  clearPlan();
  say("6桁を確認しました。入力は残っています。改めて件数確認してから保存してください。");
  return true;
}
el("reauth").onclick = async () => {
  const user = auth.currentUser, id = epoch;
  if (!reauthNeeded || !user || !active || busy || authBusy || challenge) return;
  authBusy = true; controls();
  try {
    await reauthenticateWithPopup(user,provider);
    // 6桁の追加確認が実際に起きた場合だけ、この再認証完了を認める。
    if (auth.currentUser !== user) clear();
    else if (active && epoch === id) say("6桁の再確認が必要です。入力は残しています。");
  } catch (err) {
    if (!active || epoch !== id || auth.currentUser !== user) { if (auth.currentUser !== user) clear(); }
    else if (err.code === "auth/multi-factor-auth-required") {
      const resolver = getMultiFactorResolver(auth,err);
      const hint = resolver.hints.find(h=>h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
      if (hint) challenge = {resolver,uid:hint.uid,reauth:{user,id}};
      say(challenge ? "認証アプリの6桁を入力してください。" : "6桁を再確認できませんでした。");
    } else say("本人確認を完了できませんでした。入力は残しています。");
  } finally { authBusy = false; controls(); if (challenge) code.focus(); }
};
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
  } finally { authBusy = false; controls(); if (challenge) code.focus(); }
};
submitWhenComplete(code, factor);
factor.onsubmit = async event => {
  event.preventDefault();
  if (authBusy || !challenge || !/^[0-9]{6}$/.test(code.value)) return;
  authBusy = true; controls();
  say("6桁を確認しています。");
  const digits = code.value; code.value = "";
  const attempt = challenge;
  try {
    const credential = await attempt.resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(attempt.uid,digits));
    if (challenge !== attempt) return;
    challenge = null;
    if (attempt.reauth && !await finishRecent(attempt.reauth,credential)) {
      if (active && epoch === attempt.reauth.id) say("本人確認を完了できませんでした。入力は残しています。");
    }
  } catch(err) {
    if (err.code !== "auth/invalid-verification-code") challenge = null;
    say("6桁を確認できませんでした。");
  } finally { authBusy = false; controls(); if (challenge) code.focus(); }
  if (!attempt.reauth && auth.currentUser) await refresh();
};
el("cancel").onclick = () => { const wasRecent = !!challenge?.reauth; challenge = null; code.value = ""; controls(); say("取り消しました。"); (wasRecent ? el("reauth") : start).focus(); };
el("logout").onclick = () => leave();
window.addEventListener("pagehide", () => { active = false; if (challenge?.reauth) { challenge = null; code.value = ""; } clear(); });
window.addEventListener("pageshow", () => {
  const returning = !active; active = true;
  if (returning) refresh();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && active && !authBusy && !challenge && auth.currentUser) {
    if (el("workspace").hidden && !busy) refresh();
    else checkSession();
  }
});
onAuthStateChanged(auth, () => { if (!authBusy) refresh(); });
