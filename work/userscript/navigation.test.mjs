import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Each case starts in a new document without the worker hash. The run is
// already in shared storage, but only GM_getTab can authenticate this tab.
const bundle=readFileSync(new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url),'utf8');
const source=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/, `
  kyMountPanel=()=>{};
  readLmsPage=()=>snapshot;
  clickCourseCard=id=>record('course '+id);
  clickVideoUnit=id=>record('open '+id);
  installPlaybackController=({unitId})=>record('play '+unitId);
  saveAndExit=()=>record('exit');
  kyBoot();
})();`);
assert.notEqual(source,bundle,'Unable to instrument the userscript');
const script=new vm.Script(source);
const origin='https://cyber.kyungnam.ac.kr/ilos/';
const home=origin+'main/main_form.acl',course=origin+'cls/st/submain/submain_form.acl';
const player=origin+'cls/st/online/online_learning_form.acl';
const courseKey='N0000B00000',lessonId='9000001';
const detail=origin+'cls/st/activity/activity_form.acl?m=lecture_weeks&n='+lessonId;
const lesson={courseKey,id:lessonId,title:'Lesson',available:true,url:detail};
const list=videoCompletion=>({kind:'course-list',courseKey,lessons:[{...lesson,videoCompletion}]});
const units=percent=>({kind:'detail',courseKey,lessonId,units:[{id:'101',percent},{id:'102',percent:0}]});
const video=unitId=>({kind:'player',courseKey,lessonId,unitId});
const saved={phase:'verify',lessonId,unitId:'101',attendanceExitStarted:true};
// Name, destination, incoming queue state, DOM snapshot, expected action and next phase.
const transitions=[
  ['home-next',home,{phase:'home-next'},{kind:'home',courses:[{key:courseKey,allowed:true}]},'course '+courseKey,'course'],
  ['course',course,{phase:'course'},list('incomplete'),'navigate '+detail,'detail'],
  ['first-detail',detail,{phase:'detail',lessonId},units(0),'open 101','opening'],
  ['player',player,{phase:'opening',lessonId,unitId:'101'},video('101'),'play 101','playing'],
  ['verify-return',detail,{...saved,needsSaveRefresh:true},units(100),'reload','verify'],
  ['verify-refresh',detail,{...saved,returnReload:true},units(100),'open 102','opening'],
  ['second-player',player,{phase:'opening',lessonId,unitId:'102'},video('102'),'play 102','playing'],
  ['confirm-lesson',course,{phase:'confirm-lesson',lessonId,unitId:'102'},list('complete'),'navigate '+home,'home-next']
];
const owner={kyQueueToken:'run',kyQueueId:'worker'};
function arrive(url,incoming,snapshot,availableAt,identity=owner){
  const start=Date.now(),actions=[],reads=[],timers=new Map();
  let elapsed=0,serial=0;
  const stateKey='kyungnam-queue-v3';
  const initial={catalog:{},run:{
    token:owner.kyQueueToken,ownerId:owner.kyQueueId,status:'running',task:'play',unattended:true,
    mode:'global',rate:1,courseKey,courseKeys:[courseKey,'N0000B00001'],courseIndex:0,
    startedAt:start,changedAt:start,lastAlive:start,logs:[],issues:[],ignored:[],repeats:{101:1,102:1},...incoming
  }};
  const values=new Map([[stateKey,structuredClone(initial)]]);
  const record=action=>actions.push({action,elapsed});
  const location=new URL(url);
  location.assign=target=>record('navigate '+target);
  location.reload=()=>record('reload');
  const document={visibilityState:'hidden',addEventListener(){},querySelector:()=>null};
  const window={document,location,addEventListener(){},close:()=>record('close')};
  function schedule(fn,ms=0,repeat=false){
    timers.set(++serial,{fn,at:elapsed+ms,repeat:repeat?ms:0});
    return serial;
  }
  script.runInNewContext({
    URL,location,document,window,unsafeWindow:window,snapshot:structuredClone(snapshot),record,
    Date:class extends Date{static now(){return start+elapsed;}},
    setTimeout:schedule,setInterval:(fn,ms)=>schedule(fn,ms,true),
    clearTimeout:id=>timers.delete(id),clearInterval:id=>timers.delete(id),
    GM_getValue:(key,fallback)=>structuredClone(values.get(key)??fallback),
    GM_setValue:(key,value)=>values.set(key,structuredClone(value)),
    GM_getTab(callback){
      reads.push(elapsed);
      callback(elapsed<availableAt?{}:structuredClone(identity));
    },
    GM_saveTab(info){
      if(elapsed<availableAt||identity!==owner||info.kyQueueId!==owner.kyQueueId||info.kyQueueToken!==owner.kyQueueToken)
        record('invalid identity write');
    },
    GM_registerMenuCommand(){},GM_addValueChangeListener(){}
  });
  // Run the real retry and queue timers. Stop at the first navigation, as
  // a new document would replace this one. No actual browser timers run.
  for(;elapsed<=100000&&!actions.length;elapsed+=500){
    for(const [id,timer] of [...timers]){
      if(timer.at>elapsed||!timers.has(id))continue;
      if(timer.repeat)timer.at+=timer.repeat;
      else timers.delete(id);
      timer.fn();
    }
    if(elapsed<availableAt||identity!==owner)assert.deepEqual(values.get(stateKey),initial);
  }
  return {run:values.get(stateKey).run,reads,actions};
}
for(const [name,url,incoming,snapshot,expected,phase] of transitions){
  for(const delay of [0,1000,5000,15000,70000]){
    test(`navigation ${name} advances once when tab identity is available after ${delay} ms`,()=>{
      const {run,reads,actions}=arrive(url,incoming,snapshot,delay);
      assert.deepEqual(actions.map(x=>x.action),[expected],`tab read times in ms: ${reads}`);
      assert.ok(actions[0].elapsed>=delay);
      assert.ok(reads.at(-1)>=delay);
      assert.equal(run.phase,phase);
      assert.equal(run.status,'running');
      assert.equal(run.ownerId,owner.kyQueueId);
    });
  }
  test(`navigation ${name} does not act on missing, foreign or manager metadata`,()=>{
    for(const identity of [{},{...owner,kyQueueId:'other'},{...owner,kyQueueToken:'old'},{kyManagerToken:owner.kyQueueToken}]){
      const {reads,actions}=arrive(url,incoming,snapshot,1000,identity);
      assert.deepEqual(actions,[]);
      assert.ok(reads.length<=8,'tab reads must be bounded');
    }
  });
}
