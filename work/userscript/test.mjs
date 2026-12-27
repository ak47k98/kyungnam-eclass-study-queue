import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const file=new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url);
const bundle=readFileSync(file,'utf8');
const testBundle=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/,
  `const nativeExit=saveAndExit,nativePlayback=installPlaybackController;globalThis.testApi={restorePlayback(){installPlaybackController=nativePlayback;},theme:kyResolvedTheme,restoreExit:()=>{saveAndExit=nativeExit;},start:kyStart,advance:kyAdvance,media:kyMedia,stop:kyStop,watchdog:kyParentWatchdog,retryOpen:kyRetryOpen,
    diagnosis:()=>({detail:kyTitleDetail,status:kyTitleStatus}),translate:kyTranslate,title:kyDisplayTitle,meta:kyLessonMeta,lessonGroups:kyLessonGroups,lang:{set:kySetLang,loc:kyLoc,t:kyT},ui:KY_UI,
    poll:()=>{const s=kyLoad();return kyPollAttendance(s,s.run,true);},parseUnit:kyParseUnitFragment,
    commit:kySave,reset:kyForceReset,setup(p){readLmsPage=()=>p;clickCourseCard=(key)=>testCommands.push(['course',key]);clickVideoUnit=(id,expired)=>testCommands.push(['unit',id,expired]);saveAndExit=()=>testCommands.push(['save']);installPlaybackController=c=>{globalThis.__kyQueueController={token:c.token,stop(){}};testCommands.push(['player',c]);};kyMountPanel=()=>{};},courseClick:fn=>{clickCourseCard=fn;},boot:kyBoot};\n})();`);
if(testBundle===bundle)throw new Error('Could not instrument userscript for isolated tests');
const key='N0000B00000',origin='https://cyber.kyungnam.ac.kr';
const lesson={id:'9000001',courseKey:key,title:'target',available:true,videoCompletion:'incomplete',url:origin+'/ilos/cls/st/activity/activity_form.acl?m=lecture_weeks&n=9000001'};
const course=complete=>({kind:'course-list',courseKey:key,lessons:[{...lesson,videoCompletion:complete?'complete':'incomplete'}]});
const detail=percent=>({kind:'detail',courseKey:key,lessonId:lesson.id,units:[{id:'101',title:'unit',percent,studiedSeconds:percent,requiredSeconds:100}]});
function createHarness(){
  const values=new Map(),commands=[],opened=[];let closeCount=0;
  function page(snapshot,url,tab={}){
    const timers=[],location={href:url,get pathname(){return new URL(this.href).pathname;},assign(next){commands.push(['navigate',next]);this.href=next;},reload(){commands.push(['reload',this.href]);}};
    const window={close(){closeCount++;},confirm(){return window.manual?window.manual():true;}};
    const context={console,URL,Date,crypto:{randomUUID},location,window,unsafeWindow:window,testCommands:commands,
      __kyAttendanceReader:(r)=>({id:r?.unitId,percent:0,studiedSeconds:0,requiredSeconds:100}),
      setInterval:f=>{timers.push(f);return timers.length;},clearInterval:()=>{},setTimeout:f=>{timers.push(f);return timers.length;},clearTimeout:()=>{},
      GM_getValue:(k,d)=>structuredClone(values.has(k)?values.get(k):d),GM_setValue:(k,v)=>values.set(k,structuredClone(v)),
      GM_getTab:cb=>cb(structuredClone(tab)),GM_saveTab:t=>{for(const k of Object.keys(tab))delete tab[k];Object.assign(tab,structuredClone(t));},
      GM_registerMenuCommand:()=>{},GM_addValueChangeListener:()=>{},GM_openInTab:(u,options)=>{const handle={closed:false,close(){this.closed=true;this.onclose?.();}};opened.push({url:u,options,handle});return handle;},
    };
    vm.createContext(context);vm.runInContext(testBundle,context);context.testApi.setup(snapshot);
    return {api:context.testApi,context,location,timers,tab,window,boot:()=>context.testApi.boot()};
  }
  return {values,commands,opened,page,get state(){return values.get('kyungnam-queue-v3');},get closeCount(){return closeCount;}};
}

function returnWithFreshDocument(h,snapshot,url,tab){
  h.page(snapshot,url,tab).boot();
  assert.equal(h.commands.at(-1)[0],'reload');
  const fresh=h.page(snapshot,url,tab);fresh.boot();return fresh;
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const readyUnit=(id='101')=>({id,percent:100,studiedSeconds:100,requiredSeconds:100});
const waitUnit=(id='101',studied=50)=>({id,percent:studied,studiedSeconds:studied,requiredSeconds:100});
function useAttendance(page,unit){page.context.__kyAttendanceReader=()=>unit;return page;}
async function finishAttendance(worker){await flush();await worker.api.poll();}

test('the shipped deliverable is a local Tampermonkey userscript with narrow matching and no Chrome dependency',()=>{
  assert.match(bundle,/==UserScript==/);assert.match(bundle,/@match\s+https:\/\/cyber\.kyungnam\.ac\.kr\/ilos\/\*/);
  assert.match(bundle,/@noframes/);assert.doesNotMatch(bundle,/chrome\.(runtime|scripting|tabs)/);
  assert.doesNotMatch(bundle,/@(?:require|connect)\s/);assert.doesNotMatch(bundle,/GM_xmlhttpRequest/);
});

test('Tampermonkey tab metadata preserves one owner across real document restarts and verifies progress before completion',async()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  assert.equal(h.state.run.status,'running');assert.match(h.opened[0].url,/#kyq-worker=/);
  const tab={};let worker=h.page(course(),h.opened[0].url,tab);worker.boot();assert.equal(h.state.run.phase,'detail');
  worker=h.page(detail(0),lesson.url,tab);worker.boot();assert.equal(h.state.run.phase,'opening');
  worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();assert.equal(h.state.run.phase,'playing');
  useAttendance(worker,readyUnit());
  const token=h.state.run.token;
  worker.api.media({type:'MEDIA_ENDED',token,unitId:'101'});assert.equal(h.state.run.phase,'attendance-wait');assert.equal(h.state.run.status,'running');
  await finishAttendance(worker);assert.equal(h.state.run.phase,'verify');
  worker=returnWithFreshDocument(h,detail(50),lesson.url,tab);assert.equal(h.state.run.repeats['101'],1);
  assert.equal(Object.values(h.state.run.results)[0].status,'pending');
  worker=h.page(course(true),origin+'/ilos/cls/st/submain/submain_form.acl',tab);
  useAttendance(worker,readyUnit());worker.boot();await flush();
  assert.equal(Object.values(h.state.run.results)[0].status,'done');
  assert.equal(h.state.run.status,'complete');assert.equal(h.closeCount,1);
});

test('global mode enumerates every course and a copied worker URL cannot acquire a second owner',()=>{
  const h=createHarness();h.values.set('kyungnam-queue-settings',{mode:'global',rate:1});
  h.page({kind:'home',courses:[]},origin+'/ilos/main/main_form.acl').api.start('scan');
  const home={kind:'home',courses:[{key,allowed:true},{key,allowed:true},{key:'OTHER',allowed:true}]};
  h.page(home,h.opened[0].url,{}).boot();assert.deepEqual(h.state.run.courseKeys,[key,'OTHER']);assert.equal(h.commands.filter(x=>x[0]==='course').length,1);
  h.page(home,h.opened[0].url,{}).boot();assert.equal(h.commands.filter(x=>x[0]==='course').length,1);
});

test('a course without a readable lesson list is skipped after a grace period and the queue continues',()=>{
  const h=createHarness();h.values.set('kyungnam-queue-settings',{mode:'global',rate:1});
  h.page({kind:'home',courses:[]},origin+'/ilos/main/main_form.acl').api.start('scan');
  const home={kind:'home',courses:[{key,allowed:true},{key:'OTHER',allowed:true}]};
  const tab={};h.page(home,h.opened[0].url,tab).boot();
  const courseUrl=origin+'/ilos/cls/st/submain/submain_form.acl',unreadable={kind:'course-detail',courseKey:key,lessons:[]};
  h.page(unreadable,courseUrl,tab).boot();
  assert.equal(h.state.run.phase,'course');assert.equal(h.state.run.issues.length,0);
  h.state.run.courseDetailAt=Date.now()-11000;
  h.page(unreadable,courseUrl,tab).boot();
  assert.equal(h.state.run.issues.length,1);
  assert.equal(h.state.run.issues[0].courseKey,key);assert.equal(h.state.run.issues[0].lessonId,null);
  assert.match(h.state.run.issues[0].message,/课时列表无法读取/);
  assert.equal(h.state.run.courseKey,'OTHER');assert.equal(h.state.run.status,'running');
  assert.deepEqual(h.commands.at(-1),['navigate',origin+'/ilos/main/main_form.acl']);
});

test('a single course with no readable lesson list ends as partial and closes the worker',()=>{
  const h=createHarness();h.values.set('kyungnam-queue-settings',{mode:'global',rate:1});
  h.page({kind:'home',courses:[]},origin+'/ilos/main/main_form.acl').api.start('scan');
  const home={kind:'home',courses:[{key,allowed:true}]};
  const tab={};h.page(home,h.opened[0].url,tab).boot();
  const courseUrl=origin+'/ilos/cls/st/submain/submain_form.acl',unreadable={kind:'course-detail',courseKey:key,lessons:[]};
  h.page(unreadable,courseUrl,tab).boot();
  h.state.run.courseDetailAt=Date.now()-11000;
  h.page(unreadable,courseUrl,tab).boot();
  assert.equal(h.state.run.status,'partial');assert.equal(h.closeCount,1);
  assert.match(h.state.run.message,/部分课时/);
});

test('a failing course entry click is recorded against the course and the queue moves on',()=>{
  const h=createHarness();h.values.set('kyungnam-queue-settings',{mode:'global',rate:1});
  h.page({kind:'home',courses:[]},origin+'/ilos/main/main_form.acl').api.start('scan');
  const home={kind:'home',courses:[{key,allowed:true},{key:'OTHER',allowed:true}]};
  const tab={},first=h.page(home,h.opened[0].url,tab);
  first.api.courseClick(()=>{throw new Error('首页没有找到课程入口。');});
  first.boot();
  assert.equal(h.state.run.issues.length,1);
  assert.equal(h.state.run.issues[0].courseKey,key);assert.equal(h.state.run.issues[0].lessonId,null);
  assert.match(h.state.run.issues[0].message,/进入课程失败/);
  assert.equal(h.state.run.courseIndex,1);assert.equal(h.state.run.courseKey,'OTHER');
});

test('a course entry click that never navigates is skipped after the grace period',()=>{
  const h=createHarness();h.values.set('kyungnam-queue-settings',{mode:'global',rate:1});
  h.page({kind:'home',courses:[]},origin+'/ilos/main/main_form.acl').api.start('scan');
  const home={kind:'home',courses:[{key,allowed:true},{key:'OTHER',allowed:true}]};
  const tab={};h.page(home,h.opened[0].url,tab).boot();
  assert.equal(h.state.run.phase,'course');
  h.state.run.courseClickAt=Date.now()-21000;
  h.page(home,h.opened[0].url,tab).boot();
  assert.equal(h.state.run.issues.length,1);
  assert.match(h.state.run.issues[0].message,/未跳转/);
  assert.equal(h.state.run.courseKey,'OTHER');
});

test('global mode notes the separate non-regular course list without marking the run partial',()=>{
  const h=createHarness();h.values.set('kyungnam-queue-settings',{mode:'global',rate:1});
  h.page({kind:'home',courses:[]},origin+'/ilos/main/main_form.acl').api.start('scan');
  const home={kind:'home',courses:[{key,allowed:true}]};
  const tab={},first=h.page(home,h.opened[0].url,tab);
  first.context.document={visibilityState:'visible',querySelector:s=>s==='#nr_card_list .nr_item'?{}:null};
  first.boot();
  assert.equal(h.state.run.issues.length,0);
  assert.ok(h.state.run.logs.some(l=>/非正规/.test(l.text)),h.state.run.logs.map(l=>l.text).join(' | '));
});

test('current mode needs a course page, even with courses on the portal home',()=>{
  const h=createHarness(),home={kind:'home',courses:[{key,allowed:true}]};
  assert.throws(()=>h.page(home,origin+'/ilos/main/main_form.acl').api.start(),/当前课程模式/);
});
test('stale observer must recheck and preserve the scene until a manual reset',()=>{
  const h=createHarness(),p=h.page(course(),origin);p.api.start();
  let now=Date.now();p.context.Date=class extends Date{static now(){return now;}};
  now+=301000;p.api.advance();assert.equal(h.state.run.status,'running');
  assert.throws(()=>p.api.start(),/已有队列/);
  now+=14999;p.api.advance();assert.equal(h.state.run.status,'running');
  now++;p.api.advance();assert.equal(h.state.run.status,'error');
  assert.match(h.state.run.message,/心跳中断/);assert.throws(()=>p.api.start(),/强制重置/);
  p.api.reset();p.api.start();assert.equal(h.state.run.status,'running');
});

test('media failure hands off to attendance wait instead of closing the worker',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,waitUnit());
  const token=h.state.run.token;worker.api.media({type:'MEDIA_ERROR',token,unitId:'101',message:'media did not load'});
  assert.equal(h.state.run.phase,'attendance-wait');assert.equal(h.state.run.status,'running');
  await flush();
  assert.equal(h.commands.some(x=>x[0]==='save'),false);
  worker.api.media({type:'MEDIA_ENDED',token,unitId:'101'});
  assert.equal(h.commands.some(x=>x[0]==='save'),false);
  useAttendance(worker,readyUnit());
  await worker.api.poll();await worker.api.poll();
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  assert.equal(h.state.run.phase,'verify');
});

