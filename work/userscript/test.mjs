import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const file=new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url);
const bundle=readFileSync(file,'utf8');
const testBundle=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/,
  `const nativeExit=saveAndExit;globalThis.testApi={theme:kyResolvedTheme,restoreExit:()=>{saveAndExit=nativeExit;},start:kyStart,advance:kyAdvance,media:kyMedia,stop:kyStop,watchdog:kyParentWatchdog,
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
test('a stale non-owned queue is marked stopped so a new run can start',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  h.state.run.lastAlive=Date.now()-301000;
  h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.advance();
  assert.equal(h.state.run.status,'error');assert.match(h.state.run.message,/旧队列/);
  h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  assert.equal(h.state.run.status,'running');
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

test('parent watchdog can close an unresponsive worker without claiming a saved completion',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  h.state.run.lastAlive=Date.now()-121000;parent.api.watchdog();
  assert.equal(h.state.run.status,'error');assert.equal(h.opened[0].handle.closed,true);assert.match(h.state.run.message,/保存结果未确认/);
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
