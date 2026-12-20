import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync(new URL('../sample/home-timer/index.html',import.meta.url),'utf8');
const script=html.match(/<script type="module">([\s\S]+)<\/script>/)[1].replace("import('./sync.mjs?v=1')","mockImport()");
let wall=1_000_000, state={revision:0,firstMs:null,timers:{}}, nextId=0;
function device(skew=0){
 let tones=0;
 class Audio {
  state='running';currentTime=0;destination={};
  createOscillator(){return {frequency:{},connect(){},start(){tones++},stop(){}}}
  createGain(){return {connect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}}
 }
 const ids=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{classList:{toggle(){}}}]));
 const fakeApi={ready:Promise.resolve(),connect:async()=>null,disconnect:async()=>{},request:async arg=>{
  let conflict=false;
  if(arg.action==='home-timer-start'){
   const prior=state.timers[arg.minutes];
   if(prior&&prior.startedMs+arg.minutes*60000>wall)conflict=true;
   else {state.firstMs??=wall;state.timers[arg.minutes]={startedMs:wall,runId:arg.runId};state.revision++}
  }
  if(arg.action==='home-timer-reset'){
   if(arg.revision!==state.revision)conflict=true;
   else state={revision:state.revision+1,firstMs:null,timers:{}};
  }
  return {body:{...structuredClone(state),serverMs:wall},midpoint:wall+skew,conflict};
 }};
 const period=new Map();
 const env=vm.createContext({document:{getElementById:id=>ids[id],hidden:false,addEventListener(){}},
  window:{AudioContext:Audio,navigator:{audioSession:{type:'ambient'}},setTimeout,clearTimeout},
  Date:{now:()=>wall+skew},setInterval:(fn,n)=>(period.set(n,fn),n),clearInterval:n=>period.delete(n),
  crypto:{randomUUID:()=>String(++nextId).padStart(32,'0')},mockImport:()=>Promise.resolve(fakeApi)});
 vm.runInContext(script,env);
 return {ids,sounds:()=>tones, tick:()=>period.get(200)?.(),poll:()=>vm.runInContext('refresh()',env)};
}
const iphone=device(60000), pc=device(-40000);await new Promise(r=>setImmediate(r));
await iphone.ids.connect.onclick();await pc.ids.connect.onclick();
await iphone.ids.start5.onclick();await pc.poll();
assert.equal(pc.ids.left5.textContent,'05:00');assert.equal(iphone.ids.left5.textContent,'05:00');
await iphone.ids.start15.onclick();await pc.poll();wall+=1000;iphone.tick();pc.tick();
assert.equal(pc.ids.left5.textContent,'04:59');assert.equal(iphone.ids.left5.textContent,'04:59');
assert.equal(pc.ids.left15.textContent,'14:59');assert.equal(pc.ids.elapsed.textContent,'00:01');
wall+=299000;iphone.tick();pc.tick();assert.equal(iphone.sounds(),3);assert.equal(pc.sounds(),0);
assert.equal(pc.ids.left15.textContent,'10:00');
await pc.ids.reset.onclick();await iphone.poll();assert.equal(pc.ids.left5.textContent,'05:00');assert.equal(iphone.ids.elapsed.textContent,'00:00');
await iphone.ids.disconnect.onclick();await iphone.ids.start5.onclick();assert.equal(iphone.ids.left5.textContent,'05:00');assert.deepEqual(state.timers,{});
console.log('Two clocks with skew, same countdown, independent slots, one device sound, shared reset, local-only timer verified.');