test('other-device prompts remain manual even with consent',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  h.values.set('kyungnam-round-confirm',h.state.run.token);
  let prompted=false;
  worker.window.manual=()=>{prompted=true;return false;};
  const answer=worker.window.confirm('다른 기기나 브라우저에서 강의를 시청 중입니다.\n연결을 해제하고 시청 하시겠습니까?');
  assert.equal(answer,false);
  assert.equal(h.state.run.status,'error');
  assert.ok(prompted);assert.equal(h.state.run.waitingAt,0);
});

test('watchdog allows a grace interval then preserves an unresponsive worker for inspection',()=>{
  const h=createHarness(),parent=h.page(course(),origin);parent.api.start();
  let now=Date.now()+121000;parent.context.Date=class extends Date{static now(){return now;}};
  parent.api.watchdog();
  assert.equal(h.state.run.status,'running');now+=16000;parent.api.watchdog();
  assert.equal(h.state.run.status,'error');assert.equal(h.opened[0].handle.closed,false);
  assert.match(h.state.run.message,/保存结果未确认/);
  parent.api.reset();assert.equal(h.opened[0].handle.closed,true);
});

test('a platform period restriction exits normally, retains the incomplete lesson and continues to the next one',async()=>{
  const h=createHarness(),second={...lesson,id:'9000002',url:lesson.url.replace('9000001','9000002')};
  const snapshot={...course(),lessons:[lesson,second]};
  h.page(snapshot,origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(snapshot,h.opened[0].url,tab).boot();h.page(detail(86),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key,blockedReason:'平台提示不在学习期间，无法播放此课时。'},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);
  worker.boot();worker.api.advance();
  assert.equal(h.state.run.phase,'blocked-save');assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  assert.equal(h.commands.some(x=>x[0]==='player'),false);
  h.page(detail(86),lesson.url,tab).boot();
  assert.deepEqual(h.state.run.ignored,[lesson.id]);assert.equal(h.state.run.issues.length,1);
  assert.equal(h.state.catalog[key].lessons[0].videoCompletion,'incomplete');
  h.page(snapshot,origin+'/ilos/cls/st/submain/submain_form.acl',tab).boot();
  assert.equal(h.state.run.lessonId,second.id);assert.equal(h.state.run.status,'running');
  const secondDetail={...detail(0),lessonId:second.id};h.page(secondDetail,second.url,tab).boot();
  const secondWorker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);secondWorker.boot();
  useAttendance(secondWorker,readyUnit());
  secondWorker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  await finishAttendance(secondWorker);
  returnWithFreshDocument(h,{...detail(100),lessonId:second.id},second.url,tab);
  h.page({...snapshot,lessons:[lesson,{...second,videoCompletion:'complete'}]},origin+'/ilos/cls/st/submain/submain_form.acl',tab).boot();
  await flush();assert.equal(h.state.run.status,'partial');assert.equal(h.state.catalog[key].lessons[0].videoCompletion,'incomplete');
});

test('expired incomplete lessons are skipped before navigation while current unfinished lessons run',()=>{
  const h=createHarness(),second={...lesson,id:'9000002',url:lesson.url.replace('9000001','9000002')};
  const snapshot={...course(),lessons:[{...lesson,expired:true},second]};
  h.page(snapshot,origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  h.page(snapshot,h.opened[0].url,{}).boot();
  assert.equal(h.state.run.lessonId,second.id);assert.deepEqual(h.state.run.ignored,[lesson.id]);
  assert.match(h.state.run.issues[0].message,/过期/);
  assert.equal(h.commands.some(x=>x[0]==='navigate'&&x[1]===lesson.url),false);
  assert.equal(h.state.catalog[key].lessons[0].videoCompletion,'incomplete');
});

test('a stale worker write cannot erase a stop request or accept a late video-ended event',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  const stale=structuredClone(h.state);parent.api.stop();worker.api.commit(stale);
  assert.equal(h.state.run.status,'stopping');
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  assert.equal(h.state.run.phase,'playing');assert.equal(h.commands.filter(x=>x[0]==='save').length,0);
  worker.api.advance();assert.equal(h.state.run.phase,'stopping-save');
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  returnWithFreshDocument(h,detail(0),lesson.url,tab);assert.equal(h.state.run.status,'stopped');
});


test('refreshing the owned player restores media control without choosing another unit or losing stop intent',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const snapshot={kind:'player',courseKey:key},url=origin+'/ilos/cls/st/online/online_learning_form.acl';
  let worker=h.page(snapshot,url,tab);worker.boot();
  const owner=h.state.run.ownerId,token=h.state.run.token;
  assert.equal(h.commands.filter(x=>x[0]==='player').length,1);
  worker=h.page(snapshot,url,tab);worker.boot();
  assert.equal(h.commands.filter(x=>x[0]==='player').length,2);
  assert.equal(h.state.run.ownerId,owner);assert.equal(h.state.run.token,token);
  assert.equal(h.state.run.unitId,'101');assert.equal(h.state.run.repeats['101'],1);
  worker.api.advance();assert.equal(h.commands.filter(x=>x[0]==='player').length,2);
  parent.api.stop();h.page(snapshot,url,tab).boot();
  assert.equal(h.commands.filter(x=>x[0]==='player').length,2);
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  assert.equal(h.state.run.status,'stopping');
});


for(const percent of [0,23]) test('stop invokes the native end control and verifies the returned platform record: '+percent,()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  parent.api.stop();worker.api.advance();
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);assert.equal(h.state.run.status,'stopping');
  returnWithFreshDocument(h,detail(percent),lesson.url,tab);
  assert.equal(h.state.run.status,'stopped');assert.equal(h.state.run.stopVerification.after.percent,percent);
  assert.equal(h.state.run.stopVerification.increased,percent>0);
  assert.match(h.state.run.message,percent>0?/平台记录已增加/:/平台记录未增加/);
  assert.equal(h.state.catalog[key].lessons[0].videoCompletion,'incomplete');
});


test('history-restored 22 percent is discarded before fresh 100 percent chooses the next unit',async()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(22),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,readyUnit());
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  await finishAttendance(worker);
  const opened=h.commands.filter(x=>x[0]==='unit').length;
  h.page(detail(22),lesson.url,tab).boot();
  assert.equal(h.commands.at(-1)[0],'reload');assert.equal(h.state.run.phase,'verify');
  assert.equal(h.commands.filter(x=>x[0]==='unit').length,opened);
  assert.equal(h.state.run.noProgress,0);
  const fresh={...detail(100),units:[...detail(100).units,{...detail(0).units[0],id:'102'}]};
  h.page(fresh,lesson.url,tab).boot();
  assert.equal(h.state.run.unitId,'102');assert.equal(h.state.run.repeats['101'],1);
  assert.equal(h.state.run.repeats['102'],1);
  assert.equal(Object.values(h.state.run.results)[0].status,'pending');
});

test('attendance fragment parser reads representative unit times',()=>{
  const html="<button class=\"online_contents_wrap\" onclick=\"learningGo('102')\"><div class=\"percent\">74%</div><div class=\"video_title\">Example</div><div class=\"online_contents_badge\">학습시간 22:56</div><div class=\"online_contents_badge\">출석인정 30:48</div></button>";
  const h=createHarness(),page=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  const unit=page.api.parseUnit(html,'102');
  assert.equal(unit.percent,74);
  assert.equal(unit.studiedSeconds,22*60+56);
  assert.equal(unit.requiredSeconds,30*60+48);
  assert.equal(page.api.parseUnit(html,'999'),null);
});

test('media end waits for attendance before saving and switching',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,waitUnit());
  const token=h.state.run.token;worker.api.media({type:'MEDIA_ENDED',token,unitId:'101'});
  assert.equal(h.state.run.phase,'attendance-wait');assert.equal(h.state.run.status,'running');
  await flush();
  assert.equal(h.commands.some(x=>x[0]==='save'),false);
  useAttendance(worker,readyUnit());
  await worker.api.poll();await worker.api.poll();
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  assert.equal(h.state.run.phase,'verify');
});

test('attendance can finish before media ends',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,readyUnit());
  await worker.api.poll();await worker.api.poll();
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  assert.equal(h.state.run.phase,'verify');
});

test('attendance wait budget expires into save-and-skip instead of killing the queue',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,waitUnit());
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  await flush();
  assert.equal(h.state.run.phase,'attendance-wait');
  assert.ok(h.state.run.attendanceWaitBudgetMs>=15*60*1000);
  h.state.run.attendanceWaitStartedAt=Date.now()-(h.state.run.attendanceWaitBudgetMs+1000);
  await worker.api.poll();
  assert.equal(h.state.run.status,'running');
  assert.equal(h.state.run.phase,'verify');
  assert.equal(h.state.run.unitGaveUp,true);
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  returnWithFreshDocument(h,detail(50),lesson.url,tab);
  assert.equal(h.state.run.phase,'confirm-lesson');
  assert.equal(Object.values(h.state.run.results)[0].status,'pending');
  assert.equal(h.state.run.repeats['101'],1);
});

test('attendance wait budget scales with the remaining required time',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,{id:'101',percent:10,studiedSeconds:60,requiredSeconds:1800});
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  await flush();
  assert.equal(h.state.run.phase,'attendance-wait');
  assert.ok(h.state.run.attendanceWaitBudgetMs>15*60*1000,h.state.run.attendanceWaitBudgetMs);
  assert.ok(h.state.run.attendanceWaitBudgetMs>=(1800-60+600)*1000);
});

test('attendance polling during playback never starts or enforces the wait timeout',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,waitUnit());
  assert.equal(h.state.run.phase,'playing');
  await worker.api.poll();
  assert.equal(h.state.run.phase,'playing');
  assert.equal(h.state.run.status,'running');
  assert.equal(h.state.run.attendanceWaitStartedAt,0);
  h.state.run.attendanceWaitStartedAt=Date.now()-99*60*1000;
  await worker.api.poll();
  assert.equal(h.state.run.status,'running');
  assert.equal(h.commands.some(x=>x[0]==='save'),false);
});

test('a media error before any playback keeps waiting because attendance accrues by presence',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,waitUnit());
  worker.api.media({type:'MEDIA_ERROR',token:h.state.run.token,unitId:'101',message:'load failed'});
  await flush();
  assert.equal(h.state.run.phase,'attendance-wait');
  assert.equal(h.state.run.unitGaveUp,true);
  assert.ok(h.state.run.attendanceWaitBudgetMs>=15*60*1000,h.state.run.attendanceWaitBudgetMs);
  assert.equal(h.commands.some(x=>x[0]==='save'),false);
  assert.ok(h.state.run.logs.some(l=>/保持页面打开/.test(l.text)),h.state.run.logs.map(l=>l.text).join(' | '));
});

