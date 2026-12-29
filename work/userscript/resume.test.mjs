import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';

// Test the actual userscript, including the media controller and both tab roles.
// Only DOM reads, LMS exit, GM storage and the timer clock are simulated.
const bundle=readFileSync(new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url),'utf8');
const program=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/, `
  kyMountPanel=()=>{};
  readLmsPage=()=>({...page});
  saveAndExit=exit;
  globalThis.api={start:kyStart,stop:kyStop,reset:kyForceReset,advance:kyAdvance,hold:kyHoldPause,
    policy:kyResumePolicy,view:()=>kyFloatStatus(kyLoad().run),setLang:kySetLang,
    poll(){const s=kyLoad();return kyPollAttendance(s,s.run,true);}};
  kyBoot();
})();`);
assert.notEqual(program,bundle);
const script=new vm.Script(program);
const STORE='kyungnam-queue-v3',SETTINGS='kyungnam-queue-settings';
const key='N0000B00000',lessonId='901',unitId='101';
const origin='https://cyber.kyungnam.ac.kr/ilos/cls/st/';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function player({prefs={},hidden=false,legacy=false}={}){
  let now=Date.UTC(2026,11,26),reads=0,saves=0,media,request,worker,manager,tab,onWrite;
  const values=new Map([[SETTINGS,{mode:'current',rate:1,wakeLock:false,...prefs}]]);
  const run=()=>values.get(STORE).run;
  const page={kind:'player',courseKey:key,lessonId,unitId};
  const video=()=>Object.assign(new EventTarget(),{
    plays:0,paused:true,ended:false,isConnected:true,currentTime:19,duration:200,readyState:4,playbackRate:1,
    play(){this.plays++;if(request)return request(this);this.paused=false;return Promise.resolve();},
    pause(){this.paused=true;},
    event(type){this.dispatchEvent(new Event(type));}
  });
  function open(isWorker,info={}){
    const location=new URL(origin+(isWorker?'online/online_learning_form.acl':'submain/submain_form.acl'));
    const window={addEventListener(){},close(){},confirm(){return false;}};
    const document={visibilityState:hidden?'hidden':'visible',querySelector:()=>null,
      querySelectorAll:q=>q==='video'&&media?[media]:[],addEventListener(){}};
    const ctx={URL,window,unsafeWindow:window,document,location,crypto:{randomUUID},
      page:isWorker?page:{kind:'course-list',courseKey:key},exit(){saves++;},
      Date:class extends Date{static now(){return now;}},
      setInterval(){},setTimeout(){},clearTimeout(){},clearInterval(){},
      GM_getValue:(k,d)=>structuredClone(values.has(k)?values.get(k):d),
      GM_setValue(k,v){values.set(k,structuredClone(v));onWrite?.(k);},
      GM_getTab:cb=>cb(info),GM_saveTab(){},GM_registerMenuCommand(){},GM_addValueChangeListener(){},
      GM_openInTab:()=>({close(){}}),
      __kyAttendanceReader(){reads++;return {id:unitId,percent:100,studiedSeconds:200,requiredSeconds:200};}};
    script.runInNewContext(ctx);return ctx;
  }
  manager=open(false);manager.api.start();
  if(legacy)delete run().resumePolicy;
  Object.assign(run(),{phase:'opening',ownerId:'worker',lessonId,unitId,repeats:{[unitId]:1},before:{id:unitId,percent:0}});
  tab={kyQueueToken:run().token,kyQueueId:run().ownerId};
  media=video();worker=open(true,tab);
  assert.equal(media.plays,1);
  return {run,page,values,manager:manager.api,get w(){return worker.api;},get v(){return media;},
    get reads(){return reads;},get saves(){return saves;},get ctx(){return worker;},
    setRequest:fn=>request=fn,setWrite:fn=>onWrite=fn,
    tick(ms=0){now+=ms;worker.api.advance();},
    sample(){worker.__kyQueueController.refreshMedia();},
    pause(event=true){media.pause();if(event)media.event('pause');},
    move(){media.paused=false;media.currentTime+=.5;worker.__kyQueueController.refreshMedia();},
    reload(){media.isConnected=false;media=video();worker=open(true,tab);},
    swap(){media.isConnected=false;media=video();worker.__kyQueueController.refreshMedia();},
    observer:()=>open(false).api,now:()=>now};
}
test('pause recovery defaults to 60 seconds and 3 attempts even if unattended prompts are off',()=>{
  const h=player({prefs:{unattended:false}});
  assert.deepEqual(h.run().resumePolicy,{enabled:true,delay:60,max:3});
  assert.deepEqual({...h.w.policy({resumeDelay:-4,resumeAttempts:99})},h.run().resumePolicy);
  h.pause();assert.equal(h.run().recovery.due,h.now()+60000);
  for(const lang of ['en','ko','zh']){
    h.w.setLang(lang);assert.match(h.w.view().text,/60/);assert.equal(h.w.view().tone,'paused');
  }
});
for(const hidden of [false,true]){
  test('real pause, countdown, verified motion and one normal save, hidden='+hidden,async()=>{
    const h=player({hidden});
    h.pause(!hidden);h.tick();h.tick(59999);h.sample();
    assert.equal(h.v.plays,1);assert.equal(h.run().paused,true);
    h.tick(1);assert.equal(h.v.plays,2);assert.equal(h.run().recovery.stage,'checking');
    h.v.event('playing');await h.w.poll();
    assert.equal(h.reads,0);assert.equal(h.saves,0);assert.equal(h.run().recovery.stage,'checking');
    h.move();assert.equal(h.run().recovery,undefined);assert.equal(h.run().paused,false);
    await h.w.poll();assert.equal(h.saves,1);assert.equal(h.run().phase,'verify');
  });
  test('late wake samples advancing media instead of repeating a pending attempt, hidden='+hidden,()=>{
    const h=player({hidden});
    h.pause();h.tick(3600000);assert.equal(h.v.plays,2);
    h.v.currentTime+=1;h.tick(3600000);
    assert.equal(h.run().recovery,undefined);assert.equal(h.v.plays,2);assert.equal(h.saves,0);
  });
}
for(const mode of ['disabled','legacy','hold-manager','hold-worker']){
  test('a deliberate pause lasts through 8 hours and a reload, '+mode,async()=>{
    const h=player({prefs:{autoResume:mode!=='disabled'},legacy:mode==='legacy'});
    h.pause();const id=h.run().recovery?.id;
    if(mode==='hold-manager')h.manager.hold(id);
    if(mode==='hold-worker')h.w.hold(id);
    h.tick(60000);h.reload();
    for(let i=0;i<480;i++){h.tick(60000);h.sample();}
    assert.equal(h.run().paused,true);assert.equal(h.v.plays,0);assert.equal(h.reads,0);
    await h.v.play();h.move();assert.equal(h.run().recovery,undefined);
    h.pause();h.tick(60001);assert.equal(h.v.plays,mode.startsWith('hold')?2:1);
  });
}
test('hold for a previous pause and a click in an unrelated tab cannot affect the next pause',()=>{
  const h=player();h.pause();const old=h.run().recovery.id;
  h.move();h.pause();
  h.manager.hold(old);h.observer().hold(h.run().recovery.id);h.tick(60000);
  assert.equal(h.v.plays,2);assert.equal(h.run().recovery.tries,1);
});
for(const reason of ['NotAllowedError','SecurityError','NotSupportedError']){
  test(reason+' needs a person, with no reload or extra attempt',async()=>{
    const h=player();h.setRequest(()=>Promise.reject({name:reason}));
    h.pause();h.tick(60000);await flush();h.tick(1000000);h.sample();
    assert.equal(h.run().recovery.reason,'resume.denied');assert.equal(h.v.plays,2);
    assert.equal(h.w.view().tone,'attention');assert.equal(h.reads,0);
    h.move();assert.equal(h.run().recovery,undefined);
  });
}
for(const kind of ['reject','throws','silent','frozen','pending']){
  test('attempt budget is shared across delayed timer and media paths, '+kind,async()=>{
    const h=player({prefs:{resumeDelay:15}});
    h.setRequest(v=>{
      if(kind==='throws')throw Error('transient');
      if(kind==='reject')return Promise.reject({name:'AbortError'});
      if(kind==='silent')return new Promise(()=>{});
      v.paused=false;v.event('playing');
      return kind==='frozen'?Promise.resolve():new Promise(()=>{});
    });
    h.pause();
    for(let i=0;i<3;i++){
      h.tick(14999);assert.equal(h.v.plays,1+i);
      h.tick(1);await flush();h.sample();assert.equal(h.v.plays,2+i);
      if(h.run().recovery.stage==='checking')h.tick(90001);
      await flush();
    }
    assert.equal(h.run().recovery.reason,'resume.limit');assert.equal(h.run().paused,true);
    h.tick(900000);h.sample();assert.equal(h.v.plays,4);assert.equal(h.saves,0);assert.equal(h.reads,0);
  });
}
for(const when of ['countdown','at-write','in-flight','hold']){
  test('Stop and save wins over a pending resume, '+when,async()=>{
    const h=player();let reject;
    h.setRequest(()=>new Promise((_,r)=>reject=r));
    h.pause();
    if(when==='at-write')h.setWrite(k=>{
      if(k===STORE&&h.run().recovery?.stage==='checking'){
        h.setWrite(null);h.manager.stop();
      }
    });
    if(when==='hold')h.w.hold(h.run().recovery.id);
    if(when==='countdown'||when==='hold')h.manager.stop();
    h.tick(60000);
    if(when==='in-flight')h.manager.stop();
    h.tick(500);reject?.({name:'AbortError'});await flush();h.tick(2000);
    assert.equal(h.v.plays,when==='in-flight'?2:1);
    assert.equal(h.saves,1);assert.equal(h.run().phase,'stopping-save');
    assert.equal(h.run().recovery,undefined);assert.equal(h.reads,0);
  });
}
test('force reset invalidates a late failed promise',async()=>{
  const h=player();let reject;h.setRequest(()=>new Promise((_,r)=>reject=r));
  h.pause();h.tick(61000);h.manager.reset();reject({name:'NotAllowedError'});
  await flush();h.tick(90000);
  assert.equal(h.run().status,'stopped');assert.equal(h.run().recovery,undefined);
  assert.equal(h.v.plays,2);assert.equal(h.saves,0);
});
test('an attendance response sent before a pause cannot skip the verification window',async()=>{
  const h=player();let finish;
  h.ctx.__kyAttendanceReader=()=>new Promise(resolve=>finish=resolve);
  const checking=h.w.poll();h.pause();h.tick(60000);h.v.event('playing');
  finish({id:unitId,percent:100,studiedSeconds:200,requiredSeconds:200});await checking;
  assert.equal(h.run().recovery.stage,'checking');assert.equal(h.saves,0);
  h.move();assert.equal(h.run().recovery,undefined);
});
test('manual resume before the deadline cancels the pending play call',()=>{
  const h=player();h.pause();h.tick(59000);
  h.v.paused=false;h.v.currentTime+=2;h.tick(1100);
  assert.equal(h.run().recovery,undefined);assert.equal(h.v.plays,1);
});
test('one delayed rejection cannot cancel a subsequent attempt',async()=>{
  const h=player();let reject;
  h.setRequest(()=>new Promise((_,r)=>reject=r));h.pause();h.tick(60000);
  const old=reject;h.tick(15000);h.tick(60000);old({name:'NotAllowedError'});await flush();
  assert.equal(h.run().recovery.tries,2);assert.equal(h.run().recovery.stage,'checking');
  h.move();assert.equal(h.run().recovery,undefined);
});
test('a page refresh neither resets the countdown nor grants a fresh retry budget',async()=>{
  const h=player({prefs:{resumeAttempts:2}});
  h.setRequest(()=>Promise.reject({name:'AbortError'}));h.pause();h.tick(30000);
  const due=h.run().recovery.due;h.reload();assert.equal(h.v.plays,0);
  assert.equal(h.run().recovery.due,due);h.tick(30000);await flush();
  assert.equal(h.v.plays,1);h.reload();h.tick(60000);await flush();
  assert.equal(h.v.plays,1);assert.equal(h.run().recovery.reason,'resume.limit');
});
test('controller replacement honors the countdown and ignores obsolete media events',()=>{
  const h=player(),old=h.v;h.pause();h.tick(30000);h.swap();
  old.paused=false;old.currentTime=55;old.event('playing');h.tick(29000);
  assert.equal(old.plays,1);assert.equal(h.v.plays,0);assert.equal(h.run().paused,true);
  h.tick(1000);assert.equal(h.v.plays,1);h.move();assert.equal(h.run().recovery,undefined);
});
for(const reason of ['other-course','other-lesson','other-video','conflicting','waiting','prompt','owner','blocked','deadline','ended','disconnected']){
  test('no resume on '+reason,()=>{
    const h=player();h.pause();
    if(reason==='other-course')h.page.courseKey='N0000B00001';
    if(reason==='other-lesson')h.page.lessonId='902';
    if(reason==='other-video')h.page.unitId='104';
    if(reason==='conflicting')h.page.identityConflict=true;
    if(reason==='waiting')h.run().waitingAt=h.now();
    if(reason==='prompt')h.run().openPrompt={kind:'device'};
    if(reason==='owner')h.run().ownerId='different';
    if(reason==='blocked')h.page.blockedReason='blocked';
    if(reason==='deadline')h.run().dueAt=h.now()+1000;
    if(reason==='ended')h.v.ended=true;
    if(reason==='disconnected')h.v.isConnected=false;
    h.tick(60000);assert.equal(h.v.plays,1);
    if(reason!=='blocked')assert.equal(h.saves,0);
  });
}
test('a manual play that buffers through the deadline avoids a second play or an expired countdown',()=>{
  const h=player();h.pause();h.tick(59000);
  h.v.paused=false;h.v.event('waiting');h.tick(1000);
  assert.equal(h.run().recovery.reason,'resume.stalled');assert.equal(h.v.plays,1);
  assert.equal(h.w.view().tone,'attention');h.move();assert.equal(h.run().recovery,undefined);
});
for(const mode of ['hold','off','waiting']){
  test('a media source error during a pause does not initiate an exit or discard the pause, '+mode,async()=>{
    const h=player({prefs:{autoResume:mode!=='off'}});h.pause();
    if(mode==='hold')h.w.hold(h.run().recovery.id);
    h.v.error={code:2};h.v.event('error');h.sample();h.tick(61000);await flush();
    assert.equal(h.saves,0);assert.equal(h.reads,0);assert.equal(h.run().phase,'playing');
    assert.equal(h.v.plays,1);assert.equal(h.run().paused,true);
    h.v.error=null;h.move();assert.equal(h.run().recovery,undefined);
    await h.w.poll();assert.equal(h.saves,1);
  });
}
test('a media error during a hold still allows one explicit Stop and save',async()=>{
  const h=player();h.pause();h.manager.hold(h.run().recovery.id);h.tick();
  h.v.error={code:2};h.v.event('error');h.tick(62000);await flush();
  assert.equal(h.saves,0);assert.equal(h.w.view().tone,'attention');
  h.manager.stop();h.tick();await flush();
  assert.equal(h.saves,1);assert.equal(h.run().phase,'stopping-save');assert.equal(h.v.plays,1);
});
test('a repaired media source uses only the next scheduled attempt',async()=>{
  const h=player();h.pause();h.v.error={code:2};h.v.event('error');h.tick(60000);
  assert.equal(h.run().recovery.tries,1);assert.equal(h.v.plays,1);
  h.v.error=null;h.sample();h.tick(59999);assert.equal(h.v.plays,1);
  h.tick(1);assert.equal(h.v.plays,2);h.move();await flush();
  assert.equal(h.run().recovery,undefined);assert.equal(h.saves,0);
});
