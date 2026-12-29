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
  globalThis.api={start:kyStart,stop:kyStop,advance:kyAdvance,rank:()=>kyRank(kyLoad()),deadline:kyDeadline,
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

function queue({courses={[A]:[lesson()]},action=()=> 'prompt',hidden=false,prefs={},readDetail=x=>x,readCourse=x=>x,startAt=Date.now(),task='play',catalog={}}={}){
  const global=Object.keys(courses).length>1;
  const values=new Map([['kyungnam-queue-settings',{mode:global?'global':'current',rate:1,wakeLock:false,...prefs}]]);
  const meta={},visits=[],opens=[],answers=[],manual=[],saved=[],collisions=[];
  const run=()=>values.get('kyungnam-queue-v3')?.run;
  const results=()=>Object.values(run().results||{});
  values.set('kyungnam-queue-v3',{run:null,catalog});
  let now=startAt,key=A,next=null,worker;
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
      if(base===course)return readCourse({kind:'course-list',courseKey,lessons:courses[courseKey].map(l=>({
        id:l.id,courseKey,title:'Lesson '+l.id,url:detail(l.id),available:l.available,expired:l.expired,deadline:l.deadline,
        videoCompletion:l.units.every(u=>l.done.includes(u))?'complete':'incomplete'
      }))});
      if(base===player)return {kind:'player',courseKey};
      return readDetail({kind:'detail',courseKey,lessonId:id,units:item.units.map(u=>unit(u,item.done.includes(u)?100:0))});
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
      if(kind==='prompt'||kind==='device'){
        const answer=window.confirm(kind==='device'?
          '다른 기기나 브라우저에서 강의를 시청 중입니다. 연결을 해제하고 시청 하시겠습니까?':'학습을 시작하시겠습니까?');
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
  manager.start(task);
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
  return {run,results,opens,answers,manual,saved,visits,advance,until,stop:manager.stop,rank:manager.rank,deadline:manager.deadline,
    refresh:()=>go(visits.at(-1)),authorize:on=>values.set('kyungnam-round-confirm',on?run().token:''),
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

// Mutate only the detail snapshot. The real controller still owns the
// original click, decision deadlines, dialog handling and tab checks.
function interruptedOpening(kind,hidden=false){
  let mutate=()=>{};
  const h=queue({hidden,courses:{[A]:[lesson('901',['101','102'])]},
    action:(id,n)=>id==='101'&&n===1?kind:'play',
    readDetail:page=>{mutate(page);return page;}});
  return {...h,change:fn=>{mutate=fn;},restore:()=>{mutate=()=>{};}};
}
for(const [kind,delay] of [['prompt',30000],['stall',90000],['device',60000]]){
  for(const missing of ['list','percent']){
    test(kind+' preserves its decision when the '+missing+' is temporarily missing',async()=>{
      const h=interruptedOpening(kind,true);
      await h.first();const visits=h.visits.length;
      h.change(page=>{if(missing==='list')page.units=[];else page.units[0].percent=null;});
      await h.advance(delay);
      const deadline=h.now()+20000;
      assert.equal(h.run().openPrompt.loadingUntil,deadline);
      await h.advance(12000);
      assert.equal(h.run().openPrompt.loadingUntil,deadline);
      assert.equal(h.visits.length,visits);assert.equal(h.opens.length,1);
      assert.deepEqual(h.results(),[]);assert.equal(h.run().deviceRetries,0);
      h.restore();await h.advance(7999);
      if(kind==='device'){
        assert.equal(h.run().deviceRetries,1);assert.equal(h.opens.length,2);
      }else assert.equal(h.results()[0].status,'deferred');
      await h.finish();
      assert.equal(h.run().status,'complete');assert.deepEqual(h.manual,[]);
      assert.deepEqual(h.opens,(kind==='device'?['101','101','102']:['101','102','101']).map(id=>A+'/901/'+id));
      assert.equal(h.saved.length,2);
    });
  }
}

test('a detail refresh cannot extend the render deadline or grant a late device retry',async()=>{
  const h=interruptedOpening('device');
  await h.first();h.change(page=>{page.units=[];});await h.advance(60000);
  const until=h.run().openPrompt.loadingUntil;
  h.refresh();await h.advance(15000);
  assert.equal(h.run().openPrompt.loadingUntil,until);
  h.restore();await h.advance(5000);await h.advance(90000);
  assert.equal(h.run().openPrompt.kind,'device');
  assert.ok(!h.run().openPrompt.retryAt&&!h.run().openPrompt.loadingUntil);
  assert.equal(h.opens.length,1);assert.deepEqual(h.manual,[]);
});

test('render recovery never grants consent or overrides a stop',async()=>{
  for(const choice of ['stop','approve','revoke']){
    const h=interruptedOpening('prompt');
    await h.first();const due=h.run().openPrompt.deferAt;
    h.change(page=>{page.units=[];});h.authorize(true);await h.advance(1000);
    assert.ok(h.run().openPrompt.loadingUntil);
    if(choice==='stop')h.stop();
    if(choice==='revoke')h.authorize(false);
    h.restore();await h.advance();
    if(choice==='stop'){
      assert.equal(h.run().status,'stopped');assert.deepEqual(h.results(),[]);
    }else if(choice==='approve'){
      assert.equal(h.opens.length,2);assert.equal(h.run().openPrompt,undefined);continue;
    }else{
      assert.equal(h.run().openPrompt.deferAt,due);
      assert.ok(!h.run().openPrompt.loadingUntil);
      await h.advance(due-h.now());assert.equal(h.results()[0].status,'deferred');
    }
    assert.equal(h.opens.length,1);assert.deepEqual(h.saved,[]);
  }
});

test('a changed or ambiguous target ends the render wait without a click',async()=>{
  for(const mutate of [
    page=>{page.courseKey=B;},page=>{page.lessonId='902';},page=>{page.units.shift();},
    page=>{page.units.push(page.units[0]);},page=>{page.units[0].percent=-1;}
  ]){
    const h=interruptedOpening('device');
    await h.first();h.change(page=>{page.units=[];});await h.advance(60000);
    h.change(mutate);await h.advance();h.restore();await h.advance();
    assert.ok(!h.run().openPrompt.retryAt&&!h.run().openPrompt.loadingUntil);
    assert.equal(h.opens.length,1);assert.deepEqual(h.results(),[]);
  }
});

test('fresh completion while the detail reloads prevents the scheduled retry',async()=>{
  const h=interruptedOpening('device');
  await h.first();h.change(page=>{page.units[0].percent=null;});await h.advance(60000);
  h.change(page=>{page.units[0].percent=100;});await h.advance();
  assert.equal(h.results()[0].status,'done');assert.equal(h.run().openPrompt,undefined);
  assert.equal(h.run().deviceRetries,0);
  await h.advance();
  assert.deepEqual(h.opens,[A+'/901/101',A+'/901/102']);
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

test('two full courses recover from mixed failures without duplicate saves or cross-course retries',async()=>{
  const makeLessons=()=>[
    ...Array.from({length:10},(_,i)=>lesson(String(901+i),['100','101','102'],{done:['100']})),
    lesson('911',['103'],{expired:true}),lesson('912',['104'],{done:['104']})
  ];
  const courses={[A]:makeLessons(),[B]:makeLessons()};
  const expected=Object.keys(courses).flatMap(key=>courses[key].slice(0,10).flatMap(l=>['101','102'].map(id=>[key,l.id,id].join('/'))));
  const h=queue({courses,hidden:true,
    readDetail(page){
      if(page.lessonId==='901'&&!courses[page.courseKey][1].done.includes('101'))page.units=[];
      return page;
    },
    action(id,attempt,key,l){
      if(attempt>1)return 'play';
      return ({'903/101':'prompt','905/102':'throw','907/101':'stall','908/102':'device'})[l+'/'+id]||'play';
    }});
  let freezes=0;
  for(let i=0;i<500&&h.run().status==='running';i++){
    const freeze=h.run().phase==='confirm-lesson'&&h.run().lessonId==='906';
    if(freeze)freezes++;
    await h.advance(freeze?351000:4000);
  }
  assert.equal(freezes,2);
  assert.equal(h.run().status,'complete');
  assert.deepEqual(h.saved.slice().sort(),expected.slice().sort());
  assert.equal(h.opens.length,48);
  assert.deepEqual(h.answers,[false,false,false,false]);assert.deepEqual(h.manual,[]);
  assert.equal(h.results().length,40);assert.ok(h.results().every(x=>x.status==='done'));
  assert.equal(h.run().issues.length,2);assert.ok(h.run().issues.every(i=>i.expired));
});

const C='N0000B00002';
const startAt=Date.parse('2026-12-27T14:00:00Z'); // Dec 27, 23:00 KST
const dated=(id,deadline,extra={})=>lesson(id,['101'],{deadline,...extra});
test('Korean deadlines do not depend on the computer time zone and handle midnight, noon and year boundaries',()=>{
  const {deadline}=queue({startAt});
  const samples=[
    ['12월 28일 (월) 오전 12:00','2026-12-27T15:00:00Z'],
    ['2026년 12월 28일(월) 오후 12:15','2026-12-28T03:15:00Z'],
    ['2026.12.28. 23:59:00','2026-12-28T14:59:00Z'],
    ['2026-12-29 9:15 pm','2026-12-29T12:15:00Z'],
    ['12/29 09:30','2026-12-29T00:30:00Z'],
    ['1월 1일 (금) 오후 11:59','2027-01-01T14:59:00Z'],
    ['12월 28일','2026-12-28T15:00:00Z'],
    ['2028년 2월 29일 오전 9:00','2028-02-29T00:00:00Z']
  ];
  for(const [raw,expected] of samples)assert.equal(deadline(raw),Date.parse(expected),raw);
  for(const raw of ['','만료됨','D-3','미정','2026-02-29','12월 32일','2026-04-31 09:20','오후 9:30','2026-12-30 24:33','12월 27일 오후 13:20','12월 31일 10:67'])assert.equal(deadline(raw),null,raw);
});
test('one global Start scans all lists, interleaves individual lessons across courses, then plays unknown dates last',async()=>{
  const seen=[],courses={
    [A]:[dated('901','1월 1일 오후 1:00'),dated('902','12월 28일 오전 8:00'),dated('903','12월 28일 오전 1:00',{done:['101']})],
    [B]:[dated('901','12월 30일 10:00'),dated('902','12월 27일 오후 10:59'),dated('903','12월 31일 11:00',{available:false})],
    [C]:[dated('901','TBD'),dated('902','2026-12-28 09:15'),dated('903','만료됨',{expired:true})]
  };
  const h=queue({startAt,courses,readCourse:p=>{seen.push(p.courseKey);return p;},action:()=> 'play'});
  await h.first();assert.deepEqual(seen.slice(0,3),[A,B,C]);assert.equal(h.opens.length,1);
  assert.deepEqual(Array.from(h.rank(),l=>[l.courseKey,l.id]),[[A,'902'],[C,'902'],[B,'901'],[A,'901'],[C,'901']]);
  await h.finish();
  assert.deepEqual(h.opens,[A+'/902/101',C+'/902/101',B+'/901/101',A+'/901/101',C+'/901/101']);
  assert.deepEqual(h.saved,h.opens);assert.ok(h.results().every(x=>x.status==='done'));
  assert.equal(h.run().issues.filter(x=>x.expired).length,2);
  assert.equal(h.run().issues.filter(x=>x.unavailable).length,1);
});
test('read-only global scan shows the same deadline preview without opening a lesson',async()=>{
  const h=queue({startAt,task:'scan',courses:{[A]:[dated('901','12월 31일')],[B]:[dated('901','12월 28일')]}});
  await h.finish();
  assert.equal(h.run().status,'complete');assert.deepEqual(h.opens,[]);
  assert.deepEqual(Array.from(h.rank(),l=>l.courseKey),[B,A]);
});
test('global playback rechecks the winner for changed dates and completion on arrival',async()=>{
  const first=dated('901','12월 28일'),second=dated('902','12월 29일');
  const h=queue({startAt,courses:{[A]:[first,second],[B]:[dated('901','12월 30일')]},action:()=> 'play'});
  await h.until(()=>h.run().plan.stage==='play');
  first.done.push('101');second.deadline='1월 5일';
  await h.finish();
  assert.deepEqual(h.opens,[B+'/901/101',A+'/902/101']);
  assert.deepEqual(h.saved,h.opens);
});
test('a failed current scan never reuses last run’s cached lessons',async()=>{
  const stale={...dated('999','12월 28일'),courseKey:A,videoCompletion:'incomplete'};
  const h=queue({startAt,catalog:{[A]:{lessons:[stale]}},courses:{[A]:[lesson()],[B]:[lesson()]},
    readCourse:p=>p.courseKey===A?{...p,kind:'course-detail',lessons:[]}:p,action:()=> 'play'});
  await h.finish();assert.deepEqual(h.opens,[B+'/901/101']);assert.equal(h.run().status,'partial');
  assert.equal(h.run().issues.filter(x=>x.navigation).length,1);
});
test('expired during global scan, stable ties, and no playback of past or unavailable items',async()=>{
  const h=queue({startAt,courses:{
    [A]:[dated('901','12월 27일 23:00:05'),dated('903','12월 31일'),dated('902','12월 31일')],
    [B]:[dated('901','12월 31일'),dated('902','12월 27일 22:59')]
  },action:()=> 'play'});
  await h.finish();assert.equal(h.run().status,'complete');
  assert.deepEqual(h.opens,[A+'/903/101',A+'/902/101',B+'/901/101']);
  assert.equal(h.run().issues.filter(x=>x.expired).length,2);
});
test('Stop during global scan cannot open the selected lesson',async()=>{
  const h=queue({startAt,courses:{[A]:[lesson()],[B]:[lesson()]}});
  await h.until(()=>h.run().plan.rows[0]?.state==='ready');
  h.stop();await h.finish();assert.deepEqual(h.opens,[]);assert.equal(h.run().status,'stopped');
});
test('single course mode retains the list order',async()=>{
  const h=queue({startAt,courses:{[A]:[dated('901','12월 31일'),dated('902','12월 28일')]},action:()=> 'play'});
  await h.finish();assert.deepEqual(h.opens,[A+'/901/101',A+'/902/101']);
});

for(const outcome of ['late','missing']){
  test('a partial course list cannot silently drop the global winner, '+outcome,async()=>{
    let reads=0;
    const h=queue({startAt,courses:{[A]:[dated('901','12월 28일'),dated('902','12월 31일')],[B]:[dated('901','12월 30일')]},
      action:()=> 'play',readCourse:p=>{
        if(p.courseKey===A&&++reads>1&&(outcome==='missing'||reads<5))p.lessons.shift();
        return p;
      }});
    await h.finish();
    assert.deepEqual(h.opens,outcome==='late'?[A+'/901/101',B+'/901/101',A+'/902/101']:[B+'/901/101',A+'/902/101']);
    assert.equal(h.run().status,outcome==='late'?'complete':'partial');
    assert.equal(h.run().issues.filter(x=>x.missing).length,outcome==='late'?0:1);
  });
}
test('repeated changes of the next deadline cannot cause an endless course switch',async()=>{
  let day=1;
  const h=queue({startAt,courses:{[A]:[lesson()],[B]:[lesson()]},action:()=> 'play',readCourse:p=>{
    p.lessons[0].deadline='2027-01-'+(day++);return p;
  }});
  await h.finish();
  assert.equal(h.run().status,'error');assert.deepEqual(h.opens,[]);assert.ok(h.visits.length<22);
});
test('all lessons expired or already completed finishes without opening any course player',async()=>{
  const h=queue({startAt,courses:{[A]:[dated('901','12월 27일 오후 1:00')],[B]:[dated('901','1월 2일',{done:['101']})]},action:()=> 'play'});
  await h.finish();
  assert.equal(h.run().status,'complete');assert.deepEqual(h.opens,[]);assert.equal(h.run().issues.length,1);
});
test('global detail expires while a device prompt is waiting, with no further click',async()=>{
  const h=queue({startAt,courses:{[A]:[dated('901','12월 27일 오후 11:01')],[B]:[dated('901','1월 1일')]},
    action:(_u,_n,k)=>k===A?'device':'play'});
  await h.first();await h.advance(70000);await h.finish();
  assert.deepEqual(h.opens,[A+'/901/101',B+'/901/101']);assert.deepEqual(h.saved,[B+'/901/101']);
  assert.equal(h.run().issues.filter(x=>x.expired).length,1);
});