test('leaving the player page without a script save switches to verification',()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab).boot();
  h.state.run.lastMediaTick=Date.now()-20000;
  const back=h.page(detail(50),lesson.url,tab);back.boot();
  assert.equal(h.state.run.phase,'verify');
  assert.match(h.state.run.message,/播放页面已离开/);
  back.api.advance();
  assert.equal(h.state.run.phase,'confirm-lesson');
  assert.equal(h.commands.filter(x=>x[0]==='unit').at(-1)[1],'101');
});

test('language switch translates panel labels and runtime messages',()=>{
  const h=createHarness();const p=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  assert.equal(p.api.lang.t('brand'),'学习队列');
  p.api.lang.set('en');
  assert.equal(p.api.lang.t('brand'),'Learning Queue');
  assert.equal(p.api.lang.loc('已有队列在运行，请先停止。'),'A queue is already running; stop it first.');
  assert.equal(p.api.lang.loc('点击课程入口后未跳转，已跳过本课程。'),'The course entry did not navigate; this course was skipped.');
  p.api.lang.set('ko');
  assert.equal(p.api.lang.t('action.start'),'대기열 시작');
  assert.match(p.api.lang.loc('准备课时：자료 구조（已过期，不保证补成）'),/만료됨/);
  h.values.set('kyungnam-queue-settings',{mode:'current',rate:1,lang:'en'});
  const q=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');q.boot();q.api.start();
  assert.match(h.state.run.message,/^Live mode/);
});

test('the help page exists in every interface language',()=>{
  const h=createHarness(),p=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  const tables=p.api.ui;
  const keys=Object.keys(tables.zh).filter(k=>k.startsWith('help.')||k==='nav.help');
  assert.ok(keys.length>=30,keys.length);
  for(const lang of ['zh','en','ko']){
    const guide=keys.map(k=>tables[lang][k]).join(' ');
    assert.ok(tables[lang]['help.choose'].includes(tables[lang]['scope.current']));
    assert.ok(tables[lang]['help.portal'].includes(tables[lang]['scope.global']));
    assert.doesNotMatch(guide,/Tampermonkey|安装油猴|install the script|설치/i);
    for(const action of ['scan','start','stop','reset'])assert.ok(guide.includes(tables[lang]['action.'+action]));
  }
  for(const lang of ['zh','en','ko'])for(const k of keys)assert.ok(tables[lang][k],lang+' '+k);
  assert.equal(p.api.lang.t('nav.help'),'使用说明');assert.equal(p.api.lang.t('action.reset'),'强制重置');p.api.lang.set('en');
  assert.equal(p.api.lang.t('help.title'),'How to use');assert.equal(p.api.lang.t('action.reset'),'Force reset');p.api.lang.set('ko');
  assert.equal(p.api.lang.t('help.title'),'사용 안내');
});

test('force reset abandons a stalled queue, closes the worker and allows a fresh start',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();
  h.state.run.status='stopping';
  parent.api.reset();
  assert.equal(h.state.run.status,'stopped');assert.equal(h.state.run.phase,'reset');
  assert.match(h.state.run.message,/强制重置/);
  assert.equal(h.opened[0].handle.closed,true);
  h.page(course(),h.opened[0].url,tab).api.advance();
  assert.equal(h.state.run.status,'stopped');
  parent.api.start();
  assert.equal(h.state.run.status,'running');
});

test('force reset from the worker closes it without attempting a save',()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  worker.api.reset();
  assert.equal(h.state.run.status,'stopped');assert.equal(h.state.run.phase,'reset');
  assert.equal(h.commands.some(x=>x[0]==='save'),false);
  assert.equal(h.closeCount,1);
});

test('a worker closes itself when the run was reset from another page',()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();
  h.state.run.status='stopped';
  h.page(course(),h.opened[0].url,tab).boot();
  assert.equal(h.closeCount,1);
});

test('autoplay denial is fatal and does not enter a fake attendance wait',()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  worker.api.media({type:'MEDIA_ERROR',token:h.state.run.token,unitId:'101',message:'浏览器阻止自动播放',fatal:true});
  assert.equal(h.state.run.status,'error');
  assert.match(h.state.run.message,/自动播放/);
  assert.equal(h.state.run.phase,'playing');
});

test('attendance fragment parser tolerates missing semicolons and quote styles',()=>{
  const h=createHarness(),page=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  const html='<button class="online_contents_wrap" onclick="learningGo(\'101\')"><div class="percent">5%</div><div class="video_title">v</div><div class="online_contents_badge">학습시간 01:00</div><div class="online_contents_badge">출석인정 02:00</div></button>';
  const unit=page.api.parseUnit(html,'101');
  assert.equal(unit.percent,5);
  assert.equal(unit.studiedSeconds,60);
  assert.equal(unit.requiredSeconds,120);
});

test('a save click that does not navigate is retried a bounded number of times',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,readyUnit());
  await worker.api.poll();await worker.api.poll();
  assert.equal(h.state.run.phase,'verify');
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
  h.state.run.exitClickAt=Date.now()-16000;
  worker.api.advance();
  assert.equal(h.commands.filter(x=>x[0]==='save').length,2);
  assert.equal(h.state.run.exitClickAttempts,1);
});

test('a save that returns to the course page is routed back to the original lesson',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  useAttendance(worker,readyUnit());
  await worker.api.poll();await worker.api.poll();
  assert.equal(h.state.run.phase,'verify');
  h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl',tab).boot();
  assert.equal(h.state.run.needsSaveRefresh,true);
  h.state.run.saveReturnErrorAt=Date.now()-9000;
  h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl',tab).boot();
  assert.equal(h.commands.at(-1)[0],'navigate');
  assert.match(h.commands.at(-1)[1],/activity_form\.acl\?m=lecture_weeks&n=9000001/);
});

test('daemon status alone cannot replace platform times',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  worker.window.__kyAttDaemon={data2:{his_no:'x'},check:()=> '0'};
  worker.context.__kyAttendanceReader=()=>{throw new Error('fragment down');};
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  await flush();await worker.api.poll();
  assert.equal(h.state.run.attendance.fallback,true);
  assert.equal(h.commands.filter(x=>x[0]==='save').length,0);
});

function playingFixture(){
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const snapshot={kind:'player',courseKey:key};
  const worker=h.page(snapshot,origin+'/ilos/cls/st/online/online_learning_form.acl',tab);
  worker.boot();
  return {h,parent,worker,snapshot,tab,saves:()=>h.commands.filter(x=>x[0]==='save').length};
}
test('stop refuses a changed course before using the exit button',()=>{
  const {h,parent,worker,snapshot,saves}=playingFixture();
  snapshot.courseKey='N0000B12345';parent.api.stop();worker.api.advance();
  assert.equal(saves(),0);assert.equal(h.state.run.status,'error');
});
test('stop retries are spaced and capped at three',()=>{
  const {h,parent,worker,saves}=playingFixture();
  parent.api.stop();worker.api.advance();worker.api.advance();assert.equal(saves(),1);
  for(let i=0;i<5;i++){h.state.run.exitClickAt=Date.now()-16000;worker.api.advance();}
  assert.equal(saves(),4);
});
test('stop does not double click a pending exit and rechecks scope before retry',()=>{
  const {h,parent,worker,snapshot,saves}=playingFixture();
  Object.assign(h.state.run,{phase:'verify',needsSaveRefresh:true,exitClickAt:Date.now()});
  parent.api.stop();worker.api.advance();assert.equal(saves(),0);
  h.state.run.exitClickAt-=16000;snapshot.courseKey='N0000B12345';worker.api.advance();
  assert.equal(saves(),0);assert.equal(h.state.run.status,'error');
});
test('unknown fallback values cannot trigger an exit',async()=>{
  const {h,worker,saves}=playingFixture();
  worker.window.__kyAttDaemon={data2:{his_no:'x'},check:()=> 'unknown'};
  worker.context.__kyAttendanceReader=()=>{throw new Error('offline');};
  await worker.api.poll();await worker.api.poll();
  assert.equal(saves(),0);assert.equal(h.state.run.attendanceReadyCount,0);
  assert.equal(h.state.run.attendanceErrors,2);
});
test('a new unit does not inherit media readings',()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();
  Object.assign(h.state.run,{mediaTime:120,mediaDuration:300,actualRate:2,lastMediaTick:123});
  h.page(detail(0),lesson.url,tab).boot();
  for(const field of ['mediaTime','mediaDuration','actualRate','lastMediaTick'])assert.equal(h.state.run[field],null);
});
test('all unfinished rows appear exactly once, including unavailable and expired',()=>{
  const {api}=createHarness().page(course(),origin);
  const groups=api.lessonGroups([lesson,{...lesson,id:'2',available:false},{...lesson,id:'3',available:false,expired:true},{...lesson,id:'4',videoCompletion:'complete'}]);
  assert.equal(groups.queue.length,1);assert.equal(groups.displayed.length,3);
  assert.equal(groups.expired.length,1);assert.equal(groups.unavailable.length,1);
});
test('language changes reach an already open tab',()=>{
  const p=createHarness().page(course(),origin);const listeners=new Map();
  p.context.GM_addValueChangeListener=(key,fn)=>listeners.set(key,fn);p.boot();
  listeners.get('kyungnam-queue-settings')('',{}, {lang:'en'},true);
  assert.equal(p.api.lang.t('brand'),'Learning Queue');
});

for(const stopping of [false,true])test('persistent post-save redirects stop across document restarts, stopping='+stopping,async()=>{
  const {h,parent,worker,tab}=playingFixture();
  if(stopping){parent.api.stop();worker.api.advance();}
  else{useAttendance(worker,readyUnit());await worker.api.poll();await worker.api.poll();}
  const start=h.commands.length;
  for(let i=0;i<3;i++){
    const wrong=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl',tab);
    wrong.boot();
    assert.equal(h.commands.length,start+i);
    h.state.run.saveReturnErrorAt=Date.now()-9000;
    wrong.api.advance();
  }
  assert.equal(h.commands.slice(start).filter(c=>c[0]==='navigate').length,2);
  assert.equal(h.state.run.status,stopping?'stopped':'error');
  assert.equal(h.state.run.needsSaveRefresh,false);
  assert.match(h.state.run.message,/保存结果未确认/);
  assert.ok(h.closeCount>0);
});

test('the last return attempt can still verify and clears the redirect count',async()=>{
  const {h,worker,tab}=playingFixture();
  useAttendance(worker,readyUnit());await worker.api.poll();await worker.api.poll();
  for(let i=0;i<2;i++){
    h.state.run.saveReturnErrorAt=Date.now()-9000;
    h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl',tab).boot();
  }
  assert.equal(h.state.run.saveReturnAttempts,2);
  returnWithFreshDocument(h,detail(100),lesson.url,tab);
  assert.equal(h.state.run.saveReturnAttempts,0);
  assert.equal(h.state.run.phase,'confirm-lesson');
  assert.equal(h.state.run.status,'running');
});

test('percentage cannot replace required time; sufficient time is enough on first reading',async()=>{
  const {worker,saves}=playingFixture();
  useAttendance(worker,{id:'101',percent:100,studiedSeconds:100,requiredSeconds:null});
  await worker.api.poll();await worker.api.poll();assert.equal(saves(),0);
  useAttendance(worker,{...readyUnit(),percent:41});await worker.api.poll();assert.equal(saves(),1);
});
for(const failed of [false,true])test('A checked once after B and before C even on failure '+failed,async()=>{
  const {h,worker,tab}=playingFixture();
  const snapshot=detail(20);
  for(const id of ['102','103'])snapshot.units.push({...snapshot.units[0],id});
  useAttendance(worker,readyUnit());await worker.api.poll();
  returnWithFreshDocument(h,snapshot,lesson.url,tab);
  assert.equal(h.state.run.unitId,'102');
  const b=h.page({kind:'player',courseKey:key},worker.location.href,tab);b.boot();
  useAttendance(b,readyUnit('102'));await b.api.poll();
  h.page(snapshot,lesson.url,tab).boot();
  const next=h.page(snapshot,lesson.url,tab);let calls=0;
  next.context.__kyAttendanceReader=r=>{calls++;assert.equal(r.unitId,'101');if(failed)throw Error();return waitUnit();};
  next.boot();await flush();
  assert.equal(calls,1);assert.equal(h.state.run.unitId,'103');
  assert.deepEqual(Object.values(h.state.run.results).map(x=>x.status),[failed?'unknown':'incomplete','pending']);
  assert.deepEqual(h.commands.filter(x=>x[0]==='unit').map(x=>x[1]),['101','102','103']);
});
test('ordinary dialog has scoped opt-in and manual dialogs leave no sensitive text',async()=>{
  const {h,worker}=playingFixture();useAttendance(worker,readyUnit());await worker.api.poll();
  let manual=0;worker.window.manual=()=>{assert.ok(h.state.run.waitingAt);manual++;return true;};
  const confirm=worker.window.confirm;
  confirm('End this video?');assert.equal(manual,1);
  h.values.set('kyungnam-round-confirm',h.state.run.token);
  confirm('End this video?');assert.equal(manual,1);
  confirm('video authentication PRIVATE');confirm('PRIVATE');assert.equal(manual,3);
  assert.ok(!JSON.stringify(h.state.run.logs).includes('PRIVATE'));
  h.values.set('kyungnam-round-confirm','');confirm('End this video?');assert.equal(manual,4);
});
test('translation deduplicates Korean names, leaves data intact and ignores late language results',async()=>{
  const h=createHarness(),p=h.page(course(),origin),c={key,title:'자료구조세미나'};
  h.values.set('kyungnam-queue-settings',{translate:true});
  let calls=0;
  p.context.Translator={create:async()=>({translate:async()=>{calls++;return '数据结构';}})};
  await p.api.translate([c,c],true);assert.equal(calls,1);assert.equal(p.api.title(c),'数据结构（자료구조세미나）');
  assert.equal(c.title,'자료구조세미나');p.api.lang.set('ko');assert.equal(p.api.title(c),c.title);
  p.api.lang.set('en');const job=p.api.translate([c],true);p.api.lang.set('zh');await job;
  assert.equal(p.api.title(c),'数据结构（자료구조세미나）');assert.equal(calls,1);
});

