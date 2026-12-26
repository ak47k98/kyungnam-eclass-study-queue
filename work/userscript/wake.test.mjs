import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Exercise the shipped code without opening a real tab or changing OS power settings.
const bundle=readFileSync(new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url),'utf8');
const source=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/,`
  globalThis.api={
    install:kyInstallWake,sync:kySyncWake,status:()=>kyWakeStatus,
    boot(){kyMountPanel=()=>{};kyBoot();},
    startQueue(){readLmsPage=()=>({kind:'course-list',courseKey:'N0000B00000'});kyStart();},
    owns:()=>!!kyOwn(kyLoad().run),
    identify(tab,childToken){kyTab=tab;kyChildToken=childToken;}
  };
})();`);
assert.notEqual(source,bundle,'Unable to instrument the userscript entry point');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

class Sentinel extends EventTarget{
  released=false;
  releases=0;
  revoke(){
    if(this.released)return;
    this.released=true;
    this.dispatchEvent(new Event('release'));
  }
  async release(){this.releases++;this.revoke();}
}

function fixture({api=true,visible=true,role='worker',request,tab={}}={}){
  let now=Date.now(),serial=0;
  const timers=new Map(),locks=[],types=[];
  const state={catalog:{},run:{token:'run-a',ownerId:'worker',startedAt:now,lastAlive:now,
    task:'play',status:'running',phase:'playing',paused:false}};
  const prefs={mode:'current',rate:1};
  const values=new Map([['kyungnam-queue-v3',state],['kyungnam-queue-settings',prefs]]);
  const document=Object.assign(new EventTarget(),{visibilityState:visible?'visible':'hidden',hidden:!visible});
  const navigator=api?{wakeLock:{request(type){
    types.push(type);
    const lock=new Sentinel();locks.push(lock);
    return request?request(lock):Promise.resolve(lock);
  }}}:{};
  const location=new URL('https://cyber.kyungnam.ac.kr/ilos/cls/st/online/online_learning_form.acl');
  const window=Object.assign(new EventTarget(),{document,navigator,location,isSecureContext:true});
  function later(fn,ms,interval=0){
    const id=++serial;
    timers.set(id,{fn,at:now+ms,interval});
    return id;
  }
  const context={window,unsafeWindow:window,document,navigator,location,isSecureContext:true,URL,console,crypto:{randomUUID},
    Date:class extends Date{static now(){return now;}},
    addEventListener:window.addEventListener.bind(window),
    setTimeout:(fn,ms=0)=>later(fn,ms),clearTimeout:id=>timers.delete(id),
    setInterval:(fn,ms)=>later(fn,ms,ms),clearInterval:id=>timers.delete(id),
    GM_getTab:callback=>callback(structuredClone(tab)),
    GM_saveTab:info=>Object.assign(tab,structuredClone(info)),
    GM_openInTab:()=>({closed:false,close(){this.closed=true;}}),GM_registerMenuCommand(){},
    GM_getValue:(k,d)=>structuredClone(values.has(k)?values.get(k):d),
    GM_setValue:(k,v)=>values.set(k,structuredClone(v)),GM_addValueChangeListener(){}};
  vm.runInNewContext(source,context);
  const {identify,install,sync,status}=context.api;
  identify(role==='worker'?{kyQueueToken:state.run.token,kyQueueId:state.run.ownerId}:{},
    role==='manager'?state.run.token:null);
  return {state,prefs,locks,types,install,sync,status,
    boot:context.api.boot,startQueue:context.api.startQueue,owns:context.api.owns,
    load:()=>structuredClone(values.get('kyungnam-queue-v3')),
    async start(){install();sync();await flush();},
    async visible(show){
      document.hidden=!show;document.visibilityState=show?'visible':'hidden';
      document.dispatchEvent(new Event('visibilitychange'));await flush();
    },
    async page(type){window.dispatchEvent(Object.assign(new Event(type),{persisted:true}));await flush();},
    async advance(ms){
      now+=ms;
      for(const [id,t] of [...timers]){
        if(!timers.has(id)||t.at>now)continue;
        if(t.interval)t.at=now+t.interval;else timers.delete(id);
        t.fn();
      }
      sync();await flush();
    }
  };
}

