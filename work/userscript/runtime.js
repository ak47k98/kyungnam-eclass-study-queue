const KY_ORIGIN='https://cyber.kyungnam.ac.kr';
const KY_HOME=KY_ORIGIN+'/ilos/main/main_form.acl';
const KY_COURSE=KY_ORIGIN+'/ilos/cls/st/submain/submain_form.acl';
const kyLessonUrl=id=>KY_ORIGIN+'/ilos/cls/st/activity/activity_form.acl?m=lecture_weeks&n='+encodeURIComponent(id);
const KY_STORE='kyungnam-queue-v3';
const KY_STOP='kyungnam-queue-stop-request';
const KY_SAVE_RETURN_LIMIT=2;
const KY_LIST_WAIT_MS=20000;
const KY_ATT_POLL_MS=30000;
// 出勤等待的预算按“还差多少出勤时间”计算：媒体用倍速提前播完后，平台仍按
// 会话真实时间累计；固定 15 分钟会把长视频在第 15 分钟误杀。
const KY_ATT_MIN_MS=15*60*1000;
const KY_ATT_FALLBACK_MS=30*60*1000;
const KY_ATT_CAP_MS=3*60*60*1000;
const KY_ATT_STALL_MS=15*60*1000;
let kyTab={},kyChild=null,kyBusy=false,kyAttendanceBusy=false,kyRender=()=>{};
const kyLoad=()=>{const s=GM_getValue(KY_STORE,{catalog:{},run:null})||{};if(!s.catalog||typeof s.catalog!=='object')s.catalog={};if(s.run===undefined)s.run=null;return s;};
const kyStopRequested=r=>r&&GM_getValue(KY_STOP,null)?.token===r.token;
const kyApplyStop=state=>{const r=state.run;if(r?.status==='running'&&kyStopRequested(r)){r.status='stopping';r.stopAt=GM_getValue(KY_STOP).at;}return state;};
const kySave=(state,{starting=false,guard}={})=>{
  const current=kyLoad().run;
  if(guard&&!guard(current))return false;
  if(!starting&&state.run&&current){
    if(state.run.token!==current.token||(!kyActive(current)&&kyActive(state.run)))return false;
  }
  kyApplyStop(state);
  const r=state.run;
  if(r&&r.status!=='running')delete r.openPrompt;
  if(r&&(r.status!=='running'||r.phase!=='playing'))delete r.recovery;
  if(r&&!['running','stopping'].includes(r.status)){
    r.waitingAt=0;kyFinishDeferred(r);
    for(const x of Object.values(r.results||{}))if(['pending','retrying'].includes(x.status))x.status='unknown';
  }
  GM_setValue(KY_STORE,state);kySyncWake(r);kyRenderSafe();return true;
};
const kyPrefs=()=>GM_getValue('kyungnam-queue-settings',{mode:'current',rate:1});
const kyOwn=r=>!kyPageAway&&!!r?.token&&!!r.ownerId&&kyTab.kyQueueToken===r.token&&kyTab.kyQueueId===r.ownerId;
const kyHidden=()=>typeof document!=='undefined'&&document.visibilityState==='hidden';
const kyGrace=(visible,hidden)=>kyHidden()?hidden:visible;
function kyLog(r,text){r.message=kyLoc(text);r.logs=[...(r.logs||[]),{at:new Date().toISOString(),text:r.message}].slice(-100);}
function kyCloseWorker(){globalThis.__kyQueueController?.stop();if(kyOwn(kyLoad().run))window.close();}
function kyFail(state,error){
  state.run.status='error';kyLog(state.run,error.message||String(error));kySave(state);
  if(state.run.interrupted)globalThis.__kyQueueController?.stop();
  else kyCloseWorker();
}
function kyNavigate(state,url,phase){
  delete state.run.renderWait;
  state.run.phase=phase;state.run.changedAt=Date.now();
  if(kySave(state)&&state.run.status==='running')location.assign(url);
}
// Start the budget when the destination is first seen empty, independently of
// navigation time. Coalesced browser timers get one extra chance to see the DOM.
function kyWaitForRows(state,now){
  const r=state.run;
  if(!kyUnattended(r))return false;
  let w=r.renderWait;
  if(!w||w.phase!==r.phase||w.changedAt!==r.changedAt){
    w=r.renderWait={phase:r.phase,changedAt:r.changedAt,since:now,last:now};
    kyTrace('list-wait',r);
    kyLog(r,kyT('listLoading'));
  }else if(!w.resumed&&now-w.last>KY_LIST_WAIT_MS){
    w.since=now;w.resumed=true;
    kyTrace('list-wake',r);
  }
  if(now-w.since>=KY_LIST_WAIT_MS)return false;
  w.last=r.lastAlive=now;
  kySave(state);
  return true;
}
function kyResetAttendance(r){
  r.saveReturnAttempts=0;r.saveReturnErrorAt=0;
  r.deviceRetries=0;r.manualOpen=false;delete r.openPrompt;
  delete r.recovery;r.mediaInfo=null;r.paused=false;r.returnReload=false;
  r.mediaTime=null;r.mediaDuration=null;r.lastMediaTick=null;r.actualRate=null;
  r.attendance=null;r.attendanceReadyCount=0;r.attendanceLastCheckAt=0;r.attendanceWaitStartedAt=0;
  r.attendanceWaitBudgetMs=0;r.attendanceLastLoggedValue=null;
  r.attendanceLastProgressValue=null;r.attendanceLastProgressAt=0;r.attendanceErrors=0;r.attendanceExitStarted=false;r.mediaEnded=false;
  r.unitGaveUp=false;r.verifyErrorAt=0;
}
function kyNextCourse(state){
  const r=state.run;
  if(r.plan?.stage==='scan'){kyPlanDispatch(state);return;}
  if(kyReview(state,true))return;
  if(r.checkListAgain&&r.status==='running'&&!kyStopRequested(r)){
    r.checkListAgain=false;r.secondPass=true;
    kyLog(r,kyT('retryList'));kyNavigate(state,KY_COURSE,'course');return;
  }
  if(r.plan){kyPlanLeave(state);return;}
  kyFinishDeferred(r,r.courseKey);
  r.secondPass=false;r.checkListAgain=false;r.courseIndex++;r.ignored=[];
  if(r.courseIndex>=r.courseKeys.length){kyFinishQueue(state);return;}
  r.courseKey=r.courseKeys[r.courseIndex];kyNavigate(state,KY_HOME,'home-next');
}
function kyFinishQueue(state){
  const r=state.run;
  if(kyStopRequested(r)){kySave(state);return;}
  const expired=r.issues.filter(x=>x.expired).length;
  const partial=r.issues.length>expired||Object.values(r.results||{}).some(x=>x.status!=='done');
  r.status=partial?'partial':'complete';
  kyLog(r,partial?'队列结束，部分课时仍未完成。':r.task==='scan'?'范围内课程列表读取完成。':expired?kyT('expiredOnly',{n:expired}):'本次队列已逐节核对平台完成勾。');
  if(kySave(state))kyCloseWorker();
}
function kyIssue(state,text,extra={}){const r=state.run;r.issues.push({courseKey:r.courseKey,lessonId:r.lessonId,message:text,...extra});r.ignored.push(r.lessonId);kyLog(r,text);kyNavigate(state,KY_COURSE,'course');}
function kyCourseIssue(state,text){
  const r=state.run;
  if(r.plan)r.plan.rows[r.courseIndex].state='failed';
  r.issues.push({courseKey:r.courseKey,lessonId:null,navigation:true,message:text});
  kyLog(r,text);
  if(kySave(state)&&r.status==='running')kyNextCourse(state);
}
function kyHasNonRegularCourses(){try{return typeof document!=='undefined'&&!!document.querySelector('#nr_card_list .nr_item');}catch(e){return false;}}
function kySeconds(text){const p=String(text||'').match(/\d+(?::\d+){1,2}/)?.[0];return p?p.split(':').map(Number).reduce((s,n)=>s*60+n,0):null;}
function kyClock(n){return Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'--:--';}
function kyAttendanceText(unit){
  if(!unit)return kyT('att.unknown');
  if(unit.fallback)return kyT('att.fallback',{status:unit.status});
  if(Number.isFinite(unit.studiedSeconds)&&Number.isFinite(unit.requiredSeconds))return kyClock(unit.studiedSeconds)+' / '+kyClock(unit.requiredSeconds)+(Number.isFinite(unit.percent)?(kyLang==='zh'?'，':', ')+unit.percent+'%':'');
  if(Number.isFinite(unit.percent))return unit.percent+'%';
  return kyT('att.unknown');
}
function kyParseUnitFragment(html,unitId){
  // 和 DOM 侧使用同样宽松的 learningGo 匹配：分号、引号风格变化不应让
  // 出勤轮询连续失败。
  const buttonRe=/<button[^>]*onclick="[^"]*learningGo\(\s*'?([0-9]+)'?\s*\)[^"]*"[^>]*>([\s\S]*?)<\/button>/gi;
  let match=null;
  for(const m of String(html||'').matchAll(buttonRe)){if(m[1]===String(unitId)){match=m;break;}}
  if(!match)return null;
  const block=match[2];
  const percentText=((block.match(/class=(["'])[^"']*\bpercent\b[^"']*\1[^>]*>([^<]*)</i)||[])[2]||'').trim();
  const percent=/^\d+(?:\.\d+)?%$/.test(percentText)?Number(percentText.slice(0,-1)):null;
  const badges=[...block.matchAll(/class=(["'])[^"']*online_contents_badge[^"']*\1[^>]*>([\s\S]*?)<\/div>/gi)].map(x=>x[2].replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
  const studied=kySeconds(badges.find(x=>x.includes('학습시간')));
  const required=kySeconds(badges.find(x=>x.includes('출석인정')));
  const title=((block.match(/class=(["'])[^"']*video_title[^"']*\1[^>]*>([\s\S]*?)<\/div>/i)||[])[2]||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  return {id:String(unitId),title,percent,studiedSeconds:studied,requiredSeconds:required};
}
async function kyReadAttendance(r){
  if(typeof globalThis.__kyAttendanceReader==='function')return globalThis.__kyAttendanceReader(r);
  const ac=typeof AbortController!=='undefined'?new AbortController():null;
  let timer=null;
  // 即使环境没有 AbortController，也不能让一次挂起的 fetch 永久占住轮询锁。
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{try{ac?.abort();}catch(e){}reject(new Error('出勤状态请求超时'));},10000);});
  try{
    const res=await Promise.race([fetch('/ilos/cls/st/online/online_view_form.acl?LECTURE_WEEKS='+encodeURIComponent(r.lessonId)+'&TARGET_ARTL=&TARGET_CMMT=',{
      credentials:'same-origin',cache:'no-store',headers:{'X-Requested-With':'XMLHttpRequest'},signal:ac?.signal
    }),timeout]);
    if(!res||!res.ok)throw new Error('出勤状态请求失败 '+(res?res.status:''));
    // fetch() can finish when only the response headers have arrived.
    // Keep the same deadline while reading the body, even without abort support.
    const unit=kyParseUnitFragment(await Promise.race([res.text(),timeout]),r.unitId);
    if(!unit||(!Number.isFinite(unit.percent)&&!Number.isFinite(unit.studiedSeconds)))throw new Error('出勤片段缺少当前单元状态。');
    return unit;
  }finally{clearTimeout(timer);}
}
function kyReadAttendanceFallback(){
  try{
    const ad=typeof unsafeWindow!=='undefined'?unsafeWindow.__kyAttDaemon:null;
    if(!ad||!ad.data2||!ad.data2.his_no)return null;
    const status=ad.check();
    if(![0,1,'0','1'].includes(status))return null;
    return {id:null,title:'',percent:null,studiedSeconds:null,requiredSeconds:null,ready:String(status)==='0',status:String(status),fallback:true};
  }catch(e){return null;}
}
function kyInstallAttendanceHook(){
  try{
    if(typeof unsafeWindow==='undefined'||!unsafeWindow.AttDaemon||!unsafeWindow.AttDaemon.prototype)return;
    const proto=unsafeWindow.AttDaemon.prototype;
    if(proto.__kyQueueHooked)return;
    const original=proto.start;
    if(typeof original!=='function')return;
    proto.start=function(...args){try{unsafeWindow.__kyAttDaemon=this;}catch(e){}return original.apply(this,args);};
    proto.__kyQueueHooked=true;
  }catch(e){}
}
function kyAttendanceBudgetMs(r,unit){
  const num=v=>Number.isFinite(v)?Number(v):null;
  const rate=Math.max(1,num(r.rate)||1);
  const required=num(unit?.requiredSeconds)>0?num(unit.requiredSeconds):(num(r.before?.requiredSeconds)>0?num(r.before.requiredSeconds):null);
  const studied=num(unit?.studiedSeconds)??num(r.before?.studiedSeconds)??0;
  const media=num(r.mediaDuration);
  let remaining=null;
  if(required!==null)remaining=Math.max(0,required-studied);
  else if(media!==null&&media>0)remaining=Math.max(0,media*(1-1/rate));
  const budget=remaining===null?KY_ATT_FALLBACK_MS:remaining*1000+10*60*1000;
  return Math.min(KY_ATT_CAP_MS,Math.max(KY_ATT_MIN_MS,budget));
}
function kyWrongVideo(page,r){
  return !!page.identityConflict||(page.lessonId!=null&&String(page.lessonId)!==String(r.lessonId))||
    (page.unitId!=null&&String(page.unitId)!==String(r.unitId));
}
function kyAssertPlayer(r,page=readLmsPage()){
  assertCourseScope(page.courseKey,r);
  if(page.kind!=='player'||page.courseKey!==r.courseKey)throw new Error('课程身份发生变化，未操作其他课程。');
  if(kyWrongVideo(page,r)){
    r.interrupted=true;kyTrace('player-mismatch',r);
    throw new Error(kyT('wrongVideo'));
  }
}
function kyMediaGuard({token,courseKey,lessonId,unitId}){
  return ()=>{
    try{
      const live=kyLoad().run;
      if(!kyOwn(live)||live.token!==token||live.status!=='running'||live.phase!=='playing'||
         live.courseKey!==courseKey||live.lessonId!==lessonId||live.unitId!==unitId||
         live.waitingAt||kyStopRequested(live))return false;
      const page=readLmsPage();
      return page.kind==='player'&&page.courseKey===courseKey&&!page.blockedReason&&!kyWrongVideo(page,live);
    }catch{return false;}
  };
}
function kyExitForVerify(state,r,message){
  if(!r||r.status!=='running'||r.attendanceExitStarted||!kyOwn(r))return;
  try{kyAssertPlayer(r);}catch(e){kyFail(state,e);return;}
  r.attendanceExitStarted=true;r.phase='verify';r.needsSaveRefresh=true;r.changedAt=Date.now();
  r.exitClickAttempts=0;r.exitClickAt=Date.now();
  kyLog(r,message);kyLog(r,kyT("leaving"));kySave(state);
  try{globalThis.__kyQueueController?.stop();saveAndExit();}
  catch(e){kyLog(r,'结束按钮暂时不可用，稍后由工作窗口重试：'+kyLoc(e.message));kySave(state);}
}
function kyFinishAttendance(state,r){kyExitForVerify(state,r,'平台出勤已达到要求，保存并切换。');}
function kyGiveUpAttendance(state,r,unit){
  r.unitGaveUp=true;
  kyExitForVerify(state,r,'出勤等待超时（'+kyAttendanceText(unit)+'），保存已有时长并跳到下一课时。');
}
async function kyPollAttendance(state,r,force=false){
  if(kyAttendanceBusy)return;
  if(!r||!kyOwn(r)||r.status!=='running'||r.paused||r.recovery||!['playing','attendance-wait'].includes(r.phase))return;
  const now=Date.now();
  if(!force&&now-(r.attendanceLastCheckAt||0)<KY_ATT_POLL_MS)return;
  r.attendanceLastCheckAt=now;kySave(state);
  kyAttendanceBusy=true;
  try{
    let unit=null,error=null;
    try{unit=await kyReadAttendance(r);}catch(e){error=e;}
    const s=kyLoad(),rr=s.run;
    if(!rr||rr.waitingAt||rr.paused||rr.recovery||rr.status!=='running'||kyStopRequested(rr)||rr.token!==r.token||!kyOwn(rr)||rr.unitId!==r.unitId||!['playing','attendance-wait'].includes(rr.phase))return;
    if(rr.phase==='playing'&&globalThis.__kyQueueController?.syncPaused?.())return;
    if(error||!unit){
      rr.attendanceErrors=(rr.attendanceErrors||0)+1;
      const fb=kyReadAttendanceFallback();
      if(!fb){
        kyLog(rr,'出勤状态读取失败：'+(error?kyLoc(error.message||String(error)):'unknown'));
        kySave(s);
        if(rr.attendanceErrors>=5&&rr.phase==='attendance-wait')kyExitForVerify(s,rr,kyT('readLost'));
        return;
      }
      unit=fb;
    }
    rr.attendanceErrors=0;
    rr.attendanceLastCheckAt=now;
    const ready=unit.id===rr.unitId&&Number.isFinite(unit.requiredSeconds)&&unit.requiredSeconds>0&&Number.isFinite(unit.studiedSeconds)&&unit.studiedSeconds>=unit.requiredSeconds;
    rr.attendance={...unit,checkedAt:Date.now()};
    if(ready){
      rr.attendanceReadyCount=(rr.attendanceReadyCount||0)+1;
      kyLog(rr,'平台出勤 '+kyAttendanceText(unit));
      kySave(s);
      kyFinishAttendance(s,rr);
      return;
    }
    rr.attendanceReadyCount=0;
    const waiting=rr.phase==='attendance-wait';
    // 播放期间只观察，不启动超时；媒体结束后（attendance-wait）才开始计时。
    if(waiting&&!rr.attendanceWaitStartedAt)rr.attendanceWaitStartedAt=Date.now();
    if(!rr.attendanceWaitBudgetMs)rr.attendanceWaitBudgetMs=kyAttendanceBudgetMs(rr,unit);
    const p=Number.isFinite(unit.studiedSeconds)?unit.studiedSeconds:unit.percent;
    if(Number.isFinite(p)&&p>(Number.isFinite(rr.attendanceLastProgressValue)?rr.attendanceLastProgressValue:-1)){rr.attendanceLastProgressValue=p;rr.attendanceLastProgressAt=Date.now();}
    else if(!rr.attendanceLastProgressAt)rr.attendanceLastProgressAt=Date.now();
    // 播放期间每 30 秒一条日志会把 100 条记录刷满；只在分钟数变化时记录。
    const logKey=Number.isFinite(unit.studiedSeconds)?Math.floor(unit.studiedSeconds/60):unit.percent;
    if(logKey!==rr.attendanceLastLoggedValue){rr.attendanceLastLoggedValue=logKey;kyLog(rr,'出勤 '+kyAttendanceText(unit)+'，继续等待。');}
    kySave(s);
    if(!waiting)return;
    const waited=Date.now()-rr.attendanceWaitStartedAt;
    const stalled=Date.now()-rr.attendanceLastProgressAt;
    if(waited>(rr.attendanceWaitBudgetMs||KY_ATT_FALLBACK_MS)||stalled>KY_ATT_STALL_MS)kyGiveUpAttendance(s,rr,unit);
  }finally{kyAttendanceBusy=false;}
}
function kyMediaInfo(m){
  const number=n=>Number.isFinite(n)?n:null;
  const event=['init','attached','timeupdate','pause','playing','waiting','stalled','ended','error','AbortError'];
  return {
    mediaState:['paused','playing','buffering','ended','error'].includes(m.mediaState)?m.mediaState:'unknown',
    paused:!!m.paused,ended:!!m.ended,readyState:number(m.readyState),errorCode:number(m.errorCode),
    lastEvent:event.includes(m.lastEvent)?m.lastEvent:'unknown',
    visibility:m.visibility==='hidden'?'hidden':'visible',stalledSeconds:number(m.stalledSeconds),
    thresholdSeconds:number(m.thresholdSeconds)
  };
}
function kyMedia(m){
  const state=kyLoad(),r=state.run;
  if(!kyOwn(r)||r.status!=='running'||kyStopRequested(r)||m.token!==r.token||m.unitId!==r.unitId||r.phase!=='playing')return;
  r.lastAlive=Date.now();
  const previous=r.mediaInfo?.mediaState;
  const wasPaused=r.paused;
  r.mediaInfo=kyMediaInfo(m);
  r.paused=m.type==='MEDIA_TICK'&&!!m.paused&&!m.ended;
  if(m.type!=='MEDIA_TICK'||previous!==r.mediaInfo.mediaState){
    kyTrace(m.type,r,r.mediaInfo);
  }
  if(m.type==='MEDIA_RETRY'){r.lastMediaTick=Date.now();kyLog(r,m.message);kySave(state);return;}
  if(m.type==='MEDIA_TICK'){
    if(Number.isFinite(m.actualRate))r.actualRate=m.actualRate;
    if(Number.isFinite(m.mediaTime))r.mediaTime=m.mediaTime;
    if(Number.isFinite(m.duration))r.mediaDuration=m.duration;
    r.lastMediaTick=Date.now();
    kyRecoveryTick(r,m,wasPaused);
    kySave(state);return;
  }
  if(m.type==='MEDIA_ERROR'){
    // 自动播放被浏览器拒绝是确定性失败：不会再有媒体事件，直接停下等人处理。
    if(m.fatal===true){kyFail(state,new Error(kyLoc(m.message)||'播放器无法继续。'));return;}
    const played=Number.isFinite(r.mediaTime)&&r.mediaTime>=5;
    r.phase='attendance-wait';r.mediaEnded=false;r.changedAt=Date.now();
    r.attendanceWaitStartedAt=Date.now();r.attendanceLastProgressAt=Date.now();
    // 出勤由平台的在场心跳累计，和视频流是否加载无关；媒体坏了也保持页面，
    // 等平台把出勤时间记够再保存。预算留给第一次出勤读数按实际剩余时间计算。
    r.attendanceWaitBudgetMs=0;
    if(!played)r.unitGaveUp=true;
    kyLog(r,'媒体错误：'+kyLoc(m.message)+(played?'；保留已累计时长并转入出勤等待。':'；媒体未有效播放，但平台会按在场时间累计出勤，保持页面打开等待。'));
    kySave(state);
    globalThis.__kyQueueController?.stop();
    kyPollAttendance(state,r,true);return;
  }
  if(m.type==='MEDIA_ENDED'){
    if(Number.isFinite(m.duration))r.mediaDuration=m.duration;
    if(Number.isFinite(m.mediaTime))r.mediaTime=m.mediaTime;
    r.phase='attendance-wait';r.mediaEnded=true;r.changedAt=Date.now();
    r.attendanceWaitStartedAt=Date.now();r.attendanceLastProgressAt=Date.now();r.attendanceWaitBudgetMs=0;
    kyLog(r,'媒体已结束，等待平台出勤达标。');kySave(state);
    kyPollAttendance(state,r,true);
  }
}
// A delayed timer alone is never evidence of a successful navigation.
function kyExpectedLanding(r,page){
  const here=kyPageName();
  if(['home-initial','home-next'].includes(r.phase)){
    return here==='home'&&page.kind==='home'&&r.mode==='global'&&
      page.courses.some(c=>c.allowed&&(r.phase==='home-initial'||c.key===r.courseKey));
  }
  if(!r.courseKey||page.courseKey!==r.courseKey)return false;
  if(['course','confirm-lesson'].includes(r.phase)){
    return here==='course'&&['course-list','course-detail'].includes(page.kind);
  }
  return ['detail','verify'].includes(r.phase)&&kySameDetail(r)&&page.kind==='detail'&&page.lessonId===r.lessonId;
}
function kyAdvance(){
  if(kyBusy||kyChecking)return;const state=kyApplyStop(kyLoad()),r=state.run;
  if(kyFirstAdvance){kyFirstAdvance=false;kyTrace('first-advance',r);}
  if(kyPreviousWorker(r)||r?.waitingAt)return;
  if(!kyOwn(r)){kyObserve(r,300000);return;}
  if(!kyActive(r)){
    if(r.interrupted)globalThis.__kyQueueController?.stop();
    else kyCloseWorker();
    return;
  }
  // The old document can continue running timers while the reload is in flight.
  if(kyReloadAt)return;
  kyBusy=true;
  try{
    const now=Date.now();
    if(r.status==='stopping'&&now-r.stopAt>60000){r.status='stopped';kyLog(r,'停止等待已超时，保存结果未确认。');kySave(state);kyCloseWorker();return;}
    if(r.returnReload||(kyReturning(r)&&kyPageName()!=='player')){
      if(!kySameDetail(r)){
        if(kyPageName()!=='course'||/login|auth|signin/i.test(location.pathname)){
          r.interrupted=true;throw new Error(kyT('manual'));
        }
        // 保存后平台偶尔会落到课程页或其他页面：先给导航/重定向一点时间，
        // 再回到原课时核验，避免把已保存的结果当成失败。
        if(!r.saveReturnErrorAt)r.saveReturnErrorAt=now;
        if(now-r.saveReturnErrorAt<8000){r.lastAlive=now;kySave(state);return;}
        r.saveReturnErrorAt=0;
        if(!r.lessonId)throw new Error('保存返回的页面不是原视频课时，且缺少课时标识。');
        // The initial return and the following reload share a single redirect budget.
        if((r.saveReturnAttempts||0)>=KY_SAVE_RETURN_LIMIT){
          r.needsSaveRefresh=false;r.returnReload=false;
          r.status=r.status==='stopping'?'stopped':'error';
          kyLog(r,'保存后多次无法返回原课时，已停止跳转，保存结果未确认。');
          kySave(state);kyCloseWorker();return;
        }
        const landing=readLmsPage();
        assertCourseScope(landing.courseKey,r);
        if(landing.courseKey!==r.courseKey||!['course-list','course-detail'].includes(landing.kind))
          throw new Error('课程身份发生变化，未操作其他课程。');
        r.saveReturnAttempts=(r.saveReturnAttempts||0)+1;r.lastAlive=now;
        r.returnReload=!r.needsSaveRefresh;
        kyTrace('return-redirect',r);
        if(kySave(state))location.assign(kyLessonUrl(r.lessonId));
        return;
      }
      if(r.needsSaveRefresh){
        kyTrace('return-before-refresh',r);
        r.needsSaveRefresh=false;r.returnReload=true;r.lastAlive=r.changedAt=now;
        kyReloadAt=now;
        kyLog(r,kyT('returned'));
        if(kySave(state))location.reload();
        return;
      }
      if(r.returnReload){
        // The URL may arrive before the AJAX list. Keep the redirect count
        // until we have actually read this lesson's units.
        kyTrace('return-after-refresh',r);
        r.returnReload=false;r.lastAlive=r.changedAt=now;
        kyLog(r,kyT('checkingReturn'));
        if(!kySave(state))return;
      }
    }
    if(r.status==='stopping'){
      if(r.phase==='verify'&&r.attendanceExitStarted)r.phase='stopping-save';
      globalThis.__kyQueueController?.stop();
      if(location.pathname.endsWith('/online_learning_form.acl')){
        kyAssertPlayer(r);
        if(r.phase!=='stopping-save'){
          // A normal exit may already be in flight when Stop is pressed.
          if(!r.needsSaveRefresh&&r.phase!=='blocked-save'){r.exitClickAt=0;r.exitClickAttempts=0;}
          r.phase='stopping-save';r.needsSaveRefresh=true;
        }
        if(r.exitClickAt){
          if(now-r.exitClickAt<15000||(r.exitClickAttempts||0)>=3){kySave(state);return;}
          r.exitClickAttempts=(r.exitClickAttempts||0)+1;
          kyLog(r,kyT('leaving')+'（'+r.exitClickAttempts+'/3）。');
        }
        r.exitClickAt=now;r.lastAlive=now;kySave(state);
        try{saveAndExit();}catch(e){kyLog(r,'结束按钮仍不可用：'+kyLoc(e.message));kySave(state);}
        return;
      }
      if(r.phase==='stopping-save'){
        let saved;
        try{saved=readLmsPage();}
        catch(e){
          // 停止保存后页面可能还在重定向；短暂容忍读取失败，最后如实标记“未确认”。
          if(!r.stopReadErrorAt)r.stopReadErrorAt=now;
          if(now-r.stopReadErrorAt<15000){r.lastAlive=now;kySave(state);return;}
          r.status='stopped';kyLog(r,'已请求停止，但保存结果无法核实：'+kyLoc(e.message));kySave(state);kyCloseWorker();return;
        }
        r.stopReadErrorAt=0;
        try{
          assertCourseScope(saved.courseKey,r);
          if(saved.courseKey!==r.courseKey)throw new Error('保存后课程身份变化。');
          if(saved.kind!=='detail'||saved.lessonId!==r.lessonId||!saved.units.length)return;
          r.saveReturnErrorAt=0;r.saveReturnAttempts=0;
          const after=saved.units.find(u=>u.id===r.unitId);
          if(!r.before||!r.unitId)throw new Error('缺少保存前的单元快照。');
          verifyUnit(r.before,after,0);
          const increased=after.percent>r.before.percent||(Number.isFinite(after.studiedSeconds)&&Number.isFinite(r.before.studiedSeconds)&&after.studiedSeconds>r.before.studiedSeconds);
          r.stopVerification={unitId:r.unitId,before:r.before,after,increased};r.status='stopped';
          kyLog(r,increased?'已通过出勤／结束按钮退出；平台记录已增加至 '+after.percent+'%，累计 '+after.studiedSeconds+' 秒。':'已通过出勤／结束按钮退出，但平台记录未增加；不宣称保存了新增时长。');
        }catch(e){
          r.status='stopped';
          r.stopVerification={unitId:r.unitId||null,before:r.before||null,after:null,increased:false,unconfirmed:true};
          kyLog(r,'已请求停止，但保存结果未确认：'+kyLoc(e.message));
        }
      }else{r.status='stopped';kyLog(r,'工作窗口已停止；未处于视频保存阶段。');}
      kySave(state);kyCloseWorker();return;
    }
    // A delayed navigation can finish while the original detail is still loading.
    if(r.openPrompt?.kind==='loading'&&r.phase==='opening'&&kyPageName()==='player'&&
      r.openPrompt.loadingTarget===kyResultKey(r)&&r.openPrompt.loadingAt===r.changedAt)delete r.openPrompt;
    if(r.phase==='opening'&&kySameDetail(r)&&kyPastDeadline(r,now)){
      const detail=readLmsPage();
      if(detail.kind!=='detail'||detail.courseKey!==r.courseKey||detail.lessonId!==r.lessonId)
        throw new Error('课程身份发生变化，未操作其他课程。');
      delete r.openPrompt;
      kyIssue(state,'已过期，按设置跳过',{expired:true});return;
    }
    if(r.openPrompt&&r.phase==='opening'){
      // Only an explicitly scheduled, scoped action can advance a held opening.
      if(!kySameDetail(r)){
        r.status='error';r.interrupted=true;kyLog(r,kyT('retryChanged'));kySave(state);return;
      }
      if(kyScheduledOpening(state,now))return;
      if(now-r.lastAlive>=5000){r.lastAlive=now;kySave(state);}
      return;
    }
    if(kyUnattended(r)&&r.phase==='opening'&&kySameDetail(r)&&now-r.changedAt>=kyGrace(45000,90000)){
      kyDeferOpen(state,'deferTimeout',true);return;
    }
    let page;
    try{page=readLmsPage();r.readErrorAt=0;}
    catch(e){
      // 长时间阶段（例如播放中）遇到一次瞬时 DOM 错误不应直接杀队列：
      // 记录首次失败时间，连续失败 8 秒以上才向上抛。
      if(!r.readErrorAt)r.readErrorAt=now;
      if(now-r.changedAt<15000||now-r.readErrorAt<8000){r.lastAlive=now;kySave(state);return;}
      throw e;
    }
    const phaseLimit=kyGrace(120000,240000);
    const arrivedLate=kyUnattended(r)&&r.phase==='opening'&&kyPageName()==='player'&&page.kind==='player';
    if(!arrivedLate&&now-r.changedAt>phaseLimit&&!['playing','attendance-wait'].includes(r.phase)){
      // Grant one fresh render window after suspension, only on the expected page.
      // Persist the marker so repeated document restarts cannot extend this phase.
      const resumed=r.wakePhase===r.phase&&r.wakeAt===r.changedAt;
      const waiting=r.renderWait;
      const loadingGap=kyUnattended(r)&&waiting?.phase===r.phase&&waiting.changedAt===r.changedAt&&
        !waiting.resumed&&now-waiting.last>KY_LIST_WAIT_MS;
      if(resumed||(!loadingGap&&kyLastAdvance&&now-kyLastAdvance<=phaseLimit)||!kyExpectedLanding(r,page))
        throw new Error('页面切换或保存超过 '+Math.round(phaseLimit/1000)+' 秒，未确认完成。');
      kyTrace(r.phase==='verify'?'return-wake':'navigation-wake',r);
      r.wakePhase=r.phase;r.wakeAt=r.changedAt=r.lastAlive=now;
      if(page.kind==='course-detail')r.courseDetailAt=now;
      if(!kySave(state)||r.status!=='running')return;
    }
    kyLastAdvance=now;r.lastAlive=now;
    // 播放页在脚本没有主动结束的情况下消失（例如手动点了平台的结束按钮）：
    // 不要把队列卡在 playing，按平台已结束处理并回课时详情核验。
    if(['playing','attendance-wait'].includes(r.phase)&&page.kind!=='player'&&now-(r.lastMediaTick||r.changedAt||now)>15000){
      globalThis.__kyQueueController?.stop();
      r.needsSaveRefresh=false;r.changedAt=now;r.verifyErrorAt=0;r.phase='verify';
      kyLog(r,'播放页面已离开，按平台结束处理并核对进度。');kySave(state);
      if(page.kind==='detail'&&page.lessonId===r.lessonId)return;
      if(r.lessonId){location.assign(kyLessonUrl(r.lessonId));return;}
      throw new Error('视频课时身份不一致。');
    }
    if(page.kind==='home'){
      if(kyPageName()==='home'&&r.mode==='global'&&['home-initial','home-next'].includes(r.phase)&&
        !page.courses.some(c=>c.allowed&&(r.phase==='home-initial'||c.key===r.courseKey))&&kyWaitForRows(state,now))return;
      if(r.phase==='home-initial'){
        const allowed=page.courses.filter(c=>c.allowed);if(!allowed.length)throw new Error('门户首页没有发现课程入口。');
        r.courseKeys=[...new Set(allowed.map(c=>c.key))];r.courseIndex=0;r.courseKey=r.courseKeys[0];
        if(r.plan)kyNewPlan(r);
        for(const c of allowed)state.catalog[c.key]=r.plan?{...c}:{...state.catalog[c.key],...c};
        // 非正规科目在门户的另一份列表里，全局模式不处理；留下日志说明，避免“全局完成”的假象。
        if(kyHasNonRegularCourses())kyLog(r,'门户另列非正规科目，全局模式仅处理正规科目列表。');
      }else if(r.phase==='course'){
        // 已点击过一次课程卡但页面没跳转：先给导航宽限，再按课程级跳过，别让整队卡死。
        if(now-(r.courseClickAt||0)>20000)kyCourseIssue(state,'点击课程入口后未跳转，已跳过本课程。');
        else{r.lastAlive=now;kySave(state);}
        return;
      }else if(r.phase!=='home-next')return;
      delete r.renderWait;
      if(r.plan)delete r.plan.leaving;
      assertCourseScope(r.courseKey,r);r.phase='course';r.changedAt=now;r.courseClickAt=now;r.courseDetailAt=0;
      if(!kySave(state)||r.status!=='running')return;
      try{clickCourseCard(r.courseKey);}catch(e){kyCourseIssue(state,'进入课程失败：首页没有找到课程入口。');}
      return;
    }
    if(r.plan&&r.phase==='home-next'&&kyPageName()==='course'&&r.plan.leaving===page.courseKey)return;
    assertCourseScope(page.courseKey,r);if(page.courseKey!==r.courseKey)throw new Error('课程身份发生变化，未操作其他课程。');
    if(r.phase==='blocked-save'&&page.kind!=='player'){
      const message=r.pendingIssue;delete r.pendingIssue;kyIssue(state,message);return;
    }
    if(page.kind==='course-list'){
      if(!['course','confirm-lesson'].includes(r.phase))return;
      if(r.phase==='confirm-lesson'&&!page.lessons.some(l=>l.id===r.lessonId)&&kyWaitForRows(state,now))return;
      if(kyPlanLoading(state,page,now))return;
      r.courseDetailAt=0;delete r.renderWait;
      if(r.plan)kyPlanRead(r,page,now);
      state.catalog[page.courseKey]={...state.catalog[page.courseKey],...page,key:page.courseKey};
      if(r.phase==='confirm-lesson'){
        const l=page.lessons.find(x=>x.id===r.lessonId);if(!r.ignored.includes(r.lessonId))r.ignored.push(r.lessonId);
        if(l?.videoCompletion==='complete')kyLog(r,'平台完成勾已确认：'+l.title);
        else r.issues.push({courseKey:r.courseKey,lessonId:r.lessonId,noCheck:true,message:kyT('noCheck')});
      }
      if(r.task==='scan'||r.plan?.stage==='scan'){kyNextCourse(state);return;}
      // A checkmark may have appeared since a failed opening. A completed
      // lesson leaves the retry list without inventing a per-video result.
      for(const [key,x] of Object.entries(r.results||{})){
        if(x.courseKey===r.courseKey&&x.status==='deferred'&&
          page.lessons.some(l=>l.id===x.lessonId&&l.videoCompletion==='complete'))delete r.results[key];
      }
      // A delayed checkmark can arrive while other lessons are playing.
      // Revisit only unfinished, readable units once, after the normal pass.
      r.issues=r.issues.filter(issue=>{
        if(!issue.noCheck||issue.courseKey!==r.courseKey)return true;
        const l=page.lessons.find(x=>x.id===issue.lessonId);
        if(l?.videoCompletion==='complete')return false;
        if(issue.readRetry&&l?.expired&&r.skipExpired){
          issue.expired=true;issue.message='已过期，按设置跳过';delete issue.noCheck;delete issue.readRetry;
          return true;
        }
        if(!r.secondPass||r.phase!=='course'||!l?.available||l.expired||l.videoCompletion!=='incomplete')return true;
        const retry=issue.readRetry||Object.values(r.results||{}).some(x=>x.courseKey===r.courseKey&&x.lessonId===l.id&&
          (kyRetryable(x)||kyCanRecheck(r,x)));
        if(!retry)return true;
        r.ignored=r.ignored.filter(id=>id!==l.id);
        return false;
      });
      if(r.plan){
        r.issues=r.issues.filter(x=>{
          if(x.courseKey!==r.courseKey||(!x.expired&&!x.unavailable)||r.ignored.includes(x.lessonId))return true;
          const lesson=page.lessons.find(l=>l.id===x.lessonId);
          return !lesson||lesson.videoCompletion!=='complete'&&(lesson.expired||!lesson.available||lesson.videoCompletion!=='incomplete');
        });
      }
      if(r.skipExpired&&!r.plan){
        for(const x of page.lessons.filter(x=>x.expired&&x.videoCompletion!=='complete'&&!r.ignored.includes(x.id))){
          r.issues.push({courseKey:r.courseKey,lessonId:x.id,expired:true,message:'已过期，按设置跳过'});r.ignored.push(x.id);kyLog(r,'已跳过过期课时：'+x.title);
        }
      }
      const l=r.plan?kyPlanChoose(state,page,now):chooseLesson(page,r);
      if(r.plan&&l===null)return; // Switching courses after pending checks.
      if(!l){
        r.checkListAgain=!r.secondPass&&r.issues.some(x=>x.courseKey===r.courseKey&&x.noCheck);
        if(!r.plan)for(const x of page.lessons.filter(x=>x.videoCompletion!=='complete'&&!r.ignored.includes(x.id))){
          r.issues.push({courseKey:r.courseKey,lessonId:x.id,message:'未开放或状态未知'});r.ignored.push(x.id);
        }
        kyNextCourse(state);return;
      }
      if(r.plan)r.plan.reorders=0;
      r.dueAt=l.dueAt??null;
      r.lessonId=l.id;r.lessonExpired=!!l.expired;r.repeats={};r.noProgress=0;kyLog(r,'准备课时：'+l.title+(l.expired?'（已过期，不保证补成）':''));kyNavigate(state,l.url,'detail');return;
    }
    if(page.kind==='course-detail'){
      if(!['course','confirm-lesson'].includes(r.phase))return;
      if(kyUnattended(r)){
        if(kyPageName()==='course'&&kyWaitForRows(state,now))return;
      }else{
        if(!r.courseDetailAt)r.courseDetailAt=now;
        if(now-r.courseDetailAt<10000){r.lastAlive=now;kySave(state);return;}
      }
      kyCourseIssue(state,'课程课时列表无法读取（可能没有视频课时），已跳过本课程。');return;
    }
    if(page.kind==='detail'){
      if(!['detail','verify'].includes(r.phase))return;
      if(page.lessonId!==r.lessonId)throw new Error('视频课时身份不一致。');
      if(r.phase==='detail'&&kyPastDeadline(r,now)){
        kyIssue(state,'已过期，按设置跳过',{expired:true});return;
      }
      if(!page.units.length||(kyUnattended(r)&&!page.units.some(kyReadableUnit))){
        if(kyUnattended(r)?kyWaitForRows(state,now):now-r.changedAt<15000)return;
        if(r.phase==='verify')kyPending(r);
        if(kyUnattended(r)&&!r.secondPass)kyIssue(state,kyT('listDeferred'),{noCheck:true,readRetry:true});
        else kyIssue(state,kyT('unknown'));
        return;
      }
      delete r.renderWait;
      if(r.phase==='verify'){
        r.saveReturnErrorAt=0;r.saveReturnAttempts=0;
        kyPending(r);r.phase='detail';kyLog(r,kyT('pending')+' · '+r.unitId);
        if(kyReview(state,false))return;
      }
      if(kyPastDeadline(r,now)){kyNavigate(state,KY_COURSE,'confirm-lesson');return;}
      if(r.secondPass){
        for(const u of page.units){
          const x=r.results?.[kyResultKey(r,u.id)];
          if(kyCanRecheck(r,x)&&kyReadableUnit(u)&&page.units.filter(v=>v.id===u.id).length===1){
            x.status=u.percent===100?'done':'incomplete';delete x.readFailed;
            kyTrace('review-recovered',r);
          }
          if((x?.status==='incomplete'||x?.status==='deferred')&&u.percent===100){x.status='done';delete x.message;}
        }
      }
      const remaining=page.units.filter(u=>!r.results?.[kyResultKey(r,u.id)]);
      let unit=remaining.length?chooseUnit(remaining):null;
      if(!unit&&r.secondPass){
        const retry=page.units.filter(u=>{
          const x=r.results?.[kyResultKey(r,u.id)];
          return kyRetryable(x);
        });
        unit=retry.length?chooseUnit(retry):null;
        if(unit){
          const x=r.results[kyResultKey(r,unit.id)];
          const reason=x.status==='deferred'?'retryUnattended':'retryOnce';
          x.retried=true;x.status='retrying';delete x.message;
          kyLog(r,kyT(reason)+' · '+unit.id);
        }
      }
      if(!unit){
        const unreadable=page.units.filter(u=>!/^\d+$/.test(u.id||'')||!Number.isFinite(u.percent));
        if(unreadable.length)kyLog(r,'有 '+unreadable.length+' 个视频单元状态无法解析，按平台可读进度继续。');
        kyNavigate(state,KY_COURSE,'confirm-lesson');return;
      }
      r.repeats[unit.id]=(r.repeats[unit.id]||0)+1;if(r.repeats[unit.id]>64){kyIssue(state,'重复播放达到 64 次上限，平台仍未确认。');return;}
      if(r.unitId!==unit.id)r.noProgress=0;r.unitId=unit.id;r.before=unit;r.phase='opening';r.changedAt=now;
      kyResetAttendance(r);
      kyLog(r,'打开视频单元：'+unit.title+'，进度 '+unit.percent+'%');
      if(kySave(state)&&r.status==='running')kyDispatchOpen(r);
      return;
    }
    if(page.kind==='player'){
      kyAssertPlayer(r,page);
      // 保存点击后仍停在播放页时重试“结束”按钮；确认框已保持安装，通常一次就能过。
      if((r.phase==='verify'&&r.needsSaveRefresh)||r.phase==='blocked-save'){
        if((r.exitClickAttempts||0)>=3&&now-r.exitClickAt>15000)throw new Error(kyT('stuck'));
        if((r.exitClickAttempts||0)<3&&now-(r.exitClickAt||0)>15000){
          r.exitClickAttempts=(r.exitClickAttempts||0)+1;r.exitClickAt=now;
          kyLog(r,kyT('leaving')+'（'+r.exitClickAttempts+'/3）。');kySave(state);
          try{saveAndExit();}catch(e){kyLog(r,'结束按钮仍不可用：'+kyLoc(e.message));kySave(state);}
        }
        return;
      }
      if(page.blockedReason&&['opening','playing'].includes(r.phase)){
        globalThis.__kyQueueController?.stop();
        r.pendingIssue=page.blockedReason;r.phase='blocked-save';r.changedAt=now;r.exitClickAt=now;r.exitClickAttempts=0;
        kyLog(r,kyLoc(page.blockedReason)+' 正常结束后保留未完成状态，继续下一节。');kySave(state);saveAndExit();return;
      }
      if(r.phase==='opening'||(r.phase==='playing'&&globalThis.__kyQueueController?.token!==r.token)){
        r.phase='playing';r.changedAt=now;r.actualRate=null;r.lastMediaTick=null;kyLog(r,r.recovery?kyT('resume.recheck'):r.paused?kyT('mediaPaused'):'等待真实媒体；仅通过正常播放累计时长。');
        if(!kySave(state)||r.status!=='running')return;
        installPlaybackController({token:r.token,unitId:r.unitId,rate:r.rate,paused:!!r.paused||!!r.recovery,replay:r.repeats[r.unitId]>1,
          startedAt:now,canAttach:kyMediaGuard(r),recovering:()=>!!kyLoad().run?.recovery});return;
      }
      if(r.phase==='playing'&&r.recovery){kyResumeAdvance(state,now);return;}
      if(r.phase==='playing'&&!r.paused&&globalThis.__kyQueueController?.syncPaused?.())return;
      if(r.phase==='playing'&&r.paused){
        if(now-(r.lastPersistedHeartbeat||0)>5000){r.lastPersistedHeartbeat=now;kySave(state);}
        return;
      }
      const mediaLimit=kyGrace(120000,240000);
      if(r.phase==='playing'&&now-(r.lastMediaTick||r.changedAt)>mediaLimit){
        // After sleep the queue timer can run before the media timer. Let the
        // actual controller sample the video before deciding it has gone silent.
        const controller=globalThis.__kyQueueController;
        if(controller?.token===r.token&&typeof controller.refreshMedia==='function'){
          controller.refreshMedia();
          const live=kyLoad().run;
          if(!kyOwn(live)||live.token!==r.token||live.status!=='running'||live.phase!=='playing'||
            live.courseKey!==r.courseKey||live.lessonId!==r.lessonId||live.unitId!==r.unitId||
            live.paused||live.waitingAt||kyStopRequested(live)||live.lastMediaTick!==r.lastMediaTick)return;
        }
        const played=Number.isFinite(r.mediaTime)&&r.mediaTime>=5;
        r.phase='attendance-wait';r.mediaEnded=false;r.changedAt=now;
        r.attendanceWaitStartedAt=now;r.attendanceLastProgressAt=now;
        r.attendanceWaitBudgetMs=0;
        if(!played)r.unitGaveUp=true;
        kyLog(r,played?'媒体长时间没有进度，转入出勤等待。':'媒体长时间没有进度且未有效播放；保持页面打开，等待平台出勤累计。');kySave(state);
        globalThis.__kyQueueController?.stop();
        kyPollAttendance(state,r,true);
      }
      if(['playing','attendance-wait'].includes(r.phase))kyPollAttendance(state,r);
    }
    if(now-(r.lastPersistedHeartbeat||0)>5000){r.lastPersistedHeartbeat=now;kySave(state);}
  }catch(e){kyFail(state,e);}finally{kyBusy=false;}
}
function kyStart(task='play'){
  const state=kyLoad();
  if(['running','stopping'].includes(state.run?.status)){
    kyObserve(state.run,300000);
    throw new Error('已有队列在运行，请先停止。');
  }
  if(state.run?.interrupted&&state.run.status==='error')throw new Error(kyT('checkWorker'));
  const prefs=kyPrefs(),page=readLmsPage();
  if(page.kind==='player')throw new Error('请先正常结束当前学习，再回课程首页或门户首页启动队列。');
  // 当前课程模式必须有课程页身份；全局模式可以从门户首页开始。
  if(prefs.mode==='current'&&!page.courseKey)throw new Error('当前课程模式需要先打开课程首页；在门户首页请切换到全局课程。');
  const key=page.courseKey;
  if(key)assertCourseScope(key,{...prefs,currentCourseKey:key});
  const initialHome=prefs.mode==='global';kySelected=initialHome?null:key;
  const token=crypto.randomUUID();
  state.run={token,startedAt:Date.now(),status:'running',task,mode:prefs.mode,rate:parseRate(prefs.rate),skipExpired:true,currentCourseKey:key,courseKey:key,courseKeys:key?[key]:[],courseIndex:0,ignored:[],issues:[],logs:[],phase:initialHome?'home-initial':'course',changedAt:Date.now(),lastAlive:Date.now()};
  if(initialHome)state.run.plan={stage:'scan',rows:[]};
  if(task==='play')state.run.resumePolicy=kyResumePolicy(prefs);
  state.run.unattended=task==='play'&&prefs.unattended!==false;
  GM_setValue(KY_CONFIRM,task==='play'&&kyOptIn?token:'');if(task==='play')kyOptIn=false;
  kyResetAttendance(state.run);
  kyLog(state.run,'正式模式，按所选范围运行。');kySave(state,{starting:true});
  const url=(initialHome?KY_HOME:KY_COURSE)+'#kyq-worker='+token;
  kyChild=null;kyChildToken=token;
  try{kyChild=GM_openInTab(url,{active:true,setParent:true});}
  catch{kyTrace('open-failed',state.run);}
  if(!kyChild){state.run.status='error';kyLog(state.run,'油猴没有返回工作窗口句柄。');kySave(state);return;}
  // Retain only the manager role across a reload. This never confers worker ownership.
  if(task==='play'){
    try{GM_saveTab({...kyTab,kyManagerToken:token});}catch{}
    kySyncWake();
  }
  kyChild.onclose=()=>{const s=kyLoad();if(s.run?.token===token&&['running','stopping'].includes(s.run.status)){s.run.status=s.run.status==='stopping'?'stopped':'error';kyLog(s.run,'工作窗口关闭；最后一次保存需以平台为准。');kySave(s);}};
}
function kyScan(){
  const prefs=kyPrefs(),page=readLmsPage();
  if(prefs.mode==='global'||page.kind==='home'){kyStart('scan');return;}
  const state=kyLoad();if(state.run?.status==='running')throw new Error('请先停止队列。');
  if(page.kind!=='course-list')throw new Error('请在课程首页完整课时列表读取，或切换到全局课程。');
  kySelected=page.courseKey;state.catalog[page.courseKey]={...state.catalog[page.courseKey],...page,key:page.courseKey};kySave(state);
}
function kyStop(){
  const state=kyLoad(),r=state.run;if(!r||r.status!=='running')return;
  GM_setValue(KY_STOP,{token:r.token,at:Date.now()});
  // The worker may already have acted on the request before this tab resumes.
  const live=kyLoad();
  if(live.run?.token!==r.token||!kyActive(live.run))return;
  if(live.run.status==='running'){
    kyApplyStop(live);kyLog(live.run,'正在停止并尝试平台保存；未确认的进度不会标为完成。');kySave(live);
  }
  if(kyOwn(r))kyAdvance();
  setTimeout(()=>{const s=kyLoad();if(s.run?.token===r.token&&!s.run.waitingAt&&Date.now()-s.run.stopAt>=60000&&s.run.status==='stopping'){s.run.status='stopped';kyLog(s.run,'停止等待已超时，保存结果未确认。');kySave(s);kyChild?.close();}},60000);
}
// 网络卡住时“停止并保存”可能一直等不到平台响应；强制重置只放弃本地队列，
// 不写任何进度，由用户关闭可能仍在播放的工作窗口。
function kyForceReset(){
  const state=kyLoad(),r=state.run;
  if(!r||!['running','stopping','error'].includes(r.status))return;
  r.status='stopped';r.interrupted=false;r.phase='reset';r.lastAlive=Date.now();
  r.needsSaveRefresh=false;r.attendanceExitStarted=false;r.verifyErrorAt=0;
  kyLog(r,'已强制重置：不再尝试保存，平台已记录的进度不受影响；若工作窗口仍在，请手动关闭。');
  kySave(state);
  globalThis.__kyQueueController?.stop();
  if(kyOwn(r))window.close();
  else{try{kyChild?.close();}catch(e){}kyChild=null;}
}