test('native exit still uses the platform button and known Korean confirm with opt-in off',async()=>{
  const {worker,h}=playingFixture();
  let clicks=0,prompts=0;
  worker.window.manual=()=>{prompts++;return false;};
  worker.context.document={querySelectorAll:()=>[{
    getAttribute:()=>'exitLearning()',getClientRects:()=>[{}],
    click(){clicks++;assert.equal(worker.window.confirm('학습시간이 출석인정시간보다 적습니다. 나가시겠습니까?'),true);}
  }]};
  worker.api.restoreExit();useAttendance(worker,readyUnit());await worker.api.poll();
  assert.equal(clicks,1);assert.equal(prompts,0);assert.equal(h.state.run.phase,'verify');
  assert.ok(h.state.run.logs.some(x=>x.text.includes('已自动确认')));
});
test('stuck player retains checkpoint without opening another video',async()=>{
  const {worker,h,saves}=playingFixture();
  useAttendance(worker,readyUnit());await worker.api.poll();
  for(let i=0;i<4;i++){h.state.run.exitClickAt-=16000;worker.api.advance();}
  assert.equal(saves(),4);assert.equal(h.state.run.status,'error');
  assert.equal(h.state.run.unitId,'101');assert.equal(h.commands.filter(x=>x[0]==='unit').length,1);
});
test('a mismatched deferred result cannot complete the video',async()=>{
  const {worker,h,tab}=playingFixture();
  useAttendance(worker,readyUnit());await worker.api.poll();
  returnWithFreshDocument(h,detail(50),lesson.url,tab);
  const last=h.page(course(true),origin+'/ilos/cls/st/submain/submain_form.acl',tab);
  useAttendance(last,readyUnit('202'));last.boot();await flush();
  assert.equal(h.state.run.status,'partial');assert.equal(Object.values(h.state.run.results)[0].status,'unknown');
});
test('unavailable translator keeps the original name and does not cache a failure',async()=>{
  const h=createHarness(),p=h.page(course(),origin),c={key,title:'자료구조세미나'};
  h.values.set('kyungnam-queue-settings',{translate:true});
  await p.api.translate([c],true);assert.equal(p.api.title(c),c.title);
  p.context.Translator={create:async()=>({translate:async()=>{throw Error();}})};
  await p.api.translate([c],true);assert.equal(p.api.title(c),c.title);
  assert.ok(!h.values.has('ky-title-v2:zh:'+c.title));
});

function translationFixture(){
  const h=createHarness(),p=h.page(course(),origin);
  h.values.set('kyungnam-queue-settings',{translate:true});
  return {...p,c:{key,title:'컴퓨터 네트워크세미나'}};
}
test('translation uses the page API when the sandbox API is missing',async()=>{
  const {api,window,c}=translationFixture();
  window.Translator={create:async()=>({translate:async()=> '计算机网络'})};
  await api.translate([c],true);
  assert.equal(api.title(c),'计算机网络（컴퓨터 네트워크세미나）');
  assert.match(api.diagnosis().detail,/globalThis.Translator=false · unsafeWindow.Translator=true/);
});
test('model creation fails independently of availability and keeps click activation',async()=>{
  const {api,context,c}=translationFixture();let called=false;
  context.Translator={availability:async()=> 'downloadable',create(){called=true;return Promise.reject({name:'NotSupportedError'});}};
  const job=api.translate([c],true);assert.equal(called,true);await job;await flush();
  assert.equal(api.diagnosis().status,'modelError');
  assert.match(api.diagnosis().detail,/downloadable · create\(\) · NotSupportedError/);
});
test('only error name appears on partial translation failure',async()=>{
  const {api,context,c}=translationFixture();
  context.Translator={create:async()=>({translate:async t=>{if(t===c.title)throw new TypeError(t);return '数据结构';}})};
  const second={title:'자료구조세미나'};
  await api.translate([c,second],true);
  assert.equal(api.diagnosis().status,'itemError');assert.match(api.diagnosis().detail,/translate\(\) · TypeError · 1\/2/);
  assert.ok(!api.diagnosis().detail.includes(c.title));assert.equal(api.title(second),'数据结构（자료구조세미나）');
});
test('unavailable language is distinguished from missing API',async()=>{
  const {api,context,c}=translationFixture();
  await api.translate([c],true);assert.equal(api.diagnosis().status,'missing');
  context.Translator={availability:async()=> 'unavailable',create:async()=>{throw {name:'NotSupportedError'};}};
  await api.translate([c],true);await flush();assert.equal(api.diagnosis().status,'pair');
});

test('glossary combines terms and preserves codes without a model or the old cache',async()=>{
  const h=createHarness(),p=h.page(course(),origin),c={key,title:'관광소비자행동론 ( 12345- 99)'};
  h.values.set('kyungnam-queue-settings',{translate:true});
  h.values.set('ky-title:zh:'+c.title,'bad');
  let calls=0;p.context.fetch=()=>{calls++};p.context.Translator={create:()=>{calls++}};
  await p.api.translate([c],true);
  assert.equal(p.api.title(c),'旅游消费者行为论 ( 12345- 99)（'+c.title+'）');
  assert.equal(p.api.diagnosis().status,'glossary');
  p.api.lang.set('en');await p.api.translate([c],true);
  assert.match(p.api.title(c),/^Tourism Consumer Behavior Theory/);
  assert.equal(calls,0);assert.doesNotMatch(bundle,/18769|kyOfflineTitles/);
});
test('glossary deduplicates semester labels without changing year or grade',async()=>{
  const {api}=translationFixture(),c={title:'2027년 1학기 [국제처] 2027학년도 1학기 한국어교육센터 학위과정 보강반 중급B'};
  await api.translate([c],true);
  assert.match(api.title(c),/^2027学年第1学期 \[国际处\] 韩语教育中心 学位课程补习班 中级B（/);
});
test('native translator cannot change the year; codes are excluded from translation',async()=>{
  const {api,context}=translationFixture(),c={title:'2028년 특수세미나 ( 123- 09)'};
  let seen;
  context.Translator={create:async()=>({translate:async text=>{seen=text;return '2031讲座';}})};
  await api.translate([c],true);assert.equal(seen,'2028년 특수세미나');assert.equal(api.title(c),c.title);
});

test('lesson glossary handles all six titles, including expired lessons, without a translator',async()=>{
  const {api,context}=translationFixture();
  const titles=['듣기/쓰기와 본문','총복습/어휘','문형1/문형2','읽기와 쓰기/듣기와 본문','총복습/종합연습','문형2/점프페이지'];
  const lessons=titles.map((title,i)=>({title,expired:i===5,videoCompletion:'incomplete'}));
  let calls=0;context.Translator={create:()=>{calls++;throw Error();}};
  await api.translate([{title:'한국어',lessons}],true);
  const zh=['听力／写作与课文','总复习／词汇','句型1／句型2','阅读与写作／听力与课文','总复习／综合练习','句型2／跳转页'];
  lessons.forEach((l,i)=>assert.equal(api.title(l),zh[i]+'（'+titles[i]+'）'));
  api.lang.set('en');assert.match(api.title(lessons[2]),/^Sentence Patterns 1 \/ Sentence Patterns 2/);
  api.lang.set('ko');assert.equal(api.title(lessons[5]),titles[5]);assert.equal(calls,0);
});
test('week and deadline use platform time, keeping duration and raw fields intact',()=>{
  const {api}=translationFixture(),l={position:'14 주 4차시',deadline:'12월 23일 (수) 오후 11:59',duration:'59:23'};
  assert.equal(api.meta(l).position,'第 14 周 · 第 4 节');
  assert.equal(api.meta(l).deadline,'12月23日（周三） 23:59');
  assert.equal(api.meta({deadline:'오전 12:00'}).deadline,'00:00');
  assert.equal(api.meta({deadline:'오후 12:05'}).deadline,'12:05');
  api.lang.set('en');assert.equal(api.meta(l).deadline,'Wed, Dec 23 11:59 PM');
  api.lang.set('ko');assert.equal(api.meta(l).deadline,l.deadline);
  assert.equal(l.duration,'59:23');assert.equal(l.position,'14 주 4차시');
});
test('unknown lesson titles reach the browser translator only when enabled',async()=>{
  const {api,context}=translationFixture(),l={title:'특별세미나',videoCompletion:'incomplete'};
  let seen;context.Translator={create:async()=>({translate:async text=>{seen=text;return '专题研讨会';}})};
  await api.translate([{title:'한국어',lessons:[l]}],true);
  assert.equal(seen,l.title);assert.equal(api.title(l),'专题研讨会（특별세미나）');
});

for(const outcome of ['still-low','late-check','expired','stop','recovered']){
  test('one final pass respects current platform state and stop: '+outcome,async()=>{
    const {h,worker,parent,tab,saves}=playingFixture();
    useAttendance(worker,readyUnit());await worker.api.poll();
    returnWithFreshDocument(h,detail(60),lesson.url,tab);
    const list=()=>h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl',tab);
    const first=useAttendance(list(),waitUnit());first.boot();await flush();
    assert.equal(h.state.run.secondPass,true);
    const current=course(outcome==='late-check');
    if(outcome==='expired')current.lessons[0].expired=true;
    if(outcome==='stop')parent.api.stop();
    h.page(current,first.location.href,tab).boot();
    const starts=()=>h.commands.filter(x=>x[0]==='unit').length;
    if(['late-check','expired','stop'].includes(outcome)){
      assert.equal(starts(),1);assert.equal(saves(),1);
      assert.equal(h.state.run.status,outcome==='stop'?'stopped':'partial');return;
    }
    h.page(detail(60),lesson.url,tab).boot();
    assert.equal(starts(),2);
    const retry=h.page({kind:'player',courseKey:key},worker.location.href,tab);retry.boot();
    useAttendance(retry,readyUnit());await retry.api.poll();assert.equal(saves(),2);
    const ok=outcome==='recovered';
    returnWithFreshDocument(h,detail(ok?100:65),lesson.url,tab);
    const last=h.page(course(ok),first.location.href,tab);
    useAttendance(last,ok?readyUnit():waitUnit());last.boot();await flush();
    assert.equal(starts(),2);assert.equal(h.state.run.status,ok?'complete':'partial');
    assert.equal(Object.values(h.state.run.results)[0].retried,true);
  });
}
test('read failures preserve playback and request a normal exit after it ends',async()=>{
  const {worker,h,saves}=playingFixture();
  worker.context.__kyAttendanceReader=()=>{throw Error('offline');};
  for(let i=0;i<6;i++)await worker.api.poll();
  assert.equal(h.state.run.phase,'playing');assert.equal(saves(),0);
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});await flush();
  assert.equal(saves(),1);assert.equal(h.state.run.phase,'verify');
});
test('stop after normal exit still verifies the returned document',async()=>{
  const {worker,h,parent,tab,saves}=playingFixture();
  useAttendance(worker,readyUnit());await worker.api.poll();parent.api.stop();
  returnWithFreshDocument(h,detail(100),lesson.url,tab);
  assert.equal(saves(),1);assert.equal(h.state.run.stopVerification.increased,true);
});
test('stop does not duplicate the platform restriction exit',()=>{
  const {worker,parent,snapshot,saves}=playingFixture();
  snapshot.blockedReason='restricted';worker.api.advance();parent.api.stop();worker.api.advance();
  assert.equal(saves(),1);
});
test('expired only is a skip, never a platform checkmark',()=>{
  const h=createHarness(),q=course();q.lessons[0].expired=true;
  h.page(q,origin).api.start();h.page(q,h.opened[0].url).boot();
  assert.equal(h.state.run.status,'complete');assert.match(h.state.run.message,/1 节过期/);
  assert.equal(h.state.catalog[key].lessons[0].videoCompletion,'incomplete');
});
test('unreadable lessons remain visible without joining playback',()=>{
  const g=createHarness().page(course(),origin).api.lessonGroups([{...lesson,videoCompletion:'unknown'}]);
  assert.equal(g.displayed.length,1);assert.equal(g.queue.length,0);
});
test('unrecognized destructive prompts remain manual even with consent',async()=>{
  const {worker,h}=playingFixture();useAttendance(worker,readyUnit());await worker.api.poll();
  h.values.set('kyungnam-round-confirm',h.state.run.token);
  let calls=0;worker.window.manual=()=>{calls++;return true;};
  for(const text of ['是否清空学习记录？','Remove this video from your course?','학습 기록을 지우시겠습니까?'])worker.window.confirm(text);
  assert.equal(calls,3);
});

