import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Each navigation runs the shipped script in a fresh realm. Only Tampermonkey
// storage and the explicitly supplied tab metadata survive that transition.
const script=readFileSync(new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url),'utf8');
const instrumented=script.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/, `
  readLmsPage=()=>snapshot;
  kyMountPanel=mount;
  clickVideoUnit=id=>events.push('open '+id);
  installPlaybackController=({token})=>{globalThis.__kyQueueController={token,stop(){}};};
  saveAndExit=()=>events.push('exit');
  globalThis.api={start:kyStart,advance:kyAdvance,watchdog:kyParentWatchdog,
    poll(){const s=kyLoad();return kyPollAttendance(s,s.run,true);}};
  kyBoot();
})();`);
assert.notEqual(instrumented,script,'Unable to instrument the userscript entry point');

const origin='https://cyber.kyungnam.ac.kr';
const courseURL=origin+'/ilos/cls/st/submain/submain_form.acl';
const playerURL=origin+'/ilos/cls/st/online/online_learning_form.acl';
const lessonId='9000001',courseKey='N0000B00000';
const detailURL=origin+'/ilos/cls/st/activity/activity_form.acl?m=lecture_weeks&n='+lessonId;
const course=complete=>({kind:'course-list',courseKey,lessons:[{id:lessonId,courseKey,title:'Lesson',url:detailURL,
  available:true,videoCompletion:complete?'complete':'incomplete'}]});
const unit=(id,percent)=>({id,title:'Unit '+id,percent,studiedSeconds:percent,requiredSeconds:100});
const detail=percent=>({kind:'detail',courseKey,lessonId,units:[unit('101',100),unit('102',percent)]});
const stateKey='kyungnam-queue-v3';
const flush=()=>new Promise(resolve=>setImmediate(resolve));

async function exited(){
  let now=Date.now(),opened,interleave;
  const values=new Map(),events=[],ownerTab={};
  const handle={closed:false,close(){this.closed=true;this.onclose?.();}};
  const run=()=>values.get(stateKey).run;
  function page(snapshot,url,tab,options={}){
    const timers=new Map(),callbacks=[],listeners=new Map();
    let serial=0;
    function schedule(fn,delay,repeat){
      const id=++serial;
      timers.set(id,{fn,at:now+delay,repeat});
      return id;
    }
    // Coalesce missed timer ticks after suspend instead of replaying them all.
    function wake(){
      for(const [id,timer] of [...timers]){
        if(!timers.has(id)||timer.at>now)continue;
        if(timer.repeat)timer.at=now+timer.repeat;else timers.delete(id);
        timer.fn();
      }
    }
    function addEventListener(type,fn){
      if(!listeners.has(type))listeners.set(type,new Set());
      listeners.get(type).add(fn);
    }
    const location=new URL(url);
    location.reload=()=>events.push('reload');
    location.assign=next=>events.push('navigate '+next);
    const document={visibilityState:options.hidden?'hidden':'visible',addEventListener,querySelector:()=>null};
    const window={addEventListener,document,location,close:()=>events.push('close'),confirm:()=>true};
    const context={
      console,URL,window,unsafeWindow:window,document,location,addEventListener,snapshot,events,crypto:{randomUUID},
      Date:class extends Date{static now(){return now;}},
      setTimeout:(fn,ms=0)=>schedule(fn,ms,0),clearTimeout:id=>timers.delete(id),
      setInterval:(fn,ms)=>schedule(fn,ms,ms),clearInterval:id=>timers.delete(id),
      GM_getValue(k,d){
        if(k===stateKey&&interleave&&!--interleave.remaining)interleave.change(run());
        return structuredClone(values.has(k)?values.get(k):d);
      },
      GM_setValue:(k,v)=>values.set(k,structuredClone(v)),
      GM_getTab(fn){if(options.delay)callbacks.push(fn);else fn(structuredClone(tab));},
      GM_saveTab(info){Object.assign(tab,structuredClone(info));},
      GM_openInTab(url){opened=url;return handle;},
      GM_registerMenuCommand(){if(options.menuError)throw Error('simulated menu failure');},
      GM_addValueChangeListener(){},
      mount(){if(options.panelError)throw Error('simulated panel failure');},
      __kyAttendanceReader:({unitId})=>unit(unitId,100)
    };
    vm.runInNewContext(instrumented,context);
    return {...context.api,wake,
      deliver(){assert.ok(callbacks.length);for(const fn of callbacks.splice(0))fn(structuredClone(tab));},
      show(){for(const fn of listeners.get('pageshow')||[])fn({type:'pageshow',persisted:true});}
    };
  }
  const parent=page(course(false),courseURL,{});
  parent.start();
  page(course(false),opened,ownerTab);
  const cached=page(detail(0),detailURL,ownerTab);
  const player=page({kind:'player',courseKey},playerURL,ownerTab);
  await player.poll();
  await flush();
  assert.equal(run().phase,'verify');
  assert.equal(run().needsSaveRefresh,true);
  assert.deepEqual(events,['navigate '+detailURL,'open 102','exit']);
  events.length=0;
  return {events,handle,run,parent,cached,ownerTab,page,elapse(ms){now+=ms;},
    beforeRead(remaining,change){interleave={remaining,change};},
    trace:()=>values.get('kyungnam-queue-diagnostics').rows.map(row=>row.event),
    back:(options={},tab=ownerTab)=>page(options.snapshot??detail(100),detailURL,tab,options),
    finish:()=>page(course(true),courseURL,ownerTab)};
}