for(const role of ['manager','worker']){
  test(role+' keeps a single screen lock through pause, media wait and normal saving',async()=>{
    const h=fixture({role});
    h.install();h.install();h.sync();h.sync();await flush();
    assert.equal(h.status(),'held');
    const run=h.state.run;
    run.paused=true;await h.advance(100000);
    run.paused=false;run.phase='attendance-wait';await h.advance(100000);
    run.status='stopping';run.phase='stopping-save';await h.advance(2000);
    assert.deepEqual(h.types,['screen']);assert.equal(h.locks[0].released,false);
    run.status='stopped';h.sync();h.sync();await flush();
    assert.equal(h.locks[0].releases,1);assert.equal(h.status(),'idle');
    await h.advance(60000);assert.equal(h.types.length,1);
  });
}

test('idle pages, observers, scans and foreign worker IDs never take a lock',async()=>{
  for(const scenario of ['empty','observer','scan','foreign','old-manager']){
    const h=fixture({role:scenario==='old-manager'?'manager':scenario==='observer'?'observer':'worker'});
    if(scenario==='empty')h.state.run=null;
    if(scenario==='scan')h.state.run.task='scan';
    if(scenario==='foreign')h.state.run.ownerId='another-tab';
    if(scenario==='old-manager')h.state.run.token='new-run';
    await h.start();assert.deepEqual(h.types,[],scenario);
  }
});

test('reset, completion, interruption and owner replacement release without retrying',async()=>{
  for(const change of [{status:'stopped',phase:'reset'},{status:'complete'},{status:'partial'},
    {status:'error',interrupted:true},{token:'run-b'},{ownerId:'replacement'}]){
    const h=fixture();await h.start();
    Object.assign(h.state.run,change);h.sync();await h.advance(60000);
    assert.equal(h.locks[0].releases,1);assert.equal(h.types.length,1);
  }
});

test('a disabled preference prevents requests and releases an existing lock immediately',async()=>{
  const h=fixture();h.prefs.wakeLock=false;await h.start();
  assert.equal(h.status(),'off');assert.equal(h.types.length,0);
  h.prefs.wakeLock=true;h.sync();await flush();assert.equal(h.status(),'held');
  h.prefs.wakeLock=false;h.sync();await h.advance(60000);
  assert.equal(h.status(),'off');assert.equal(h.locks[0].releases,1);assert.equal(h.types.length,1);
});

test('only visible documents lock the screen and visibility restoration reacquires once',async()=>{
  const h=fixture({visible:false});await h.start();
  assert.equal(h.status(),'hidden');assert.equal(h.types.length,0);
  await h.visible(true);assert.equal(h.status(),'held');
  await h.visible(false);await h.advance(60000);
  assert.equal(h.locks[0].releases,1);assert.equal(h.types.length,1);
  await h.visible(true);await h.visible(true);
  assert.equal(h.status(),'held');assert.equal(h.types.length,2);
});

test('pagehide releases even before visibility changes and a cached pageshow reacquires',async()=>{
  const h=fixture();await h.start();await h.page('pagehide');
  assert.equal(h.locks[0].releases,1);
  await h.advance(60000);assert.equal(h.types.length,1);
  await h.page('pageshow');assert.equal(h.status(),'held');assert.equal(h.types.length,2);
});

test('a missing Wake Lock API leaves playback and the queue untouched',async()=>{
  const h=fixture({api:false}),before=structuredClone(h.state);
  await h.start();await h.advance(60000);
  assert.equal(h.status(),'unavailable');assert.deepEqual(h.state,before);
});