test('theme follows the system by default and explicit choices override it',()=>{
  const {api}=createHarness().page(course(),origin);
  for(const dark of [true,false]){
    for(const choice of [undefined,'system','invalid'])assert.equal(api.theme(choice,dark),dark?'dark':'light');
    for(const choice of ['light','dark'])assert.equal(api.theme(choice,dark),choice);
  }
  for(const lang of ['zh','en','ko']){
    api.lang.set(lang);
    for(const key of ['label','system','dark','light'])assert.notEqual(api.lang.t('theme.'+key),'theme.'+key);
  }
});

for(const [visibility,elapsed,threshold] of [['visible',60,45],['hidden',100,90]]){
  test('pause survives '+elapsed+' seconds and even a late ready response, '+visibility,async()=>{
    const {h,worker,saves}=playingFixture();
    const {token,unitId}=h.state.run;
    const m={type:'MEDIA_TICK',token,unitId,paused:true,mediaState:'paused',mediaTime:19,duration:90,
      ended:false,readyState:4,errorCode:null,lastEvent:'pause',visibility,stalledSeconds:0,thresholdSeconds:threshold};
    let resolve;
    worker.context.__kyAttendanceReader=()=>new Promise(res=>{resolve=res;});
    const reading=worker.api.poll();
    worker.api.media(m);resolve(readyUnit());await reading;
    let now=Date.now()+elapsed*1000;worker.context.Date=class extends Date{static now(){return now;}};
    worker.api.media(m);worker.api.advance();assert.equal(saves(),0);
    assert.equal(h.state.run.phase,'playing');assert.equal(h.state.run.mediaTime,19);
    assert.equal(h.state.run.lastAlive,now);assert.equal(h.state.run.paused,true);
    const trace=h.values.get('kyungnam-queue-diagnostics');
    const paused=trace.rows.find(x=>x.media?.lastEvent==='pause');
    assert.equal(paused.media.thresholdSeconds,threshold);assert.equal(paused.media.visibility,visibility);
    assert.ok(!JSON.stringify(trace).includes(token));assert.ok(!JSON.stringify(trace).includes(h.state.run.ownerId));
    useAttendance(worker,readyUnit());worker.api.media({...m,paused:false,mediaState:'playing',lastEvent:'playing',mediaTime:20});
    await worker.api.poll();assert.equal(h.state.run.paused,false);assert.equal(saves(),1);
  });
}
test('paused worker keeps monitoring without entering attendance wait and honors an explicit stop',()=>{
  const {h,worker,parent,saves}=playingFixture();
  worker.api.media({type:'MEDIA_TICK',token:h.state.run.token,unitId:'101',paused:true,mediaState:'paused',mediaTime:23});
  h.state.run.lastMediaTick-=360000;worker.api.advance();assert.equal(h.state.run.phase,'playing');
  parent.api.stop();worker.api.advance();assert.equal(saves(),1);assert.equal(h.state.run.phase,'stopping-save');
});
test('a diagnostic error never blocks saving or writes a simulated secret into diagnostics',async()=>{
  const {h,worker,saves}=playingFixture(),set=worker.context.GM_setValue;
  worker.context.GM_setValue=(k,v)=>{if(k==='kyungnam-queue-diagnostics')throw Error('secret');set(k,v);};
  worker.api.media({type:'MEDIA_TICK',token:h.state.run.token,unitId:'101',mediaState:'playing',paused:false});
  useAttendance(worker,readyUnit());await worker.api.poll();assert.equal(saves(),1);
  assert.ok(!JSON.stringify(h.state.run.logs).includes('secret'));
});
test('save handoff diagnostics are ordered, bounded and exclude account and run identifiers',async()=>{
  const {h,worker,tab}=playingFixture();useAttendance(worker,readyUnit());await worker.api.poll();
  returnWithFreshDocument(h,detail(100),lesson.url,tab);
  const traces=()=>h.values.get('kyungnam-queue-diagnostics').rows;
  assert.deepEqual(traces().map(x=>x.event).filter(x=>['return-before-refresh','return-after-refresh','pending'].includes(x)),
    ['return-before-refresh','return-after-refresh','pending']);
  for(const row of traces()){
    assert.equal(typeof row.own,'boolean');assert.ok(row.at&&row.page&&row.phase&&row.ageMs>=0);
    assert.equal(typeof row.refresh,'boolean');
  }
  for(let i=0;i<21;i++)h.page(course(),origin).boot();
  assert.equal(traces().length,50);
  for(const text of [h.state.run.token,h.state.run.ownerId,key,lesson.id,origin])assert.ok(!JSON.stringify(traces()).includes(text));
});
test('an open exception rolls back the running flag',()=>{
  const h=createHarness(),p=h.page(course(),origin);p.context.GM_openInTab=()=>{throw Error('blocked')};p.api.start();
  assert.equal(h.state.run.status,'error');assert.equal(h.opened.length,0);
});
test('a pending pause beats the long media timeout and a late poll after sleep',async()=>{
  const {h,worker,saves}=playingFixture();
  const controller=worker.context.__kyQueueController;
  const pending=()=>worker.api.media({type:'MEDIA_TICK',token:h.state.run.token,unitId:'101',paused:true,mediaState:'paused',mediaTime:31});
  controller.syncPaused=()=>{pending();return true;};
  h.state.run.lastMediaTick=Date.now()-351000;
  worker.api.advance();assert.equal(h.state.run.phase,'playing');assert.equal(h.state.run.paused,true);
  worker.api.media({type:'MEDIA_TICK',token:h.state.run.token,unitId:'101',mediaState:'playing',paused:false});
  useAttendance(worker,readyUnit());await worker.api.poll();
  assert.equal(saves(),0);assert.equal(h.state.run.paused,true);assert.equal(h.state.run.mediaTime,31);
});

// Exercise the native confirmation guard at the point where the platform may
// ask about another device, before the player has opened.
const openMessages={
  device:'다른 기기나 브라우저에서 강의를 시청 중입니다.\n연결을 해제하고 시청 하시겠습니까?',
  expired:'출석인정기간이 지나 출석시간으로 인정되지 않습니다.\n그래도 학습 하겠습니까?',
  routine:'학습을 시작하시겠습니까?',
  sensitive:'인증이 필요합니다. PRIVATE_AUTH',
  unknown:'Continue with PRIVATE_CUSTOM?'
};
function openingFixture({hidden=false,focused=true,consent=true,unattended=false}={}){
  const h=createHarness(),tab={},snapshot=detail(0);
  const prefs={mode:'current',rate:1};
  if(unattended!==null)prefs.unattended=unattended;
  h.values.set('kyungnam-queue-settings',prefs);
  const parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  parent.boot();parent.api.start();
  h.page(course(),h.opened[0].url,tab).boot();
  const worker=h.page(snapshot,lesson.url,tab);
  const visibility=(hidden,focused)=>{
    worker.context.document={visibilityState:hidden?'hidden':'visible',hidden,hasFocus:()=>focused};
    worker.window.document=worker.context.document;
  };
  visibility(hidden,focused);
  worker.boot();
  if(consent)h.values.set('kyungnam-round-confirm',h.state.run.token);
  const clicks=()=>h.commands.filter(c=>c[0]==='unit').map(c=>c[1]);
  assert.equal(h.state.run.phase,'opening');assert.deepEqual(clicks(),['101']);
  let prompts=0;
  const ask=(kind,answer)=>{
    worker.window.manual=()=>{prompts++;return answer;};
    return worker.window.confirm(openMessages[kind]);
  };
  return {h,worker,parent,snapshot,tab,ask,visibility,clicks,prompts:()=>prompts};
}

for(const answer of [true,false]){
  test('a foreground device prompt respects the actual manual answer '+answer,()=>{
    const {h,ask,prompts,clicks}=openingFixture();
    assert.equal(ask('device',answer),answer);assert.equal(prompts(),1);
    assert.equal(h.state.run.status,answer?'running':'stopped');
    assert.equal(h.state.run.waitingAt,0);assert.ok(!h.state.run.openPrompt);
    if(answer)assert.doesNotMatch(h.state.run.message,/已取消/);
    assert.deepEqual(clicks(),['101']);
  });
}

test('an explicit foreground cancellation of an unknown prompt stops without retry',()=>{
  const {h,worker,ask,prompts,clicks}=openingFixture();
  assert.equal(ask('unknown',false),false);assert.equal(prompts(),1);
  assert.equal(h.state.run.status,'stopped');assert.ok(!h.state.run.openPrompt);
  assert.equal(worker.api.retryOpen(),false);assert.deepEqual(clicks(),['101']);
});

for(const kind of ['device','sensitive','unknown','routine']){
  test('a background '+kind+' prompt waits without replaying or leaking its text',()=>{
    const {h,worker,parent,ask,visibility,clicks}=openingFixture({hidden:true,focused:false,consent:kind!=='routine'});
    assert.equal(ask(kind,false),false);
    assert.equal(h.state.run.status,'running');assert.equal(h.state.run.phase,'opening');
    assert.equal(h.state.run.openPrompt?.kind,kind);assert.equal(h.state.run.waitingAt,0);
    assert.equal(worker.api.retryOpen(),false);assert.equal(parent.api.retryOpen(),false);
    const log=JSON.stringify([h.state.run.logs,h.state.run.openPrompt,h.values.get('kyungnam-queue-diagnostics')]);
    assert.ok(!log.includes('PRIVATE_'));assert.ok(!log.includes(openMessages[kind].split('\n')[0]));
    let now=Date.now()+351000;
    for(const page of [worker,parent])page.context.Date=class extends Date{static now(){return now;}};
    parent.api.watchdog();worker.api.advance();now+=16000;parent.api.watchdog();worker.api.advance();
    assert.equal(h.state.run.status,'running');assert.equal(h.state.run.openPrompt?.kind,kind);
    visibility(false,true);worker.api.advance();
    assert.deepEqual(clicks(),['101']);assert.equal(h.opened[0].handle.closed,false);
    worker.api.retryOpen();
    assert.deepEqual(clicks(),['101','101']);assert.ok(!h.state.run.openPrompt);
    assert.equal(worker.api.retryOpen(),false);assert.deepEqual(clicks(),['101','101']);
  });
}

test('a visible but unfocused worker cannot infer cancellation or retry by itself',()=>{
  const {h,worker,ask,visibility,clicks}=openingFixture({focused:false});
  assert.equal(ask('device',false),false);assert.equal(h.state.run.openPrompt?.kind,'device');
  assert.equal(worker.api.retryOpen(),false);assert.deepEqual(clicks(),['101']);
  visibility(false,true);worker.api.retryOpen();assert.deepEqual(clicks(),['101','101']);
});

