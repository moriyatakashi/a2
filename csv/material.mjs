export const MATERIAL_ID = "electricity-billing-host-flow";
export const MATERIAL_TABLE = "payment-methods";
const AREA_MARKS = [
  ["aa050", "顧客・契約異動"],
  ["aa100", "使用量・料金計算"],
  ["aa200", "請求"],
  ["aa300", "収納・消込"],
  ["aa400", "会計・入金照合"]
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
    const contract=[
      {kind:"job",label:"契約異動の受付",detail:"引っ越し等に伴う開始・停止や変更を受け付ける。"},
      {kind:"job",label:"契約異動の確認・登録",detail:"供給地点、契約、開始・停止・変更の適用日を確認する。"},
      {kind:"db",label:"契約DB",detail:"適用日付きで反映し、aa100の料金計算に渡す。"}
    ];
    const metering=[
      {...m.upstream[0],label:"検針データ受信IF",detail:"送配電側から対象地点・期間・使用量の計量結果を受け取る想定。"},
      {kind:"job",label:"検針データ取込JOB",detail:"地点・期間・使用量を検証し、欠落や重複を確認する。"},
      m.upstream[1]
    ];
    const exception=element(doc,"details",undefined,"material-branch");
    exception.append(element(doc,"summary","本流とは別：未収時の督促（案）"),
      element(doc,"p","支払期限を過ぎた未収の請求を抽出し、未取込・未照合の入金や対象外条件を確認してから案内する。入金が確認できたら督促対象から外す。"));
    const report=element(doc,"details",undefined,"material-branch");
    report.append(element(doc,"summary","本流とは別：収納日計表（案）"),
      element(doc,"p","収納明細 → 日次集計JOB → 収納日計表。収納日ごとにルート別の件数・金額を集計し、消込済みと未照合を分ける。取込日や会社への入金日とは区別する。"));
    const accounting=[
      {kind:"interface",label:"会計連携IF",detail:"aa300の収納・消込実績を、日計などの形で会計側へ渡す。"},
      {kind:"dataset",label:"銀行明細・精算明細",detail:"実際に会社口座へ入金された日と金額を受け取る。"},
      {kind:"job",label:"精算入金照合JOB",detail:"収納・消込実績と精算入金を突合し、手数料、差額、未入金などを分ける。"},
      {kind:"db",label:"会計DB・照合履歴",detail:"金額、処理日、照合結果と根拠を記録する。"}
    ];
    const writeOff=element(doc,"details",undefined,"material-branch");
    writeOff.append(element(doc,"summary","収納とは別：貸倒処理（案）"),
      element(doc,"p","aa300の未収管理で回収不能と判断し、承認を受けたものだけ会計へ連携する。支払済みにはせず、理由・承認・処理履歴を別に残す。"));
    const contractService=element(doc,"details",undefined,"material-branch");
    contractService.append(element(doc,"summary","引っ越し：使用開始・使用停止（案）"),
      element(doc,"p","顧客の申込みを小売側が受けて契約の適用日を登録します。送配電側の作業が必要なときは、小売側で依頼し、結果を確認します。止まっていた地点を新規契約に伴って使えるようにする手続きは「再点」と呼ぶ例があります。"));
    const suspendedService=element(doc,"details",undefined,"material-branch");
    suspendedService.append(element(doc,"summary","督促とは別：供給停止・供給再開（案）"),
      element(doc,"p","未払い等による供給停止・再開は、対象・状況・必要な確認を経た別の分岐です。小売側は依頼・結果を管理し、実際の停止・再開は送配電側の作業として分けます。"));
    const contents=[
      [element(doc,"p","顧客からの申込みで変わる契約を記録します。"),flow(doc,contract),contractService],
      [element(doc,"p","aa050の契約条件と、送配電側の検針データが、料金計算で合流します。"),flow(doc,metering)],
      [flow(doc,m.upstream.slice(2))],
      [lanes,element(doc,"h5","共通処理（案）"),flow(doc,m.common),report,exception,suspendedService],
      [element(doc,"p","請求への消込と、会社口座への資金入金・会計記録は別に追います。"),flow(doc,accounting),writeOff]
    ];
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
