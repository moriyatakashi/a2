import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const src=readFileSync(process.argv[2]??new URL('./daily-score.js',import.meta.url),'utf8');
const cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+a.length));
const show= cut('async function show(', 'function loadRecord(');
const perform=cut('async function perform(', 'E("form").onsubmit');
function mock({readFail=false,writeFail=false,oldNeeded=false}={}){
 const els=new Map(), E=id=>{if(!els.has(id))els.set(id,{value:'',hidden:false,textContent:'',replaceChildren(){},append(){},setCustomValidity(){}});return els.get(id)};
 let writes=0, oldWrites=0, reads=0;
 const pending={ownerUid:'fake',oldNeeded,oldDone:false,record:{date:'2027-01-01',requestId:'fake-1'}};
 const ctx=vm.createContext({E,epoch:0,fresh:{currentUser:{uid:'fake'}},pending,editing:null,score:null,customPoints:E('custom-points'),renderScores(){},controls(){},assertPendingOwner(){},newApi:async()=>{writes++;if(writeFail)throw Error('save failed');return {record:{requestId:'fake-1'}}},writeOld:async()=>{oldWrites++},records:async()=>{reads++;if(readFail)throw Error('refresh failed');return []},linkText:()=> '通常のエラー'});
 vm.runInContext(show+'\n'+perform+'\nthis.runShow=show;this.runPerform=perform;',ctx);
 return {E,ctx,counts:()=>[writes,oldWrites,reads]};
}
{
 const t=mock({readFail:true,oldNeeded:true});await t.ctx.runPerform();
 assert.deepEqual(t.counts(),[1,1,1]);assert.equal(t.ctx.pending,null);
 assert.equal(t.E('content').hidden,true);
 assert.match(t.E('status').textContent,/記録は保存済み/);console.log('PASS: both writes confirmed, failed refresh still reports saved');
}
{
 const t=mock({readFail:true});await t.ctx.runShow();
 assert.equal(t.E('status').textContent,'通常のエラー');assert.deepEqual(t.counts(),[0,0,1]);console.log('PASS: normal read failure never reports saved');
}
{
 const t=mock();await t.ctx.runPerform();
 assert.equal(t.E('content').hidden,false);assert.match(t.E('result').textContent,/新：保存済み/);assert.equal(t.E('status').textContent,'');assert.deepEqual(t.counts(),[1,0,1]);console.log('PASS: normal save and refresh unchanged');
}
{
 const t=mock({writeFail:true,oldNeeded:true});await t.ctx.runPerform();
 assert.notEqual(t.ctx.pending,null);assert.match(t.E('result').textContent,/新：未確認/);assert.deepEqual(t.counts(),[1,0,0]);console.log('PASS: failed write never reports saved or refreshes');
}