test('only the consenting run may auto-confirm a routine opening prompt',()=>{
  for(const ownConsent of [true,false]){
    const {h,ask,prompts}=openingFixture();
    if(!ownConsent)h.values.set('kyungnam-round-confirm',randomUUID());
    assert.equal(ask('routine',true),true);assert.equal(prompts(),ownConsent?0:1);
    assert.equal(h.state.run.status,'running');assert.ok(!h.state.run.openPrompt);
  }
});

test('an expired attendance period first reported on opening is skipped without playing',()=>{
  const {h,worker,ask,prompts,clicks}=openingFixture();
  assert.equal(ask('expired',true),false);assert.equal(prompts(),0);
  worker.api.advance();
  assert.equal(h.state.run.status,'running');assert.ok(!h.state.run.openPrompt);
  assert.ok(h.state.run.ignored.includes(lesson.id)||h.state.run.issues.some(x=>x.lessonId===lesson.id));
  assert.deepEqual(clicks(),['101']);
});

test('retry checks ownership, the current detail and the target unit again',()=>{
  for(const [name,change] of Object.entries({
    token:({h})=>{h.state.run.token=randomUUID();},
    owner:({h})=>{h.state.run.ownerId=randomUUID();},
    page:({snapshot})=>{snapshot.kind='course-list';},
    course:({snapshot})=>{snapshot.courseKey='OTHER';},
    lesson:({snapshot})=>{snapshot.lessonId='9000019';},
    unit:({snapshot})=>{snapshot.units[0].id='999';},
    complete:({snapshot})=>{snapshot.units[0].percent=100;},
    phase:({h})=>{h.state.run.phase='verify';},
    status:({h})=>{h.state.run.status='stopped';},
    stop:({h})=>h.values.set('kyungnam-queue-stop-request',{token:h.state.run.token,at:Date.now()})
  })){
    const f=openingFixture({hidden:true,focused:false});
    f.ask('device',false);assert.equal(f.h.state.run.openPrompt?.kind,'device');
    f.visibility(false,true);change(f);
    assert.equal(f.worker.api.retryOpen(),false,name);assert.deepEqual(f.clicks(),['101'],name);
  }
});

for(const operation of ['stop','reset']){
  test(operation+' can clear an unresolved opening prompt without opening the video',()=>{
    const {h,worker,parent,ask,visibility,clicks}=openingFixture({hidden:true,focused:false});
    ask('unknown',false);assert.equal(h.state.run.openPrompt?.kind,'unknown');
    parent.api[operation]();worker.api.advance();visibility(false,true);
    assert.equal(h.state.run.status,'stopped');assert.ok(!h.state.run.openPrompt);
    assert.equal(worker.api.retryOpen(),false);assert.deepEqual(clicks(),['101']);
    assert.equal(h.commands.some(c=>c[0]==='save'),false);
  });
}

test('the answer to an old dialog cannot overwrite a newer run',()=>{
  const {h,worker,parent}=openingFixture();
  const previous=h.state.run.token;
  worker.window.manual=()=>{parent.api.reset();parent.api.start();return false;};
  assert.equal(worker.window.confirm(openMessages.device),false);
  assert.notEqual(h.state.run.token,previous);assert.equal(h.state.run.status,'running');
  assert.ok(!h.state.run.openPrompt);assert.equal(worker.api.retryOpen(),false);
});

test('a refreshed detail needs a fresh user click to retry a previously hidden prompt',()=>{
  const {h,ask,tab,snapshot,clicks}=openingFixture({hidden:true,focused:false});
  ask('device',false);
  const fresh=h.page(snapshot,lesson.url,tab);
  fresh.window.document=fresh.context.document={visibilityState:'visible',hidden:false,hasFocus:()=>true};
  fresh.boot();fresh.api.advance();
  assert.deepEqual(clicks(),['101']);assert.equal(h.state.run.openPrompt?.kind,'device');
  fresh.api.retryOpen();assert.deepEqual(clicks(),['101','101']);
});

test('a combined expiry and authentication message is never silently discarded',()=>{
  const {h,worker,clicks}=openingFixture();
  let manual=0;worker.window.manual=()=>{manual++;return true;};
  assert.equal(worker.window.confirm(openMessages.expired+'\n인증이 필요합니다.'),true);
  assert.equal(manual,1);assert.equal(h.state.run.status,'running');
  assert.ok(!h.state.run.ignored.includes(lesson.id));assert.deepEqual(clicks(),['101']);
});

test('a prompt unrelated to a held unit cannot clear its pending decision',()=>{
  const {h,ask,visibility,clicks}=openingFixture({hidden:true,focused:false});
  ask('device',false);visibility(false,true);
  assert.equal(ask('unknown',true),true);
  assert.equal(h.state.run.openPrompt.kind,'device');
  assert.deepEqual(clicks(),['101']);
});

test('stopping during a manual opening prompt rejects the late affirmative answer',()=>{
  const {h,parent,worker,clicks}=openingFixture();
  worker.window.manual=()=>{parent.api.stop();return true;};
  assert.equal(worker.window.confirm(openMessages.device),false);
  worker.api.advance();
  assert.equal(h.state.run.status,'stopped');assert.equal(h.state.run.waitingAt,0);
  assert.equal(worker.api.retryOpen(),false);assert.deepEqual(clicks(),['101']);
});

test('a browser dialog failure keeps the unit available for a manual retry',()=>{
  const {h,worker,clicks}=openingFixture();
  worker.window.manual=()=>{throw Error('PRIVATE_FAILURE');};
  assert.equal(worker.window.confirm(openMessages.unknown),false);
  assert.equal(h.state.run.openPrompt.kind,'unknown');assert.equal(h.state.run.waitingAt,0);
  assert.ok(!JSON.stringify([...h.values]).includes('PRIVATE_'));
  assert.equal(worker.api.retryOpen(),true);assert.deepEqual(clicks(),['101','101']);
});

// A delayed device check retries the original lesson button, never the
// platform confirmation. No timer here contacts the actual LMS.
function unattendedOpening(options={}){
  const f=openingFixture({hidden:true,focused:false,unattended:true,...options});
  let now=Date.now();
  for(const page of [f.parent,f.worker])page.context.Date=class extends Date{static now(){return now;}};
  return {...f,now:()=>now,elapse(ms){now+=ms;},tick(ms=0){now+=ms;f.worker.api.advance();}};
}

test('new playback queues default to unattended device handling when no preference exists',()=>{
  const f=unattendedOpening({unattended:null,hidden:false,focused:true});
  assert.equal(f.ask('device',true),false);assert.equal(f.prompts(),0);
  assert.equal(f.h.state.run.openPrompt?.retryAt,f.now()+60000);
});

for(const hidden of [true,false]){
  for(const consent of [true,false]){
    test('device conflicts never receive consent from unattended mode, hidden='+hidden+' consent='+consent,()=>{
      const f=unattendedOpening({hidden,focused:!hidden,consent});
      assert.equal(f.ask('device',true),false);
      const r=f.h.state.run;
      assert.equal(f.prompts(),0);assert.equal(r.status,'running');assert.equal(r.phase,'opening');
      assert.equal(r.openPrompt?.kind,'device');assert.equal(r.openPrompt.retryAt,f.now()+60000);
      assert.ok(!r.waitingAt);assert.deepEqual(f.clicks(),['101']);
      assert.ok(!JSON.stringify([...f.h.values]).includes(openMessages.device.split('\n')[0]));
    });
  }
}

test('device retries use 60, 180 and 300 second delays and then require a manual decision',()=>{
  const f=unattendedOpening();
  let attempts=1;
  for(const seconds of [60,180,300]){
    assert.equal(f.ask('device',true),false);
    const r=f.h.state.run;
    assert.equal(r.openPrompt?.kind,'device');
    assert.equal(r.openPrompt.retryAt,f.now()+seconds*1000);
    f.tick(seconds*1000-1);
    assert.equal(f.clicks().length,attempts);
    f.parent.api.advance();f.parent.api.watchdog();f.tick(1);f.tick();
    attempts++;
    assert.deepEqual(f.clicks(),Array(attempts).fill('101'));
    assert.ok(!f.h.state.run.openPrompt);
    assert.equal(f.h.state.run.status,'running');
  }
  assert.equal(f.ask('device',true),false);
  const final=f.h.state.run.openPrompt;
  assert.equal(final?.kind,'device');assert.ok(!final.retryAt);assert.ok(!final.deferAt);
  for(const delay of [351000,3600000,3600000]){f.tick(delay);f.parent.api.watchdog();}
  assert.equal(f.h.state.run.status,'running');assert.equal(f.h.state.run.openPrompt?.kind,'device');
  assert.equal(f.prompts(),0);assert.equal(f.clicks().length,4);
  f.visibility(false,true);assert.equal(f.worker.api.retryOpen(),true);
  assert.equal(f.ask('device',true),true);assert.equal(f.prompts(),1);
  assert.equal(f.clicks().length,5);assert.ok(!f.h.state.run.openPrompt);
});

test('the first wake after a long sleep performs at most one due retry and schedules from the new conflict',()=>{
  const f=unattendedOpening();
  f.ask('device',true);f.elapse(900000);
  f.parent.api.watchdog();f.parent.api.advance();
  assert.deepEqual(f.clicks(),['101']);
  f.tick();f.tick();f.tick();assert.deepEqual(f.clicks(),['101','101']);
  f.elapse(1800);assert.equal(f.ask('device',true),false);
  assert.equal(f.h.state.run.openPrompt?.retryAt,f.now()+180000);
  f.tick(179999);assert.equal(f.clicks().length,2);
  f.tick(1);assert.deepEqual(f.clicks(),['101','101','101']);assert.equal(f.prompts(),0);
});

for(const answer of [false,true]){
  test('an explicit foreground retry yields the next device prompt to the user, answer='+answer,()=>{
    const f=unattendedOpening();
    f.ask('device',true);f.tick(5000);
    assert.equal(f.worker.api.retryOpen(),false);assert.equal(f.parent.api.retryOpen(),false);
    f.visibility(false,true);
    assert.equal(f.worker.api.retryOpen(),true);assert.equal(f.worker.api.retryOpen(),false);
    assert.deepEqual(f.clicks(),['101','101']);
    f.elapse(750);assert.equal(f.ask('device',answer),answer);
    assert.equal(f.prompts(),1);assert.ok(!f.h.state.run.openPrompt);
    assert.equal(f.h.state.run.status,answer?'running':'stopped');
    f.tick(60000);assert.equal(f.clicks().length,2);
  });
}

test('a due device retry does not click if ownership, target, progress or stop intent changed',()=>{
  for(const [name,change] of Object.entries({
    stop:f=>f.parent.api.stop(),
    reset:f=>f.parent.api.reset(),
    stopRequest:f=>f.h.values.set('kyungnam-queue-stop-request',{token:f.h.state.run.token,at:f.now()}),
    run:f=>{f.h.state.run.token=randomUUID();},
    owner:f=>{f.h.state.run.ownerId=randomUUID();},
    url:f=>{f.worker.location.href=origin+'/ilos/main/main_form.acl';},
    course:f=>{f.snapshot.courseKey='ANOTHER';},
    detail:f=>{f.snapshot.kind='course-list';},
    lesson:f=>{f.snapshot.lessonId='9000002';},
    missing:f=>{f.snapshot.units=[];},
    unit:f=>{f.snapshot.units[0].id='102';},
    unreadable:f=>{f.snapshot.units[0].percent=null;},
    complete:f=>{f.snapshot.units[0].percent=100;},
    expired:f=>{f.h.state.run.lessonExpired=true;}
  })){
    const f=unattendedOpening();
    f.ask('device',true);f.elapse(59999);change(f);f.tick(1);f.tick(180000);
    assert.deepEqual(f.clicks(),['101'],name);assert.equal(f.prompts(),0,name);
    assert.equal(f.h.commands.some(c=>c[0]==='save'),false,name);
  }
});

test('only the matching round can auto-confirm an unattended routine opening',()=>{
  for(const consent of ['current','missing','stale']){
    const f=unattendedOpening({consent:consent==='current'});
    if(consent==='stale')f.h.values.set('kyungnam-round-confirm',randomUUID());
    assert.equal(f.ask('routine',true),consent==='current');
    assert.equal(f.prompts(),0);
    const r=f.h.state.run;
    if(consent==='current')assert.ok(!r.openPrompt);
    else{
      assert.equal(r.openPrompt?.kind,'routine');
      assert.equal(r.openPrompt.deferAt,f.now()+30000);assert.ok(!r.openPrompt.retryAt);
      f.tick(29999);assert.deepEqual(f.clicks(),['101']);
      assert.equal(f.h.state.run.openPrompt?.kind,'routine');
    }
  }
});