test('permission denial does not rapidly retry or terminate playback',async()=>{
  const h=fixture({request:()=>Promise.reject(new DOMException('denied','NotAllowedError'))});
  await h.start();
  for(let i=0;i<10;i++)await h.advance(200);
  assert.equal(h.status(),'denied');assert.equal(h.types.length,1);assert.equal(h.state.run.status,'running');
});

test('an outstanding request resolved after reset is released without a new request',async()=>{
  let grant;
  const h=fixture({request:lock=>new Promise(resolve=>{grant=()=>resolve(lock);})});
  await h.start();assert.equal(h.status(),'requesting');h.sync();h.sync();
  h.state.run.status='stopped';h.state.run.phase='reset';h.sync();
  grant();await flush();await h.advance(60000);
  assert.equal(h.locks[0].releases,1);assert.equal(h.status(),'idle');assert.equal(h.types.length,1);
});

test('a grant that arrives after the tab becomes hidden cannot leak a screen lock',async()=>{
  let grant;
  const h=fixture({request:lock=>new Promise(resolve=>{grant=()=>resolve(lock);})});
  await h.start();await h.visible(false);grant();await flush();
  assert.equal(h.locks[0].releases,1);assert.equal(h.status(),'hidden');
  await h.visible(true);grant();await flush();
  assert.equal(h.types.length,2);assert.equal(h.status(),'held');
});

test('a synchronous browser failure cannot break queue monitoring',async()=>{
  const h=fixture({request:()=>{throw new DOMException('blocked','NotAllowedError');}});
  await h.start();h.sync();await flush();
  assert.equal(h.status(),'denied');assert.equal(h.types.length,1);assert.equal(h.state.run.status,'running');
});

test('an unexpected system release retries while visible and never after stop',async()=>{
  const h=fixture();await h.start();h.locks[0].revoke();await flush();
  for(let i=0;i<15;i++)await h.advance(2000);
  assert.equal(h.status(),'held');assert.equal(h.types.length,2);
  h.locks[1].revoke();h.state.run.status='stopped';h.sync();await h.advance(60000);
  assert.equal(h.types.length,2);
});

for(const result of ['granted','denied']){
  test('an expired request '+result+' after a new grant cannot clear the new lock',async()=>{
    let settle;
    const h=fixture({request:lock=>{
      if(settle)return Promise.resolve(lock);
      return new Promise((resolve,reject)=>{
        settle=()=>result==='granted'?resolve(lock):reject(new DOMException('late denial','NotAllowedError'));
      });
    }});
    await h.start();await h.advance(14999);assert.equal(h.status(),'requesting');
    await h.advance(2);assert.equal(h.status(),'denied');
    await h.advance(59999);assert.equal(h.types.length,1);
    await h.advance(1);assert.equal(h.status(),'held');assert.equal(h.types.length,2);
    settle();await flush();await h.advance(2000);
    assert.equal(h.locks[0].releases,result==='granted'?1:0);
    assert.equal(h.locks[1].released,false);assert.equal(h.status(),'held');
    h.state.run.status='stopped';h.sync();await flush();
    assert.equal(h.locks[1].releases,1);assert.equal(h.types.length,2);
  });
}

test('a manager reload restores the current screen lock role without player ownership',async()=>{
  const tab={},first=fixture({role:'observer',tab});
  first.state.run=null;first.boot();first.startQueue();await flush();
  const snapshot=first.load();
  assert.ok(snapshot.run.token);assert.equal(tab.kyManagerToken,snapshot.run.token);
  assert.equal(first.status(),'held');assert.equal(first.owns(),false);
  await first.page('pagehide');assert.equal(first.locks[0].releases,1);
  const fresh=fixture({role:'observer',tab});
  Object.assign(fresh.state,snapshot);fresh.boot();await flush();
  assert.equal(fresh.status(),'held');assert.equal(fresh.owns(),false);
  assert.deepEqual(fresh.load(),snapshot);
  fresh.state.run.token='other-run';await fresh.advance(5000);
  assert.equal(fresh.locks[0].releases,1);assert.equal(fresh.status(),'idle');
});
