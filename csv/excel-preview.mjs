const input = document.getElementById("excel-file");
const selector = document.getElementById("excel-selector");
const select = document.getElementById("excel-sheet");
const status = document.getElementById("excel-status");
const table = document.getElementById("excel-table");
const maxSize = 2 * 1024 * 1024;
let worker, timer, sequence = 0;

function clearTable() {
  table.replaceChildren();
  table.hidden = true;
}
function reset(clearFile = false) {
  sequence++;
  clearTimeout(timer);
  worker?.terminate();
  worker = undefined;
  selector.hidden = true;
  select.replaceChildren();
  clearTable();
  status.textContent = "";
  if (clearFile) input.value = "";
}
function fail(message) {
  reset(true);
  status.textContent = message;
}
function ask(action, fields = {}, transfer = []) {
  clearTimeout(timer);
  const id = ++sequence;
  timer = setTimeout(() => fail("読み込みが時間内に終わりませんでした。小さいファイルでお試しください。"), 8000);
  worker.postMessage({action, id, ...fields}, transfer);
}
function draw({rows, firstRow, firstCol, clipped}) {
  clearTable();
  if (!rows.length) {
    status.textContent = "表示できるセルがありません。";
    return;
  }
  const heading = table.createTHead().insertRow();
  const colLabel = n => n < 26 ? String.fromCharCode(65 + n) : colLabel(Math.floor(n / 26) - 1) + colLabel(n % 26);
  function header(row, value, scope) {
    const cell = document.createElement("th");
    cell.scope = scope;
    cell.textContent = value;
    row.append(cell);
  }
  header(heading, "行", "col");
  rows[0].forEach((_, i) => header(heading, colLabel(firstCol + i), "col"));
  const body = table.createTBody();
  rows.forEach((values, i) => {
    const row = body.insertRow();
    header(row, String(firstRow + i + 1), "row");
    for (const value of values) row.insertCell().textContent = value;
  });
  table.hidden = false;
  status.textContent = clipped ? "最大20行・20列、各セル最大300文字で表示しています。" : "プレビューのみ。送信・保存していません。";
}
select.addEventListener("change", () => {
  clearTable();
  if (!worker || select.value === "") return;
  status.textContent = "シートを読み込んでいます。";
  ask("preview", {index: Number(select.value)});
});
input.addEventListener("change", async () => {
  const file = input.files[0];
  reset();
  if (!file) return;
  if (!/\.xlsx$/i.test(file.name) || file.size === 0 || file.size > maxSize) {
    fail("2 MiB以内の .xlsx ファイルを選んでください。");
    return;
  }
  const started = sequence;
  status.textContent = "ファイルを読み込んでいます。";
  try {
    const bytes = await file.arrayBuffer();
    if (started !== sequence) return;
    worker = new Worker(new URL("./excel-worker.js", import.meta.url));
    worker.onerror = () => fail("Excelを読み込めませんでした。");
    worker.onmessage = ({data}) => {
      if (data.id !== sequence) return;
      clearTimeout(timer);
      if (data.error) return fail(data.error);
      if (data.names) {
        data.names.forEach((name, index) => select.add(new Option(name, String(index))));
        selector.hidden = false;
        select.dispatchEvent(new Event("change"));
      } else draw(data);
    };
    ask("open", {bytes}, [bytes]);
  } catch {
    if (started === sequence) fail("Excelを読み込めませんでした。");
  }
});
document.getElementById("excel-preview").addEventListener("excel-reset", () => reset(true));
