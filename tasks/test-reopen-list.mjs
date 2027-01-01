import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(process.argv[2]??new URL('./auth.js',import.meta.url),'utf8');
const html=readFileSync(process.argv[3]??new URL('./index.html',import.meta.url),'utf8');
assert.match(html,/id="reopen-list" type="button" hidden disabled/);
const code=source.slice(source.indexOf('const el = id'));
function fixture({signed=true,invalid=false,forbidden=false,fail=false,delay=false,logoutDelay=false}={}){
 const n=new Map(), el=id=>{if(!n.has(id))n.set(id,{hidden:false,disabled:false,value:'',textContent:'',events:{},querySelectorAll:()=>[],addEventListener(k,fn){this.events[k]=fn},focus(){this.focused=true}});return n.get(id)};
 let reads=0,shows=0,resolveRead,resolveLogout,clock=0, failNext=fail;
 const user={getIdTokenResult:async()=>({claims:{auth_time:1,firebase:{sign_in_provider:'google.com',sign_in_second_factor:invalid?'wrong':'totp'}},expirationTime:new Date(Date.now()+300000).toISOString(),token:'fictional'})};
 const auth={currentUser:signed?user:null};
 const context=vm.createContext({auth,document:{getElementById:el,hidden:false,addEventListener(){}},window:{addEventListener(){}},
  bindTable:()=>({clear(){},show(){shows++}}),rowsFor:v=>v,detailsFor:()=>({}),parseTasks:()=>['fake'],keepState:()=>'keep',
  submitWhenComplete(){},onAuthStateChanged(){},signOut:async()=>{if(logoutDelay)await new Promise(r=>{resolveLogout=r});auth.currentUser=null},provider:{},ENDPOINT:'https://example.invalid',AbortSignal,
  setTimeout:()=>++clock,clearTimeout(){},
  fetch:async()=>{reads++;if(failNext){failNext=false;throw Error('fictional network failure')}if(delay)await new Promise(r=>{resolveRead=r});return {ok:!forbidden,status:forbidden?403:200,json:async()=>[]}}
 });
 vm.runInContext(code+'\nthis.runRefresh=refresh;this.runControls=controls;',context);
 return {el,ctx:context,counts:()=>[reads,shows],release:()=>resolveRead?.(),releaseLogout:()=>resolveLogout?.()};
}
{
 const t=fixture();await t.ctx.runRefresh();assert.equal(t.el('list').hidden,false);
 t.el('close-list').events.click();assert.equal(t.el('list').hidden,true);assert.equal(t.el('reopen-list').focused,true);
 assert.equal(t.el('reopen-list').hidden,false);await t.el('reopen-list').events.click();
 assert.equal(t.el('list').hidden,false);assert.deepEqual(t.counts(),[2,2]);console.log('PASS closed list reopens with existing authenticated read');
}
{
 const t=fixture({fail:true});await t.ctx.runRefresh();assert.equal(t.el('list').hidden,true);assert.equal(t.el('reopen-list').disabled,false);
 await t.el('reopen-list').events.click();assert.equal(t.el('list').hidden,false);assert.deepEqual(t.counts(),[2,1]);console.log('PASS network failure can retry');
}
for(const opts of [{signed:false},{invalid:true},{forbidden:true}]){
 const t=fixture(opts);await t.ctx.runRefresh();assert.equal(t.el('reopen-list').hidden,true);
 await t.el('reopen-list').events.click();assert.equal(t.el('list').hidden,true);assert.deepEqual(t.counts(),[opts.forbidden?1:0,0]);console.log('PASS denied',JSON.stringify(opts));
}
{
 const t=fixture({delay:true});t.ctx.runControls();const p=t.el('reopen-list').events.click();await new Promise(r=>setImmediate(r));
 assert.equal(t.el('reopen-list').disabled,true);await t.el('reopen-list').events.click();assert.deepEqual(t.counts(),[1,0]);
 t.release();await p;assert.equal(t.el('reopen-list').disabled,false);assert.deepEqual(t.counts(),[1,1]);console.log('PASS repeated tap does not duplicate reads');
}
{
 const t=fixture({logoutDelay:true});await t.ctx.runRefresh();
 const p=t.el('logout').events.click();await new Promise(r=>setImmediate(r));
 assert.equal(t.el('reopen-list').disabled,true);await t.el('reopen-list').events.click();assert.deepEqual(t.counts(),[1,1]);
 t.releaseLogout();await p;assert.equal(t.el('reopen-list').hidden,true);assert.equal(t.el('list').hidden,true);console.log('PASS logout in progress blocks reopening');
}