function assertReviewed(h){
  assert.deepEqual(h.events,['reload','navigate '+courseURL]);
  assert.equal(h.run().phase,'confirm-lesson');
  assert.equal(h.run().status,'running');
  assert.deepEqual(Object.values(h.run().results).map(x=>[x.unitId,x.status]),[['102','pending']]);
}

test('return refreshes once and queues only the exited unit before checking the course',async()=>{
  const h=await exited();
  h.back();h.back();
  assertReviewed(h);
  assert.deepEqual(h.trace().filter(x=>x.startsWith('return-')||x==='pending'),
    ['return-before-refresh','return-after-refresh','pending']);
  h.finish();await flush();
  assert.equal(h.run().status,'complete');
  assert.deepEqual(Object.values(h.run().results).map(x=>x.status),['done']);
});

test('an old document awaiting reload cannot dispatch the next action',async()=>{
  const h=await exited(),old=h.back();
  h.elapse(2500);old.advance();old.wake();
  assert.deepEqual(h.events,['reload']);
  h.back();assertReviewed(h);
});

for(const mode of ['missing','different-id']){
  test('a refreshed detail page with '+mode+' tab identity cannot take over',async()=>{
    const h=await exited();
    h.back();
    const id=h.run().ownerId;
    const foreign=mode==='missing'?{}:{...h.ownerTab,kyQueueId:randomUUID()};
    const page=h.back({},foreign);
    h.elapse(351000);page.wake();page.advance();
    assert.equal(h.run().ownerId,id);
    assert.notEqual(foreign.kyQueueId,id);
    assert.deepEqual(h.events,['reload']);
    assert.notEqual(h.run().status,'complete');
    assert.equal(Object.values(h.run().results||{}).some(x=>x.status==='done'),false);
  });
}

test('a matching worker resumes verification after a 351 second freeze following reload',async()=>{
  const h=await exited();
  h.back();h.elapse(351000);h.back();
  assertReviewed(h);
});

for(const first of ['advance','watchdog']){
  test(first+' on the manager waking first allows a recovering worker to resume',async()=>{
    const h=await exited();
    h.elapse(351000);
    h.parent[first]();
    assert.equal(h.run().status,'running');
    assert.equal(h.handle.closed,false);
    h.back();h.back();
    h.elapse(16000);h.parent.wake();h.parent.watchdog();
    assert.equal(h.handle.closed,false);
    assertReviewed(h);
  });
}

for(const availableAfter of [18000,70000]){
  test('a suspended manager allows tab identity to recover after '+availableAfter+'ms without extending the heartbeat',async()=>{
    const h=await exited(),tab={},initial=structuredClone(h.run());
    h.elapse(351000);h.parent.wake();
    const worker=h.back({},tab);
    for(let elapsed=500;elapsed<=78000&&!h.events.length;elapsed+=500){
      h.elapse(500);
      if(elapsed===availableAfter)Object.assign(tab,h.ownerTab);
      h.parent.wake();worker.wake();
      if(elapsed<availableAfter)assert.deepEqual(h.run(),initial);
    }
    assert.deepEqual(h.events,['reload']);
    assert.equal(h.trace().filter(event=>event==='heartbeat-wake').length,1);
    assert.ok(h.trace().includes('tab-recovered'));
    h.back();assertReviewed(h);h.finish();await flush();
    assert.equal(h.run().status,'complete');
  });
}

test('a second suspension cannot renew the same missing worker deadline',async()=>{
  const h=await exited(),initial=structuredClone(h.run());
  h.elapse(351000);h.parent.wake();
  h.elapse(91000);h.parent.wake();
  assert.deepEqual(h.run(),initial);
  h.elapse(2000);h.parent.wake();
  assert.equal(h.run().status,'error');
  assert.equal(h.run().interrupted,true);
  assert.equal(h.trace().filter(event=>event==='heartbeat-wake').length,1);
  assert.deepEqual(h.events,[]);
});

