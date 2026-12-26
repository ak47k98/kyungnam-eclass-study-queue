import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Keep the shipped dialog guard, click handlers, queue and delayed review. Each
// navigation replaces the worker realm, retaining only GM state and tab metadata.
const bundle=readFileSync(new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url),'utf8');
const source=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/,`
  readLmsPage=readSnapshot;
  kyMountPanel=()=>{};
  installPlaybackController=({token})=>{globalThis.__kyQueueController={token,stop(){}};};
  globalThis.api={start:kyStart,stop:kyStop,advance:kyAdvance,
    poll(){const s=kyLoad();return kyPollAttendance(s,s.run,true);}};
  kyBoot();
})();`);
assert.notEqual(source,bundle,'Cannot instrument the built userscript');
const origin='https://cyber.kyungnam.ac.kr',home=origin+'/ilos/main/main_form.acl';
const course=origin+'/ilos/cls/st/submain/submain_form.acl';
const player=origin+'/ilos/cls/st/online/online_learning_form.acl';
const detail=id=>origin+'/ilos/cls/st/activity/activity_form.acl?m=lecture_weeks&n='+id;
const A='N0000B00000',B='N0000B00001';
const lesson=(id='901',units=['101'],extra={})=>({id,units,done:[],available:true,expired:false,...extra});
const unit=(id,percent)=>({id,title:'Video '+id,percent,studiedSeconds:percent,requiredSeconds:100});
const flush=()=>new Promise(resolve=>setImmediate(resolve));

function queue({courses={[A]:[lesson()]},action=()=> 'prompt',hidden=false,prefs={}}={}){
  const global=Object.keys(courses).length>1;
  const values=new Map([['kyungnam-queue-settings',{mode:global?'global':'current',rate:1,wakeLock:false,...prefs}]]);
  const meta={},visits=[],opens=[],answers=[],manual=[],saved=[],collisions=[];
  const run=()=>values.get('kyungnam-queue-v3')?.run;
  const results=()=>Object.values(run().results||{});
  let now=Date.now(),key=A,next=null,worker;
  function go(url){
    if(next)collisions.push([next,url]);
    next=url;
  }
  function page(url,tab){
    const location=new URL(url);
    location.assign=go;location.reload=()=>go(url);
    const base=location.origin+location.pathname;
    const id=location.searchParams.get('n'),courseKey=key;
    const item=courses[key].find(x=>x.id===id);
    const readSnapshot=()=>{
      if(base===home)return {kind:'home',courses:Object.keys(courses).map(key=>({key,allowed:true}))};
      if(base===course)return {kind:'course-list',courseKey,lessons:courses[courseKey].map(l=>({
        id:l.id,courseKey,title:'Lesson '+l.id,url:detail(l.id),available:l.available,expired:l.expired,
        videoCompletion:l.units.every(u=>l.done.includes(u))?'complete':'incomplete'
      }))};
      if(base===player)return {kind:'player',courseKey};
      return {kind:'detail',courseKey,lessonId:id,units:item.units.map(u=>unit(u,item.done.includes(u)?100:0))};
    };
    const window={addEventListener(){},close(){},confirm(text){manual.push(text);return false;}};
    function open(video){
      const tag=[courseKey,id,video].join('/');
      if(next)collisions.push([next,tag]);
      opens.push(tag);
      const attempt=opens.filter(x=>x===tag).length;
      const kind=action(video,attempt,courseKey,id);
      if(kind==='throw')throw Error('simulated click failure');
      if(kind==='stall')return;
      if(kind==='prompt'){
        const answer=window.confirm('학습을 시작하시겠습니까?');
        answers.push(answer);
        if(!answer)return;
      }
      go(player);
    }
    const document={visibilityState:hidden?'hidden':'visible',hasFocus:()=>!hidden,addEventListener(){},
      querySelector:()=>null,querySelectorAll(selector){
        if(selector==='a.sub_open[kj]')return Object.keys(courses).map(k=>({
          getAttribute:()=>k,click(){key=k;go(course);}
        }));
        if(selector==='button.online_contents_wrap')return item.units.map(u=>({
          getAttribute:()=>'learningGo('+u+')',click:()=>open(u)
        }));
        if(base===player&&selector.includes('button'))return [{getAttribute:()=>'exitLearning()',click(){
          const r=run();saved.push([courseKey,r.lessonId,r.unitId].join('/'));
          courses[courseKey].find(l=>l.id===r.lessonId).done.push(r.unitId);
          go(detail(r.lessonId));
        }}];
        return [];
      }};
    const context={console,URL,window,unsafeWindow:window,document,location,readSnapshot,crypto:{randomUUID},
      Date:class extends Date{static now(){return now;}},
      setTimeout(){},clearTimeout(){},setInterval(){},clearInterval(){},
      GM_getValue:(k,d)=>structuredClone(values.has(k)?values.get(k):d),
      GM_setValue:(k,v)=>values.set(k,structuredClone(v)),GM_addValueChangeListener(){},GM_registerMenuCommand(){},
      GM_getTab:fn=>fn(structuredClone(tab)),GM_saveTab:info=>Object.assign(tab,structuredClone(info)),
      GM_openInTab(url){go(url);return {closed:false,close(){this.closed=true;}};},
      __kyAttendanceReader:({unitId})=>unit(unitId,100)};
    vm.runInNewContext(source,context);
    return context.api;
  }
  const manager=page(global?home:course,{});
  manager.start();
  async function advance(ms=2000){
    now+=ms;
    if(next){
      const url=next;next=null;visits.push(url);
      worker=page(url,meta);
      if(run().phase==='playing')await worker.poll();
    }else worker.advance();
    await flush();
    assert.deepEqual(collisions,[],'two actions in one outgoing document');
  }
  async function until(done){
    for(let i=0;i<100&&!done();i++)await advance();
    assert.ok(done(),'queue did not converge, phase '+run().phase+' opens '+opens.join(','));
  }
  return {run,results,opens,answers,manual,saved,visits,advance,until,stop:manager.stop,
    oldTick:()=>worker.advance(),
    now:()=>now,first:()=>until(()=>opens.length>0),
    finish:()=>until(()=>!['running','stopping'].includes(run().status))};
}

