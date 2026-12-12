import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

const file=new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url);
const bundle=readFileSync(file,'utf8');
const testBundle=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/,
  `globalThis.testApi={start:kyStart,advance:kyAdvance,media:kyMedia,stop:kyStop,watchdog:kyParentWatchdog,
    lessonGroups:kyLessonGroups,lang:{set:kySetLang,loc:kyLoc,t:kyT},ui:KY_UI,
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
    const window={close(){closeCount++;},confirm(){return true;}};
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
  worker=returnWithFreshDocument(h,detail(50),lesson.url,tab);assert.equal(h.state.run.repeats['101'],2);
  worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  assert.equal(h.commands.filter(x=>x[0]==='player').at(-1)[1].replay,true);
  useAttendance(worker,readyUnit());
  worker.api.media({type:'MEDIA_ENDED',token,unitId:'101'});
  await finishAttendance(worker);
  worker=returnWithFreshDocument(h,detail(100),lesson.url,tab);assert.equal(h.state.run.phase,'confirm-lesson');
  worker=h.page(course(true),origin+'/ilos/cls/st/submain/submain_form.acl',tab);worker.boot();assert.equal(h.state.run.status,'complete');assert.equal(h.closeCount,1);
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

test('an owned queue stops on the other-device confirm instead of hanging',()=>{
  const h=createHarness(),parent=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');parent.api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  const answer=worker.window.confirm('다른 기기나 브라우저에서 강의를 시청 중입니다.\n연결을 해제하고 시청 하시겠습니까?');
  assert.equal(answer,false);
  assert.equal(h.state.run.status,'error');
  assert.match(h.state.run.message,/其他设备/);
  assert.equal(h.closeCount,1);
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
  assert.equal(h.state.run.status,'partial');assert.equal(h.state.catalog[key].lessons[0].videoCompletion,'incomplete');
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
  assert.match(h.state.run.logs.find(x=>/平台确认单元进度/.test(x.text)).text,/100%/);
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
  assert.equal(h.state.run.phase,'course');
  assert.deepEqual(h.state.run.ignored,[lesson.id]);
  assert.match(h.state.run.message,/出勤等待超时|仍未完成/);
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
  assert.equal(h.state.run.phase,'opening');
  assert.equal(h.commands.filter(x=>x[0]==='unit').at(-1)[1],'101');
});

test('language switch translates panel labels and runtime messages',()=>{
  const h=createHarness();const p=h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl');
  assert.equal(p.api.lang.t('brand'),'学习队列');
  p.api.lang.set('en');
  assert.equal(p.api.lang.t('brand'),'Learning Queue');
  assert.equal(p.api.lang.loc('已有队列在运行，请先停止。'),'A queue is already running; stop it first.');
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

test('attendance fallback uses the platform daemon status',async()=>{
  const h=createHarness();h.page(course(),origin+'/ilos/cls/st/submain/submain_form.acl').api.start();
  const tab={};h.page(course(),h.opened[0].url,tab).boot();h.page(detail(0),lesson.url,tab).boot();
  const worker=h.page({kind:'player',courseKey:key},origin+'/ilos/cls/st/online/online_learning_form.acl',tab);worker.boot();
  worker.window.__kyAttDaemon={data2:{his_no:'x'},check:()=> '0'};
  worker.context.__kyAttendanceReader=()=>{throw new Error('fragment down');};
  worker.api.media({type:'MEDIA_ENDED',token:h.state.run.token,unitId:'101'});
  await flush();await worker.api.poll();
  assert.equal(h.state.run.attendance.fallback,true);
  assert.equal(h.commands.filter(x=>x[0]==='save').length,1);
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