test('a responsive manager keeps the ordinary 15 second recheck for a missing worker',async()=>{
  const h=await exited();
  for(let i=0;i<27;i++){h.elapse(5000);h.parent.wake();}
  assert.equal(h.run().status,'running');
  assert.ok(h.trace().includes('heartbeat-late'));
  h.elapse(5000);h.parent.wake();
  assert.equal(h.run().status,'error');
  assert.equal(h.run().interrupted,true);
  assert.equal(h.trace().includes('heartbeat-wake'),false);
});

test('unattended opt-out and a stop request do not wait for tab recovery after suspension',async()=>{
  for(const patch of [{unattended:false},{status:'stopping'}]){
    const h=await exited();Object.assign(h.run(),patch);
    h.elapse(351000);h.parent.wake();
    h.elapse(16000);h.parent.wake();
    assert.equal(h.run().status,'error');
    assert.equal(h.trace().includes('heartbeat-wake'),false);
  }
});

test('a late GM_getTab callback cannot trigger navigation before authentication',async()=>{
  const h=await exited();
  const back=h.back({delay:true});
  h.elapse(8000);back.wake();
  assert.deepEqual(h.events,[]);
  back.deliver();await flush();
  assert.deepEqual(h.events,['reload']);
  h.back();assertReviewed(h);
});

for(const fault of ['panelError','menuError']){
  test('verification survives '+fault+' in either return document',async()=>{
    const h=await exited(),options={[fault]:true};
    h.back(options);h.back(options);
    assertReviewed(h);
  });
}

test('a restored detail document resumes on pageshow without a new script injection',async()=>{
  const h=await exited();
  h.elapse(351000);h.cached.show();await flush();
  assert.deepEqual(h.events,['reload']);
  h.back();assertReviewed(h);
});

test('a permanently missing identity leaves an unverified item and never reopens media',async()=>{
  const h=await exited();h.back();const foreign=h.back({},{});h.elapse(351000);foreign.wake();
  h.parent.advance();h.elapse(16000);h.parent.advance();h.parent.watchdog();
  assert.equal(h.run().status,'error');assert.equal(h.run().interrupted,true);
  assert.match(h.run().message,/心跳中断.*verify/);
  assert.equal(h.handle.closed,false);
  assert.deepEqual(Object.values(h.run().results).map(x=>x.status),['unknown']);
  h.back();assert.deepEqual(h.events,['reload']);
});
test('retry only continues after Tampermonkey supplies the matching identity',async()=>{
  const h=await exited();h.back();
  const incomplete={};const restored=h.back({},incomplete);
  assert.deepEqual(h.events,['reload']);Object.assign(incomplete,h.ownerTab);h.elapse(1800);restored.wake();
  assertReviewed(h);
});

for(const [name,change] of Object.entries({
  heartbeat:r=>{r.lastAlive+=365000;},
  refresh:r=>{r.needsSaveRefresh=false;},
  stop:r=>{r.status='stopping';},
  newRun:r=>{r.token=randomUUID();}
})){
  test('a concurrent '+name+' update wins over the final timeout write',async()=>{
    const h=await exited();h.elapse(351000);h.parent.advance();
    h.elapse(16000);
    // Dispatch read, timeout read, then the final guarded write.
    h.beforeRead(3,change);h.parent.advance();
    assert.equal(h.run().status,name==='stop'?'stopping':'running');
    assert.equal(h.run().interrupted,undefined);
    assert.equal(h.trace().includes('heartbeat-timeout'),false);
    assert.deepEqual(h.events,[]);
  });
}

test('missing GM callbacks are bounded and a late valid response still resumes once',async()=>{
  const h=await exited(),worker=h.back({delay:true});
  for(let i=0;i<4;i++){
    h.elapse(5100);worker.wake();
    h.elapse(1600);worker.wake();
  }
  assert.equal(h.trace().filter(x=>x==='tab-callback-timeout').length,3);
  assert.deepEqual(h.events,[]);
  worker.deliver();h.back();assertReviewed(h);
});

test('the refreshed detail can finish rendering its unit list after sleep',async()=>{
  const h=await exited(),snapshot={...detail(100),units:[]};
  h.back();const page=h.back({snapshot});
  h.elapse(351000);h.parent.watchdog();page.wake();
  assert.equal(h.run().phase,'verify');assert.equal(h.run().status,'running');
  assert.deepEqual(h.events,['reload']);
  snapshot.units=detail(100).units;h.elapse(2100);page.wake();
  assertReviewed(h);
});