test('normal saves continue through fresh detail documents and skip completed or expired content',async()=>{
  const h=queue({courses:{[A]:[lesson('901',['100','101','102'],{done:['100']}),
    lesson('902',['103'],{done:['103']}),lesson('903',['104'],{expired:true})]},action:()=> 'play'});
  await h.finish();
  assert.equal(h.run().status,'complete');
  assert.deepEqual(h.opens,[A+'/901/101',A+'/901/102']);assert.deepEqual(h.saved,h.opens);
  assert.deepEqual(h.results().map(x=>x.status),['done','done']);
});

test('an unanswered opening prompt defers after 30s and other units and lessons run before one retry',async()=>{
  const h=queue({courses:{[A]:[lesson('901',['100','101','102'],{done:['100']}),lesson('902',['103'])]},
    action:u=>u==='101'?'prompt':'play'});
  await h.first();
  assert.deepEqual(h.answers,[false]);assert.deepEqual(h.manual,[]);
  assert.equal(h.run().openPrompt.deferAt,h.now()+30000);
  await h.advance(29999);
  assert.equal(h.opens.length,1);assert.equal(h.results().length,0);
  await h.advance(1);
  assert.equal(h.results().find(x=>x.unitId==='101')?.status,'deferred');
  await h.finish();
  assert.deepEqual(h.opens,[A+'/901/101',A+'/901/102',A+'/902/103',A+'/901/101']);
  assert.deepEqual(h.saved,[A+'/901/102',A+'/902/103']);
  assert.deepEqual(h.answers,[false,false]);assert.deepEqual(h.manual,[]);
  assert.equal(h.run().status,'partial');
  assert.equal(h.results().find(x=>x.unitId==='101').status,'skipped');
  assert.equal(h.results().filter(x=>x.status==='done').length,2);
});

test('a failed click cannot block the next unit and a successful retry clears obsolete issues',async()=>{
  const h=queue({courses:{[A]:[lesson('901',['101','102'])]},
    action:(u,n)=>u==='101'&&n===1?'throw':'play'});
  await h.first();await h.until(()=>h.results().some(x=>x.status==='deferred'));
  const failure=h.results().find(x=>x.status==='deferred').message;
  await h.finish();
  assert.deepEqual(h.opens,[A+'/901/101',A+'/901/102',A+'/901/101']);
  assert.deepEqual(h.saved,[A+'/901/102',A+'/901/101']);
  assert.equal(h.run().status,'complete');assert.deepEqual(h.run().issues,[]);
  assert.deepEqual(h.results().map(x=>x.status),['done','done']);
  assert.ok(!h.results().some(x=>x.message&&x.message===failure));
});

for(const [hidden,limit] of [[false,45000],[true,90000]]){
  test((hidden?'hidden':'visible')+' detail defers a stalled opening before the general phase timeout',async()=>{
    const h=queue({hidden,courses:{[A]:[lesson('901',['101','102'])]},action:u=>u==='101'?'stall':'play'});
    await h.first();await h.advance(limit-1);
    assert.equal(h.results().length,0);assert.equal(h.opens.length,1);
    await h.advance(2);
    assert.equal(h.results()[0]?.status,'deferred');
    h.oldTick();h.oldTick();
    assert.equal(h.opens.length,1,'the old detail must not dispatch another click before reloading');
    await h.until(()=>h.opens.length===3);
    await h.advance(251000);await h.finish();
    assert.equal(h.run().status,'partial');assert.equal(h.results()[0].status,'skipped');
    assert.deepEqual(h.opens,[A+'/901/101',A+'/901/102',A+'/901/101']);
    assert.deepEqual(h.saved,[A+'/901/102']);
  });
}

test('a stop request overrides a pending deferral without opening another unit',async()=>{
  const h=queue({courses:{[A]:[lesson('901',['101','102'])]}});
  await h.first();assert.ok(h.run().openPrompt);await h.advance(29999);
  h.stop();await h.advance(2000);await h.finish();
  assert.equal(h.run().status,'stopped');assert.equal(h.opens.length,1);
  assert.deepEqual(h.saved,[]);assert.equal(h.results().length,0);
});

test('a fresh course list suppresses retries for completed, expired and unavailable lessons',async()=>{
  const l=lesson();
  for(const change of [{done:['101']},{expired:true},{available:false}]){
    const item={...l},h=queue({courses:{[A]:[item]}});
    await h.first();await h.advance(30001);
    await h.until(()=>h.run().secondPass===true);
    Object.assign(item,change);await h.finish();
    assert.equal(h.opens.length,1);assert.deepEqual(h.saved,[]);
  }
});

test('equal lesson and video numbers in another course have independent retry budgets',async()=>{
  const h=queue({courses:{[A]:[lesson()],[B]:[lesson()]},
    action:(u,n,k)=>k===A||n===1?'prompt':'play'});
  await h.finish();
  assert.deepEqual(h.opens,[A+'/901/101',A+'/901/101',B+'/901/101',B+'/901/101']);
  assert.deepEqual(h.saved,[B+'/901/101']);
  assert.equal(h.run().status,'partial');
  assert.deepEqual(h.results().map(x=>[x.courseKey,x.status]),[[A,'skipped'],[B,'done']]);
});
