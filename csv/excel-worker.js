/* SheetJS runs in this worker, never on the sign-in page's main thread. */
importScripts("./vendor/xlsx-0.20.3.mini.min.js");
const maxFile = 2 * 1024 * 1024, maxExpanded = 16 * 1024 * 1024;
const maxVisible = 20, maxCell = 300;
let source, names;
function checkZip(bytes) {
  const v = new DataView(bytes);
  const u16 = n => v.getUint16(n, true), u32 = n => v.getUint32(n, true);
  if (v.byteLength > maxFile || v.byteLength < 22 || u32(0) !== 0x04034b50) throw Error();
  let end = v.byteLength - 22;
  while (end >= Math.max(0, v.byteLength - 65557) &&
      !(u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === v.byteLength)) end--;
  if (end < 0 || u32(end) !== 0x06054b50 || u16(end + 4) || u16(end + 6)) throw Error();
  const count = u16(end + 10), start = u32(end + 16);
  if (!count || count > 256 || count !== u16(end + 8) || start + u32(end + 12) !== end) throw Error();
  let pos = start, size = 0;
  const files = new Set(), utf8 = new TextDecoder("utf-8", {fatal:true});
  for (let i = 0; i < count; i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50 || u16(pos + 8) & 1) throw Error();
    const pathSize = u16(pos + 28), next = pos + 46 + pathSize + u16(pos + 30) + u16(pos + 32);
    if (!pathSize || next > end) throw Error();
    const path = utf8.decode(new Uint8Array(bytes, pos + 46, pathSize));
    if (files.has(path) || /vbaProject\.bin$/i.test(path)) throw Error();
    files.add(path);
    const compressed = u32(pos + 20), expanded = u32(pos + 24), local = u32(pos + 42);
    if (local + 30 > start || u32(local) !== 0x04034b50 ||
        local + 30 + u16(local + 26) + u16(local + 28) + compressed > start) throw Error();
    size += expanded;
    if (size > maxExpanded) throw Error();
    pos = next;
  }
  if (pos !== end || !files.has("[Content_Types].xml") || !files.has("xl/workbook.xml")) throw Error();
}
self.onmessage = ({data:{action, id, bytes, index}}) => {
  try {
    if (action === "open") {
      checkZip(bytes);
      const book = XLSX.read(new Uint8Array(bytes), {type:"array", bookSheets:true});
      names = book.SheetNames;
      if (!names.length || names.length > 100) throw Error();
      source = bytes;
      self.postMessage({id, names});
      return;
    }
    if (action !== "preview" || !source || !Number.isInteger(index) || !names[index]) throw Error();
    const sheet = XLSX.read(new Uint8Array(source), {type:"array", sheets:index, cellHTML:false, cellFormula:false}).Sheets[names[index]];
    if (!sheet?.["!ref"]) return self.postMessage({id, rows:[]});
    if (!Object.keys(sheet).some(key => !key.startsWith("!") && sheet[key]?.v != null && sheet[key].v !== ""))
      return self.postMessage({id, rows:[]});
    const {s,e} = XLSX.utils.decode_range(sheet["!ref"]);
    if (![s.r,s.c,e.r,e.c].every(i => Number.isInteger(i) && i >= 0) ||
        s.r > e.r || s.c > e.c || e.r > 1048575 || e.c > 16383) throw Error();
    let clipped = e.r - s.r >= maxVisible || e.c - s.c >= maxVisible;
    const rows = [];
    for (let r = s.r; r <= Math.min(e.r, s.r + maxVisible - 1); r++) {
      const row = [];
      for (let c = s.c; c <= Math.min(e.c, s.c + maxVisible - 1); c++) {
        const cell = sheet[XLSX.utils.encode_cell({r,c})];
        const text = String(cell?.w ?? cell?.v ?? "");
        if (text.length > maxCell) clipped = true;
        row.push(text.slice(0, maxCell));
      }
      rows.push(row);
    }
    self.postMessage({id, rows, firstRow:s.r, firstCol:s.c, clipped});
  } catch {
    self.postMessage({id, error:"この Excel を読み込めませんでした。暗号化されていない小さな .xlsx ファイルをお試しください。"});
  }
};