test('an unrecognized or sensitive prompt never schedules automatic clicks or deferral',()=>{
  for(const text of [openMessages.unknown,openMessages.sensitive,
    openMessages.device+'\n'+openMessages.sensitive,
    openMessages.routine+'\n로그인 후 다시 시도해주세요.',
    'Sign in to continue on another device. PRIVATE_LOGIN']){
    const f=unattendedOpening();
    let manual=0;
    f.worker.window.manual=()=>{manual++;return false;};
    assert.equal(f.worker.window.confirm(text),false);assert.equal(manual,1);
    const prompt=f.h.state.run.openPrompt;
    assert.ok(prompt);assert.ok(!prompt.retryAt);assert.ok(!prompt.deferAt);
    f.tick(60000);f.tick(351000);f.tick(3600000);
    assert.deepEqual(f.clicks(),['101']);assert.equal(f.h.state.run.status,'running');
    assert.ok(!JSON.stringify([...f.h.values]).includes('PRIVATE_'));
  }
});

test('a different unit or lesson in the same course never starts the controller',()=>{
  for(const extra of [{unitId:'102'},{lessonId:'9000002'},{identityConflict:true}]){
    const {h,tab,parent}=unattendedOpening();
    const player=h.page({kind:'player',courseKey:key,...extra},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);
    player.boot();player.api.advance();parent.api.watchdog();
    assert.equal(h.state.run.status,'error');assert.equal(h.state.run.interrupted,true);
    assert.match(h.state.run.message,/编号/);assert.equal(h.closeCount,0);
    assert.equal(h.opened[0].handle.closed,false);
    assert.ok(!h.commands.some(c=>c[0]==='player'||c[0]==='save'));
  }
});

test('a player changing its unit after load cannot trigger normal or stop-and-save exits',async()=>{
  for(const stop of [false,true]){
    const {h,parent,worker,snapshot,saves}=playingFixture();
    snapshot.unitId='102';
    if(stop){parent.api.stop();worker.api.advance();}
    else{useAttendance(worker,readyUnit());await worker.api.poll();}
    assert.equal(saves(),0);assert.equal(h.state.run.interrupted,true);
    assert.equal(h.closeCount,0);
  }
});

test('a slow matching player that has already opened after sleep is not discarded',()=>{
  const {h,tab}=unattendedOpening();h.state.run.changedAt-=351000;
  const player=h.page({kind:'player',courseKey:key,unitId:'101',lessonId:lesson.id},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);
  player.boot();
  assert.equal(h.state.run.phase,'playing');assert.equal(h.state.run.status,'running');
  assert.equal(h.commands.filter(c=>c[0]==='player').length,1);
});

test('enabling routine confirmation while waiting retries the original unit once',()=>{
  const f=unattendedOpening({consent:false});
  f.ask('routine',true);f.tick(1000);
  f.h.values.set('kyungnam-round-confirm',f.h.state.run.token);
  f.tick(2000);f.tick(2000);
  assert.deepEqual(f.clicks(),['101','101']);assert.equal(f.ask('routine',false),true);
  assert.equal(f.prompts(),0);assert.equal(f.h.state.run.openPrompt,undefined);
});

test('a device retry resumes normally if the previous viewing session has ended',()=>{
  const f=unattendedOpening();
  f.ask('device',false);f.tick(60000);
  const player=f.h.page({kind:'player',courseKey:key,unitId:'101',lessonId:lesson.id},origin+'/ilos/cls/st/online/online_learning_form.acl',f.tab);
  player.boot();
  assert.equal(f.h.state.run.phase,'playing');assert.equal(f.h.state.run.openPrompt,undefined);
  assert.equal(f.prompts(),0);assert.deepEqual(f.clicks(),['101','101']);
});

// A hidden detail page retried twice after the device was released. The new
// player was already rendering, but had no #kyq-worker fragment and its first
// tab callback did not identify an owner. Keep the run and tab stores separate.
function retryPlayer(){
  const f=unattendedOpening({consent:false});
  for(const ms of [66000,239000]){
    assert.equal(f.ask('device',false),false);
    f.tick(ms);
  }
  assert.deepEqual(f.clicks(),['101','101','101']);
  assert.equal(f.h.state.run.openPrompt,undefined);
  f.elapse(2042);
  const url=origin+'/ilos/cls/st/online/online_learning_form.acl';
  const snapshot={kind:'player',courseKey:key,lessonId:lesson.id,unitId:'101'};
  const player=f.h.page(snapshot,url,{}),timers=new Map(),listeners=new Map();
  const ctx=player.context;
  ctx.Date=f.worker.context.Date;
  ctx.document={visibilityState:'hidden',hidden:true,hasFocus:()=>false};
  player.window.document=ctx.document;
  player.window.addEventListener=(type,fn)=>{
    if(!listeners.has(type))listeners.set(type,[]);
    listeners.get(type).push(fn);
  };
  let id=0;
  ctx.setTimeout=(fn,delay)=>{timers.set(++id,{fn,at:f.now()+delay});return id;};
  ctx.clearTimeout=id=>timers.delete(id);
  function wake(ms=0){
    f.elapse(ms);
    for(const [id,t] of [...timers]){
      if(t.at>f.now()||!timers.delete(id))continue;
      t.fn();
    }
    player.api.advance();
  }
  return {...f,player,wake,run:()=>f.h.state.run,
    hide(){for(const fn of listeners.get('pagehide')||[])fn({type:'pagehide',persisted:false});},
    actions:()=>f.h.commands.filter(([name])=>name==='player'||name==='save'),
    trace:()=>f.h.values.get('kyungnam-queue-diagnostics').rows};
}

for(const asleep of [false,true]){
  test('player identity after device retries recovers on a matching tab read, suspended='+asleep,()=>{
    const f=retryPlayer(),owner=f.run().ownerId;
    f.player.boot();
    assert.equal(f.run().phase,'opening');assert.deepEqual(f.actions(),[]);
    assert.ok(f.trace().some(x=>x.event==='tab-callback'&&x.page==='player'&&x.phase==='opening'&&!x.own));
    if(asleep){
      f.elapse(351000);f.parent.api.watchdog();
      assert.equal(f.run().status,'running');
    }
    Object.assign(f.player.tab,f.tab);
    f.wake(2000);
    assert.equal(f.run().phase,'playing');assert.equal(f.run().ownerId,owner);
    f.player.api.media({type:'MEDIA_TICK',token:f.run().token,unitId:'101',mediaState:'playing',actualRate:1,mediaTime:76});
    assert.equal(f.run().mediaTime,76);assert.equal(f.run().lastAlive,f.now());
    f.wake(16000);f.parent.api.watchdog();
    assert.equal(f.run().status,'running');assert.equal(f.h.opened[0].handle.closed,false);
    assert.deepEqual(f.actions().map(([name])=>name),['player']);
  });
}

for(const kind of ['missing','manager','other owner','other run']){
  test('player identity after device retries cannot be inferred from matching video alone, '+kind,()=>{
    const f=retryPlayer(),{ownerId,lastAlive}=f.run();
    if(kind==='manager')Object.assign(f.player.tab,f.parent.tab);
    if(kind==='other owner')Object.assign(f.player.tab,f.tab,{kyQueueId:randomUUID()});
    if(kind==='other run')Object.assign(f.player.tab,f.tab,{kyQueueToken:randomUUID()});
    const before=structuredClone(f.player.tab);
    f.player.boot();
    for(let i=0;i<5;i++)f.wake(2000);
    assert.deepEqual(f.player.tab,before);assert.equal(f.run().ownerId,ownerId);
    assert.equal(f.run().lastAlive,lastAlive);assert.equal(f.run().phase,'opening');
    f.elapse(351000);f.parent.api.watchdog();
    f.elapse(16000);f.parent.api.watchdog();
    assert.equal(f.run().interrupted,true);assert.equal(f.h.opened[0].handle.closed,false);
    assert.deepEqual(f.actions(),[]);assert.equal(f.h.closeCount,0);
  });
}

for(const change of ['new run','departed document']){
  test('player identity after device retries ignores a delayed callback for a '+change,()=>{
    const f=retryPlayer();
    let deliver;
    f.player.context.GM_getTab=fn=>{deliver=fn;};
    f.player.boot();
    if(change==='new run')Object.assign(f.run(),{token:randomUUID(),ownerId:randomUUID(),startedAt:f.now()});
    else f.hide();
    const before=structuredClone(f.run());
    deliver(structuredClone(f.tab));f.wake(2000);
    assert.deepEqual(f.actions(),[]);assert.deepEqual(f.run(),before);
    assert.equal(f.h.closeCount,0);assert.equal(f.h.opened[0].handle.closed,false);
  });
}

for(const [change,replace] of Object.entries({
  'new run':()=>({token:randomUUID(),ownerId:randomUUID()}),
  'reassigned worker':()=>({ownerId:randomUUID()}),
  'different lesson':()=>({lessonId:'9000002'}),
  'different video':()=>({unitId:'102'})
})){
  test('player identity after device retries cannot bind an old document to a '+change,()=>{
    const f=retryPlayer();
    f.player.boot();
    const r=Object.assign(f.run(),replace());
    // Even legitimate metadata for the new target cannot authorize this page.
    Object.assign(f.player.tab,{kyQueueToken:r.token,kyQueueId:r.ownerId});
    const before=structuredClone(r);
    f.wake(2000);f.wake(5000);
    assert.deepEqual(f.actions(),[]);assert.deepEqual(f.run(),before);
    assert.equal(f.h.closeCount,0);
  });
}

test('a stale player callback cannot claim a different phase after an empty response',()=>{
  const f=retryPlayer();
  f.player.boot();
  Object.assign(f.player.tab,f.tab);
  f.run().phase='verify';
  const before=structuredClone(f.run());
  f.wake(2000);
  assert.deepEqual(f.run(),before);assert.deepEqual(f.actions(),[]);
});

test('a new attempt refreshes existing tab metadata before a retried opening',()=>{
  const f=unattendedOpening({consent:false});
  const identity=structuredClone(f.tab);
  assert.equal(f.ask('device',false),false);
  for(const field of Object.keys(f.tab))delete f.tab[field];
  f.tick(66000);
  assert.deepEqual(f.tab,identity);
  assert.deepEqual(f.clicks(),['101','101']);
  const page=f.h.page({kind:'player',courseKey:key,lessonId:lesson.id,unitId:'101'},origin+'/ilos/cls/st/online/online_learning_form.acl',f.tab);
  page.boot();
  assert.equal(f.h.state.run.phase,'playing');
});

test('a failed tab refresh is visible and does not manufacture a new owner',()=>{
  const f=unattendedOpening({consent:false});
  const owner=f.h.state.run.ownerId;
  f.worker.context.GM_saveTab=()=>{throw Error('test only');};
  f.ask('device',false);f.tick(66000);
  assert.equal(f.h.state.run.ownerId,owner);
  const trace=f.h.values.get('kyungnam-queue-diagnostics').rows;
  assert.ok(trace.some(x=>x.event==='tab-refresh-failed'));
  assert.ok(!JSON.stringify(trace).includes(owner));
});

test('a player that never receives its identity stops after bounded retries',()=>{
  const f=retryPlayer();
  let reads=0;
  f.player.context.GM_getTab=fn=>{reads++;fn({});};
  f.player.boot();
  for(let i=0;i<75;i++)f.wake(2000);
  assert.equal(reads,8);assert.equal(f.actions().length,0);
  assert.equal(f.trace().filter(x=>x.event==='tab-missing').length,8);
});

test('a late reply can bind an unclaimed launch once but cannot replace a previously claimed worker',()=>{
  const h=createHarness();
  h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const fresh=h.page(course(),h.opened[0].url);
  let deliver;
  fresh.context.GM_getTab=cb=>{deliver=cb;};
  fresh.boot();fresh.timers[0]();
  assert.equal(h.commands.length,0);
  deliver({});
  assert.equal(h.state.run.ownerId,fresh.tab.kyQueueId);
  assert.ok(h.state.run.ownerId);
  const before=structuredClone(h.state.run);
  h.page(course(),h.opened[0].url).boot();
  assert.deepEqual(h.state.run,before);
  assert.equal(h.commands.length,1);
});