for(const [seconds,hidden] of [[130,false],[241,true],[351,true]]){
  test('the correct course list after '+seconds+'s of suspension still verifies the lesson',async()=>{
    const h=await exited();
    h.back();h.back();assertReviewed(h);
    h.elapse(seconds*1000);h.parent.watchdog();
    h.page(course(true),courseURL,h.ownerTab,{hidden});await flush();
    assert.equal(h.run().status,'complete');
    assert.deepEqual(Object.values(h.run().results).map(x=>x.status),['done']);
    assert.deepEqual(h.events,['reload','navigate '+courseURL,'close']);
  });
}

test('a suspended worker can wait for the course list to finish rendering once',async()=>{
  const h=await exited(),loading={kind:'course-detail',courseKey,lessons:[]};
  h.back();h.back();
  const list=h.page(loading,courseURL,h.ownerTab);
  h.elapse(351000);h.parent.watchdog();list.wake();
  assert.equal(h.run().status,'running');
  assert.equal(h.run().issues.length,0);
  Object.assign(loading,course(true));h.elapse(2100);list.wake();await flush();
  assert.equal(h.run().status,'complete');
});

test('repeated suspensions cannot continually renew a stalled detail phase',async()=>{
  const h=await exited(),snapshot={...detail(100),units:[]};
  h.back();const blank=h.back({snapshot});
  h.elapse(351000);blank.wake();
  assert.equal(h.run().status,'running');
  h.elapse(351000);blank.wake();
  assert.equal(h.run().status,'error');
  assert.deepEqual(h.events,['reload','close']);
});

test('a late document cannot advance a different course or lesson',async()=>{
  for(const [snapshot,url] of [
    [{...course(true),courseKey:'N0000B99999'},courseURL],
    [detail(100),detailURL],
    [course(true),origin+'/ilos/auth/signin.acl']
  ]){
    const h=await exited();
    h.back();h.back();h.elapse(351000);
    h.page(snapshot,url,h.ownerTab);await flush();
    assert.equal(h.run().status,'error');
    assert.deepEqual(Object.values(h.run().results).map(x=>x.status),['unknown']);
    assert.deepEqual(h.events,['reload','navigate '+courseURL,'close']);
  }
});

test('a redirect after the return reload navigates back once and never resubmits the exit',async()=>{
  const h=await exited();
  h.back();
  const list=h.page(course(true),courseURL,h.ownerTab);
  h.elapse(9000);list.wake();
  assert.deepEqual(h.events,['reload','navigate '+detailURL]);
  h.back();h.finish();await flush();
  assert.deepEqual(h.events,['reload','navigate '+detailURL,'navigate '+courseURL,'close']);
  assert.equal(h.run().saveReturnAttempts,0);
  assert.equal(h.run().status,'complete');
});

for(const loops of [1,3]){
  test('a redirect while the refreshed units are loading keeps its budget, redirects='+loops,async()=>{
    const h=await exited();
    h.back();
    for(let i=0;i<loops;i++){
      h.back({snapshot:{...detail(100),units:[]}});
      const list=h.page(course(true),courseURL,h.ownerTab);
      h.elapse(9000);list.wake();
    }
    assert.equal(h.events.filter(x=>x==='navigate '+detailURL).length,Math.min(loops,2));
    if(loops===1){h.back();h.finish();await flush();}
    assert.equal(h.events.filter(x=>x==='reload').length,1);
    assert.equal(h.run().status,loops===1?'complete':'error');
  });
}

for(const stopping of [false,true]){
  test('return redirects before and after reload share two attempts, stopping='+stopping,async()=>{
    const h=await exited();
    if(stopping)Object.assign(h.run(),{status:'stopping',stopAt:h.run().changedAt,phase:'stopping-save'});
    const redirect=()=>{
      const list=h.page(course(false),courseURL,h.ownerTab);
      h.elapse(9000);list.wake();
    };
    redirect();h.back();redirect();redirect();
    assert.deepEqual(h.events,['navigate '+detailURL,'reload','navigate '+detailURL,'close']);
    assert.equal(h.run().status,stopping?'stopped':'error');
    assert.equal(h.run().needsSaveRefresh,false);
    assert.equal(h.run().returnReload,false);
  });
}

test('return recovery never navigates from a login, an unrelated page or another course',async()=>{
  for(const [snapshot,url] of [
    [course(true),origin+'/ilos/login/login_form.acl'],
    [course(true),origin+'/ilos/not-a-course.acl'],
    [{...course(true),courseKey:'N0000B99999'},courseURL]
  ]){
    const h=await exited();
    h.back();
    const other=h.page(snapshot,url,h.ownerTab);
    if(h.run().status==='running'){h.elapse(9000);other.wake();}
    assert.equal(h.run().status,'error');
    assert.ok(!h.events.some(action=>action.startsWith('navigate')||action==='exit'));
  }
});
