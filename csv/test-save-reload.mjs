import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(process.argv[2]??new URL('./owner.mjs',import.meta.url),'utf8');
const extract=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
const fn=extract("async function run(","async function refresh(")+extract('el("reload").onclick =','el("file").addEventListener')+extract('el("save").onclick =','el("read").onclick =');
function fixture(sequence){
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{value:"",hidden:false,disabled:false,replaceChildren(){}});return nodes.get(id)};
 el("csv-paste").value="fake,draft";el("file").value="fake.csv";el("table-id").value="fake";
 const events=[],auth={currentUser:{uid:"fake"}};
 const scope={el,auth,call:async(user,payload)=>{events.push(payload?"write":"read");if(!sequence.length)throw Error("unexpected call");const r=sequence.shift();if(r instanceof Error)throw r;return r},rejectedSession:e=>e.message==="authentication_required",describe:e=>e.message,clearTablePreview(){},renderCatalog(){events.push("render")},say:m=>el("status").textContent=m};
 const names=Object.keys(scope);
 const j=new Function(...names,"let epoch=0,busy=false,authBusy=false,challenge=null,reauthNeeded=false,catalogRefreshNeeded=false,workspaceUser=auth.currentUser,tables=[],plan={tableId:'fake',expectedVersion:1};function clearPlan(){plan=null;}function clear(){epoch++;busy=false;el('csv-paste').value='';el('file').value='';}async function refresh(){el('csv-paste').value='';el('file').value='';}function controls(){el('inspect').disabled=busy||reauthNeeded||catalogRefreshNeeded;el('save').disabled=el('inspect').disabled;}async function leave(msg){epoch++;busy=false;auth.currentUser=null;el('csv-paste').value='';say(msg);controls();}"+fn+";return {state:()=>({catalogRefreshNeeded,reauthNeeded,plan}),resetPlan(){plan={tableId:'fake',expectedVersion:1}}}")(...Object.values(scope));
 return {...j,el,events,auth};
}
const saved={dryRun:false,tableId:"fake",version:2,name:"fixture",rowCount:2},list={tables:[]};
{
 const f=fixture([saved,Error("read failed"),list]);await f.el("save").onclick();
 assert.match(f.el("status").textContent,/CSVは保存済み/);assert.equal(f.el("csv-paste").value,"");assert.equal(f.state().catalogRefreshNeeded,true);assert.equal(f.el("inspect").disabled,true);
 f.resetPlan();await f.el("save").onclick();assert.deepEqual(f.events,["write","read"]);await f.el("reload").onclick();assert.deepEqual(f.events,["write","read","read","render"]);assert.equal(f.state().catalogRefreshNeeded,false);assert.equal(f.state().plan,null);console.log("PASS confirmed save, failed list read: no duplicate save");
}
{
 const f=fixture([Error("timeout"),Error("read failed"),list]);await f.el("save").onclick();
 assert.equal(f.el("csv-paste").value,"fake,draft");assert.equal(f.state().catalogRefreshNeeded,true);await f.el("reload").onclick();assert.equal(f.state().catalogRefreshNeeded,true);await f.el("reload").onclick();assert.equal(f.state().catalogRefreshNeeded,false);assert.equal(f.el("file").value,"fake.csv");assert.equal(f.el("csv-paste").value,"fake,draft");assert.equal(f.state().plan,null);assert.deepEqual(f.events,["write","read","read","render"]);console.log("PASS unknown save preserves draft, requires verified reload");
}
{
 const f=fixture([saved,list]);await f.el("save").onclick();assert.match(f.el("status").textContent,/v2 を 2 行保存/);assert.equal(f.state().catalogRefreshNeeded,false);console.log("PASS normal save unchanged");
}
{
 const f=fixture([Error("recent_auth_required")]);await f.el("save").onclick();assert.equal(f.state().reauthNeeded,true);assert.equal(f.el("csv-paste").value,"fake,draft");assert.equal(f.state().catalogRefreshNeeded,false);console.log("PASS known reauthentication refusal preserves draft");
}
{
 const f=fixture([saved,Error("authentication_required")]);await f.el("save").onclick();assert.match(f.el("status").textContent,/CSVは保存済み/);assert.equal(f.auth.currentUser,null);console.log("PASS confirmed save with rejected session signs out");
}
{
 const f=fixture([list]);await f.el("reload").onclick();assert.equal(f.el("csv-paste").value,"fake,draft");assert.deepEqual(f.events,["read","render"]);assert.equal(f.state().plan,null);console.log("PASS same-session reload preserves input and invalidates plan");
}
{
 const f=fixture([]);f.auth.currentUser={uid:"other"};await f.el("reload").onclick();
 assert.equal(f.el("csv-paste").value,"");assert.deepEqual(f.events,[]);console.log("PASS different authenticated user never retains earlier draft");
}
