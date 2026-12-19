export const MATERIAL_ID = "electricity-billing-host-flow";
export const MATERIAL_TABLE = "payment-methods";
const AREA_MARKS = [
  ["aa100", "使用量・料金計算"],
  ["aa200", "請求"],
  ["aa300", "収納・消込"]
];
const kinds={external:"外部",interface:"IF",dataset:"DS",job:"JOB",db:"DB"};
const short=(x,n)=>typeof x==="string"&&x.trim().length>0&&x.length<=n&&!x.includes("\0");
const blocks=(x,empty=false)=>Array.isArray(x)&&x.length<11&&(empty||x.length>0)&&x.every(n=>
  n&&Object.hasOwn(kinds,n.kind)&&short(n.label,100)&&short(n.detail,300));
export function materialFrom(data) {
  const m=data?.material;
  if (m?.materialId!==MATERIAL_ID||m.kind!=="job-flow"||m.state!=="draft"||
      !Number.isSafeInteger(m.revision)||m.revision<1||!short(m.title,120)||!short(m.summary,500)||
      m.source?.tableId!==MATERIAL_TABLE||!Number.isSafeInteger(m.source?.version)||m.source.version<1||
      !Array.isArray(m.lanes)||m.lanes.length!==4||
      !m.lanes.every(n=>n&&short(n.id,48)&&short(n.title,60)&&short(n.lead,250)&&blocks(n.outbound,true)&&blocks(n.inbound))||
      new Set(m.lanes.map(x=>x.id)).size!==4||!blocks(m.common)||!blocks(m.upstream)||
      !Array.isArray(m.checks)||!m.checks.length||m.checks.length>8||!m.checks.every(x=>short(x,140))||
      m.original?.name!=="electricity-retailer-system-flow.html"||m.original?.mediaType!=="text/html"||
      !short(m.original?.text,32768)||new TextEncoder().encode(m.original.text).length>32768)
    throw Error("図の資料データを読み取れません。");
  return m;
}
function element(doc, tag, text, cls) {
  const node=doc.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;
}
function flow(doc, nodes) {
  const result=element(doc,"ol",undefined,"material-flow");
  for (const item of nodes) {
    const li=element(doc,"li",undefined,"material-step");
    li.append(element(doc,"small",kinds[item.kind],"material-tag"),
      element(doc,"strong",item.label),element(doc,"p",item.detail));
    result.append(li);
  }
  return result;
}
export function renderMaterial(doc, m) {
  const root=element(doc,"div",undefined,"material-card");
  root.append(element(doc,"p",`仮案 · 資料 v${m.revision} · 参照元「支払い方法」v${m.source.version}`,"material-meta"),
    element(doc,"h3",m.title),element(doc,"p",m.summary));
  const legend=element(doc,"p","IF＝受け渡し／DS＝データセット／JOB＝処理／DB＝記録先","material-meta");
  const lanes=element(doc,"div",undefined,"material-lanes");
  for(const lane of m.lanes) {
    const panel=element(doc,"section",undefined,"material-lane");
    panel.append(element(doc,"h4",lane.title),element(doc,"p",lane.lead));
    if(lane.outbound.length)panel.append(element(doc,"h5","先行処理・依頼"),flow(doc,lane.outbound));
    else panel.append(element(doc,"p","局から銀行への振替依頼なし","material-meta"));
    panel.append(element(doc,"h5","結果の受け取り"),flow(doc,lane.inbound));
    lanes.append(panel);
  }
  const checks=element(doc,"ul");
  for(const check of m.checks)checks.append(element(doc,"li",check));
  const download=element(doc,"button","元のHTMLをダウンロード");
  download.type="button";
  download.onclick=()=>{
    // Download only; never render user-supplied HTML into a2's document/origin.
    const url=URL.createObjectURL(new Blob([m.original.text],{type:"text/plain;charset=utf-8"}));
    const link=doc.createElement("a");link.href=url;link.download=m.original.name;
    doc.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  };
  root.append(legend);
  // These assignments document the verified draft revision, not generic job order.
  if (m.revision === 1 && m.upstream.length === 3 &&
      m.upstream.map(node=>node.kind).join(",") === "interface,job,db") {
    const links=element(doc,"nav",undefined,"material-area-links");
    links.setAttribute("aria-label","業務領域");
    const contents=[ [flow(doc,m.upstream.slice(0,2))], [flow(doc,m.upstream.slice(2))],
      [lanes,element(doc,"h5","共通処理（案）"),flow(doc,m.common)] ];
    const sections=AREA_MARKS.map(([id,name],i)=>{
      const section=element(doc,"section",undefined,"material-area");
      const heading=element(doc,"h4",`${id}｜${name}`);
      heading.id="material-"+id;
      section.setAttribute("aria-labelledby",heading.id);
      const link=element(doc,"a",`${id} ${name}`);
      link.href="#"+heading.id;
      links.append(link);
      section.append(heading,...contents[i]);
      return section;
    });
    root.append(links,...sections);
  } else {
    root.append(element(doc,"h4","使用量の取込から請求確定まで"),flow(doc,m.upstream),lanes,
      element(doc,"h4","共通処理（案）"),flow(doc,m.common));
  }
  root.append(element(doc,"h4","実物で確認するところ"),checks,download);
  return root;
}