test('a timed-out empty response cannot cancel a later valid owner reply',()=>{
  const f=retryPlayer(),replies=[];
  f.player.context.GM_getTab=fn=>replies.push(fn);
  f.player.boot();f.wake(5100);f.wake(1500);
  assert.equal(replies.length,2);
  replies[0]({});replies[1](structuredClone(f.tab));
  f.wake(2000);
  assert.equal(f.run().phase,'playing');
  assert.equal(f.actions().length,1);
  assert.equal(replies.length,2);
});

test('an owner reply for an earlier attempt at the same unit is ignored',()=>{
  const f=retryPlayer();
  f.player.boot();
  f.run().changedAt++;
  Object.assign(f.player.tab,f.tab);
  f.wake(2000);
  assert.deepEqual(f.actions(),[]);
  assert.equal(f.run().phase,'opening');
});

test('a manager tab with stale worker fields never starts the player',()=>{
  const f=retryPlayer();
  Object.assign(f.player.tab,f.tab,{kyManagerToken:f.run().token});
  f.player.boot();f.wake(2000);
  assert.deepEqual(f.actions(),[]);
  assert.equal(f.run().phase,'opening');
});

// Slow pages and timer ordering must be tested against the shipped userscript.
function slowQueue(global=false){
  const h=createHarness(),tab={},courseUrl=origin+'/ilos/cls/st/submain/submain_form.acl';
  let now=Date.now();
  h.values.set('kyungnam-queue-settings',{mode:global?'global':'current',rate:1,unattended:true});
  const page=(snapshot,url)=>{
    const p=h.page(snapshot,url,tab);
    p.context.Date=class extends Date{static now(){return now;}};
    return p;
  };
  const manager=h.page(course(),courseUrl);manager.api.start();
  return {h,courseUrl,manager,page,initial:h.opened[0].url,run:()=>h.state.run,
    units:()=>h.commands.filter(c=>c[0]==='unit').map(c=>c[1]),
    tick(p,ms){now+=ms;p?.api.advance();}};
}

test('a slow portal does not discard the queue before its course cards appear',()=>{
  const {h,page,initial,run,tick}=slowQueue(true);
  const snapshot={kind:'home',courses:[]},home=page(snapshot,initial);
  home.boot();tick(home,12000);assert.equal(run().status,'running');assert.deepEqual(h.commands,[]);
  snapshot.courses.push({key,allowed:true});tick(home,2000);tick(home,1000);
  assert.deepEqual(structuredClone(h.commands),[['course',key]]);
});

test('a portal that stays empty terminates without clicks',()=>{
  const {h,page,initial,run,tick}=slowQueue(true);
  const home=page({kind:'home',courses:[]},initial);home.boot();
  for(let i=0;i<35&&run().status==='running';i++)tick(home,2000);
  assert.equal(run().status,'error');assert.deepEqual(h.commands,[]);
});

test('a course list that renders twice gets a new wait on each visit',async()=>{
  const {page,initial,run,tick,courseUrl,units}=slowQueue();
  const loading=()=>({kind:'course-detail',courseKey:key,lessons:[]});
  const a=loading(),list=page(a,initial);list.boot();
  Object.assign(a,course());tick(list,2000);
  const complete=detail(100);tick(null,32000);page(complete,lesson.url).boot();
  assert.equal(run().phase,'confirm-lesson');
  const b=loading(),again=page(b,courseUrl);again.boot();
  assert.equal(run().status,'running');assert.deepEqual(run().issues,[]);
  Object.assign(b,course(true));tick(again,3000);await flush();
  assert.equal(run().status,'complete');assert.deepEqual(units(),[]);
});

for(const delay of [16000,70000]){
  test('lesson render budget starts on arrival after '+delay+' ms and survives one timer freeze',()=>{
    const {page,initial,run,tick,units}=slowQueue();
    page(course(),initial).boot();tick(null,delay);
    const snapshot={...detail(0),units:[]},p=page(snapshot,lesson.url);p.boot();
    assert.deepEqual(run().issues,[]);assert.equal(run().phase,'detail');
    tick(p,70000);assert.equal(run().phase,'detail');
    snapshot.units=detail(0).units;tick(p,2000);tick(p,2000);
    assert.deepEqual(units(),['101']);assert.equal(run().phase,'opening');
  });
}

for(const final of ['readable','empty','expired','complete','stopped']){
  test('a lesson with no unit data gets at most one fresh visit after other lessons, '+final,()=>{
    const {page,initial,run,tick,units,courseUrl,manager}=slowQueue();
    const list=course(),second={...lesson,id:'9000002',url:lesson.url.slice(0,-1)+'2'};
    list.lessons.push(second);page(list,initial).boot();
    const blank=()=>({...detail(0),units:[]});
    const first=page(blank(),lesson.url);first.boot();
    for(let i=0;i<20&&run().phase==='detail';i++)tick(first,2000);
    assert.equal(run().phase,'course');page(list,courseUrl).boot();
    assert.equal(run().lessonId,second.id);
    page({...detail(100),lessonId:second.id},second.url).boot();
    second.videoCompletion='complete';page(list,courseUrl).boot();
    assert.equal(run().secondPass,true);
    if(final==='expired')list.lessons[0].expired=true;
    if(final==='complete')list.lessons[0].videoCompletion='complete';
    if(final==='stopped')manager.api.stop();
    page(list,courseUrl).boot();
    if(final==='readable'||final==='empty'){
      assert.equal(run().phase,'detail');
      const retry=page(final==='empty'?blank():detail(0),lesson.url);retry.boot();
      if(final==='readable'){assert.deepEqual(units(),['101']);assert.deepEqual(run().issues,[]);return;}
      for(let i=0;i<20&&run().phase==='detail';i++)tick(retry,2000);
      page(list,courseUrl).boot();
    }
    assert.deepEqual(units(),[]);
    assert.equal(run().status,final==='stopped'?'stopped':final==='empty'?'partial':'complete');
  });
}

for(const final of ['remaining','done','unreadable','duplicate','mismatch']){
  test('a failed review needs fresh unambiguous progress before a retry, '+final,async()=>{
    const {h,worker,tab}=playingFixture();
    useAttendance(worker,readyUnit());await worker.api.poll();
    returnWithFreshDocument(h,detail(60),lesson.url,tab);
    const url=origin+'/ilos/cls/st/submain/submain_form.acl';
    const check=h.page(course(),url,tab);
    check.context.__kyAttendanceReader=()=>{if(final==='mismatch')return readyUnit('102');throw Error('transient');};
    check.boot();await flush();assert.equal(h.state.run.secondPass,true);
    h.page(course(),url,tab).boot();
    if(final==='mismatch'){assert.equal(h.state.run.status,'partial');return;}
    assert.equal(h.state.run.phase,'detail');
    const snapshot=detail(final==='done'?100:final==='unreadable'?null:60);
    if(final==='duplicate')snapshot.units.push({...snapshot.units[0],percent:100});
    h.page(snapshot,lesson.url,tab).boot();
    const result=Object.values(h.state.run.results)[0];
    assert.equal(h.commands.filter(c=>c[0]==='unit').length,final==='remaining'?2:1);
    assert.equal(result.status,final==='remaining'?'retrying':final==='done'?'done':'unknown');
  });
}

test('an incomplete response body cannot permanently hold the polling lock',async()=>{
  const {worker,h,saves}=playingFixture();
  const timers=[],ctx=worker.context;
  delete ctx.__kyAttendanceReader;
  ctx.setTimeout=(fn,ms)=>{timers.push({fn,ms});return timers.length;};
  ctx.fetch=async()=>({ok:true,text:()=>new Promise(()=>{})});
  const poll=worker.api.poll();await flush();
  timers.find(t=>t.ms===10000).fn();await flush();
  assert.equal(h.state.run.attendanceErrors,1);await poll;
  useAttendance(worker,readyUnit());await worker.api.poll();assert.equal(saves(),1);
});

for(const state of ['moving','paused','ended']){
  test('the first queue tick after sleep rechecks the actual controller before timing out, '+state,async()=>{
    const {page,initial,run,tick}=slowQueue();
    page(course(),initial).boot();page(detail(0),lesson.url).boot();
    const player=page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl');
    const video=Object.assign(new EventTarget(),{paused:true,ended:false,currentTime:10,duration:2400,
      readyState:4,isConnected:true,plays:0,
      play(){this.plays++;this.paused=false;return Promise.resolve();},pause(){this.paused=true;}});
    player.context.document={visibilityState:'hidden',querySelector:()=>null,querySelectorAll:s=>s==='video'?[video]:[]};
    player.api.restorePlayback();player.boot();assert.equal(run().mediaTime,10);
    video.currentTime=state==='ended'?2400:22;
    video.paused=state!=='moving';video.ended=state==='ended';
    tick(player,351000);await flush();
    assert.equal(run().mediaTime,video.currentTime);
    assert.equal(run().phase,state==='ended'?'attendance-wait':'playing');
    assert.equal(run().mediaEnded,state==='ended');assert.equal(run().paused,state==='paused');
    assert.equal(video.plays,1);assert.equal(video.paused,state!=='moving');
  });
}

for(const changed of ['course','lesson','video','stop','blocked','ambiguous','same']){
  test('replacement video checks the current queue before first play, '+changed,()=>{
    const {page,initial,run,tick,manager}=slowQueue();
    page(course(),initial).boot();page(detail(0),lesson.url).boot();
    const snapshot={kind:'player',courseKey:key,lessonId:lesson.id,unitId:'101'};
    const player=page(snapshot,origin+'/ilos/cls/st/online/online_learning_form.acl');
    const make=()=>Object.assign(new EventTarget(),{paused:true,ended:false,currentTime:10,duration:2400,
      readyState:4,isConnected:true,plays:0,
      play(){this.plays++;this.paused=false;return Promise.resolve();},pause(){this.paused=true;}});
    const mediaDoc=v=>({querySelector:()=>null,querySelectorAll:s=>s==='video'?[v]:[]});
    const old=make(),next=make(),frame={contentDocument:mediaDoc(old)};
    player.context.document={visibilityState:'hidden',querySelector:s=>s==='#contentViewer'?frame:null,querySelectorAll:()=>[]};
    player.api.restorePlayback();player.boot();assert.equal(old.plays,1);
    frame.contentDocument=mediaDoc(next);
    if(changed==='course')snapshot.courseKey='OTHER';
    if(changed==='lesson')snapshot.lessonId='9000002';
    if(changed==='video')snapshot.unitId='102';
    if(changed==='blocked')snapshot.blockedReason='not available';
    if(changed==='ambiguous')snapshot.identityConflict=true;
    if(changed==='stop')manager.api.stop();
    tick(null,351000);
    player.context.__kyQueueController.refreshMedia();
    assert.equal(next.plays,changed==='same'?1:0);
    if(changed!=='same')assert.equal(next.muted,undefined);
    if(changed==='stop')assert.equal(run().status,'stopping');
    if(changed==='same'){tick(player,1000);assert.equal(run().phase,'playing');}
  });
}

test('a late matching player supersedes a missing detail only for the scheduled video',()=>{
  for(const unit of ['101','102']){
    const {page,initial,run,tick,h}=slowQueue();
    page(course(),initial).boot();
    const data=detail(0),p=page(data,lesson.url);p.boot();
    data.units=[];tick(p,46000);
    assert.equal(run().openPrompt?.kind,'loading');
    const late=page({kind:'player',courseKey:key,lessonId:lesson.id,unitId:unit},origin+'/ilos/cls/st/online/online_learning_form.acl');
    late.boot();
    assert.equal(run().openPrompt,undefined);
    assert.equal(run().status,unit==='101'?'running':'error');
    assert.equal(h.commands.filter(c=>c[0]==='player').length,unit==='101'?1:0);
  }
});

test('stopping during a missing list beats the next render even when details become available',()=>{
  const {page,initial,manager,run,tick,units}=slowQueue();
  page(course(),initial).boot();
  const data={...detail(0),units:[]},p=page(data,lesson.url);
  p.boot();assert.ok(run().renderWait);manager.api.stop();
  data.units=detail(0).units;tick(p,2000);
  assert.equal(run().status,'stopped');assert.deepEqual(units(),[]);
});
