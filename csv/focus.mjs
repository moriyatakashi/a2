// The first ID page is intentionally limited to one table.
export const PILOT_ID = "payment-methods";
const FIRST_COLS = ["区分","指示・開始する側","局が受け取る結果"];

export function pilotRoute(href) {
  const p = new URL(href).searchParams;
  if (p.get("table") !== PILOT_ID) return null;
  const version = p.get("version"), row = p.get("row");
  const integer = (value, digits) => typeof value === "string" &&
    new RegExp("^[1-9][0-9]{0," + (digits - 1) + "}$").test(value) ? Number(value) : null;
  const v = integer(version, 6), n = integer(row, 3);
  if (version !== null || row !== null) {
    if (v === null || n === null || n > 100) return null;
    return {tableId:PILOT_ID, version:v, row:n};
  }
  return {tableId:PILOT_ID};
}

export function rowLink(href, route) {
  const url = new URL(href);
  url.search = ""; url.hash = "";
  url.searchParams.set("table", PILOT_ID);
  if (route.version !== undefined && route.row !== undefined) {
    url.searchParams.set("version", String(route.version));
    url.searchParams.set("row", String(route.row));
  }
  return url.href;
}

export function initialColumns(columns) {
  const chosen = columns.map((_,i)=>i).filter(i=>FIRST_COLS.includes(columns[i]));
  return chosen.length === FIRST_COLS.length ? chosen : columns.map((_,i)=>i);
}

export function projectTable(table, entries, colIndices, rowNumbers) {
  const wanted = new Set(rowNumbers), visible = entries.filter(item => wanted.has(item.number));
  return {
    table: {...table, columns:colIndices.map(i=>table.columns[i])},
    rows:visible.map(item=>colIndices.map(i=>item.values[i]))
  };
}

export function historicalRow(data, route) {
  if (data?.tableId !== PILOT_ID || data?.version !== route.version || data?.row !== route.row ||
      typeof data.name !== "string" || !Array.isArray(data.columns) || !data.columns.length ||
      data.columns.length > 40 || !Array.isArray(data.values) || data.values.length !== data.columns.length ||
      data.columns.some(x=>typeof x!=="string") || data.values.some(x=>typeof x!=="string"))
    throw Error("参照先の行が一致しません。");
  return {
    table:{tableId:PILOT_ID,name:data.name,latestVersion:route.version,columns:data.columns,rowCount:1},
    entries:[{number:route.row,values:data.values}]
  };
}

export function mountPilot(doc, {table,entries,requestedRow,href,rerender}) {
  const root=doc.createElement("div"), details=doc.createElement("details"), summary=doc.createElement("summary");
  const columnGroup=doc.createElement("fieldset"), rowGroup=doc.createElement("fieldset");
  const status=doc.createElement("p"), refGroup=doc.createElement("div");
  function makeChecks(group,title,items,name,checked) {
    const legend=doc.createElement("legend"); legend.textContent=title; group.append(legend);
    return items.map((item,i)=>{
      const label=doc.createElement("label"), input=doc.createElement("input");
      input.type="checkbox"; input.name=name; input.checked=checked.includes(i);
      input.addEventListener("change",draw);
      label.append(input,doc.createTextNode(" "+item));group.append(label);
      return input;
    });
  }
  const category=table.columns.indexOf("区分");
  const rowLabels=entries.map(entry => category < 0 ? String(entry.number) :
    `${entry.number}：${entry.values[category]}`);
  const columnChecks=makeChecks(columnGroup,"表示する列",table.columns,"columns",initialColumns(table.columns));
  const rowChecks=makeChecks(rowGroup,"表示する行",rowLabels,"rows",entries.map((_,i)=>i));
  const all=doc.createElement("button");
  all.type="button"; all.textContent="全列・全行を表示";
  all.onclick=()=>{for(const box of [...columnChecks,...rowChecks])box.checked=true; draw();};
  summary.textContent="表示する列・行を選ぶ"; details.append(summary,all,columnGroup,rowGroup);
  const label=doc.createElement("label"), select=doc.createElement("select");
  label.append(doc.createTextNode("議論で指す行 "),select);
  for(const [i,entry] of entries.entries()){
    const option=doc.createElement("option");option.value=String(entry.number);
    option.textContent=rowLabels[i];select.append(option);
  }
  if(entries.some(e=>e.number===requestedRow))select.value=String(requestedRow);
  const link=doc.createElement("input"), copy=doc.createElement("button"), refStatus=doc.createElement("p");
  link.type="text";link.readOnly=true;link.setAttribute("aria-label","選んだ行の参照リンク");
  copy.type="button";copy.textContent="行のリンクをコピー";
  refStatus.setAttribute("role","status");
  function setReference(){
    const number=Number(select.value);
    link.value=rowLink(href,{version:table.latestVersion,row:number});
    refStatus.textContent="";
  }
  select.addEventListener("change",setReference);
  copy.onclick=async()=>{
    try {await navigator.clipboard.writeText(link.value);refStatus.textContent="行のリンクをコピーしました。";}
    catch {link.select();refStatus.textContent="リンクを選択しました。長押しなどでコピーしてください。";}
  };
  refGroup.append(label,link,copy,refStatus);
  status.setAttribute("role","status");
  root.append(refGroup,details,status);
  function draw(){
    const columns=columnChecks.map((box,i)=>box.checked?i:-1).filter(i=>i>=0);
    const rows=entries.filter((_,i)=>rowChecks[i].checked).map(e=>e.number);
    const view=projectTable(table,entries,columns,rows);
    status.textContent=`${view.rows.length}/${entries.length} 行・${columns.length}/${table.columns.length} 列を表示`;
    rerender(view.table,view.rows, columns.length>0&&view.rows.length>0);
  }
  setReference();draw();
  return root;
}
