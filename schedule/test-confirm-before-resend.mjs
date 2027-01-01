import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(process.argv[2]??new URL('./schedule.js',import.meta.url),'utf8');
const html=readFileSync(process.argv[3]??new URL('./index.html',import.meta.url),'utf8');
assert.match(html,/id="reload-list" hidden disabled/);
const code=source.slice(source.indexOf('let busy='));
const date="2027-02-07", data={script:"backup-check",candidates:[{date,round:1,available:true}],requests:[]};
const recorded={...data,requests:[{date,assignee:"koma",state:"unreceived",requestedAt:"2027-01-01T00:00:00Z"}]};
function fixture(sequence){
 const nodes=new Map(),E=id=>{if(!nodes.has(id))nodes.set(id,{textContent:"",hidden:false,disabled:false,replaceChildren(){},append(){},addEventListener(){},querySelectorAll(){return []}});return nodes.get(id)};
 const requests=[],fresh={currentUser:{uid:"fake"}}, ctx=vm.createContext({E,fresh,document:{createElement:()=>({append(){},addEventListener(){}})},
 newApi:async p=>{requests.push(p.action);if(!sequence.length)throw Error("unexpected request");const n=sequence.shift();if(n instanceof Error)throw n;return n},
 onAuthStateChanged(){},RequestError:class extends Error{constructor(status,code){super(code);this.status=status;this.code=code}}});
 vm.runInContext(code+'\nthis.choose=d=>{signed=true;dataset='+JSON.stringify(data)+';picked=d;controls()};this.state=()=>({picked,reconcileNeeded,refreshNeeded,dataset});',ctx);
 ctx.choose(date);return {E,ctx,requests};
}
const error=(status,code)=>Object.assign(Error(code),{status,code});
{
 const f=fixture([Error("timeout"),recorded]);await f.E("koma").onclick();
 assert.equal(f.ctx.state().reconcileNeeded,true);assert.equal(f.E("koma").disabled,true);assert.equal(f.E("reload-list").hidden,false);assert.match(f.E("status").textContent,/保存結果が確認できません/);
 await f.E("koma").onclick();assert.deepEqual(f.requests,["schedule-add"]);
 await f.E("reload-list").onclick();assert.deepEqual(f.requests,["schedule-add","schedule-list"]);assert.equal(f.ctx.state().reconcileNeeded,false);assert.equal(f.ctx.state().dataset.requests.length,1);assert.equal(f.E("koma").disabled,true);console.log("PASS unknown save blocks retry until authoritative list");
}
{
 const f=fixture([{saved:true,date},Error("failed read"),data]);await f.E("koma").onclick();assert.match(f.E("status").textContent,/保存済み/);assert.equal(f.ctx.state().reconcileNeeded,true);
 await f.E("reload-list").onclick();assert.deepEqual(f.requests,["schedule-add","schedule-list","schedule-list"]);assert.equal(f.ctx.state().reconcileNeeded,false);console.log("PASS confirmed save but failed refresh blocks duplicate");
}
{
 const f=fixture([error(409,"conflict"),Error("read error"),recorded]);await f.E("koma").onclick();assert.equal(f.ctx.state().reconcileNeeded,true);assert.equal(f.E("koma").disabled,true);await f.E("reload-list").onclick();
 assert.deepEqual(f.requests,["schedule-add","schedule-list","schedule-list"]);assert.equal(f.ctx.state().reconcileNeeded,false);console.log("PASS conflict plus failed refresh can reconcile");
}
{
 const f=fixture([Error("timeout"),Error("failed read"),data]);await f.E("koma").onclick();await f.E("reload-list").onclick();assert.equal(f.ctx.state().reconcileNeeded,true);
 await f.E("koma").onclick();await f.E("reload-list").onclick();assert.equal(f.ctx.state().reconcileNeeded,false);assert.equal(f.ctx.state().picked,null);assert.deepEqual(f.requests,["schedule-add","schedule-list","schedule-list"]);console.log("PASS unsuccessful reconcile stays blocked; no resend after success");
}
{
 const f=fixture([error(403,"recent_auth_required")]);await f.E("koma").onclick();assert.equal(f.ctx.state().picked,date);assert.equal(f.ctx.state().refreshNeeded,true);assert.equal(f.ctx.state().reconcileNeeded,false);console.log("PASS known auth refusal keeps selection for explicit login");
}
{
 const f=fixture([{saved:true,date},recorded]);await f.E("koma").onclick();assert.equal(f.ctx.state().reconcileNeeded,false);assert.equal(f.E("reload-list").hidden,true);assert.match(f.E("status").textContent,/記録しました/);console.log("PASS normal confirmed save unchanged");
}
