// ==UserScript==
// @name         庆南 e-Class 学习队列
// @name:zh-CN   庆南大学 e-Class 学习队列
// @name:en      Kyungnam University e-Class Study Queue
// @name:ko      경남대학교 e-Class 학습 대기열
// @namespace    local.kyungnam.studyqueue
// @author       ak47k98
// @homepageURL  https://github.com/ak47k98/kyungnam-eclass-study-queue
// @supportURL   https://github.com/ak47k98/kyungnam-eclass-study-queue/issues
// @version      0.4.19
// @description  仅播放未完成视频；当前/全局课程切换；界面支持中文/English/한국어；异常时尽量保存并继续，倍速不保证缩短平台认可时长。
// @description:zh-CN 管理庆南大学 e-Class 未完成视频，按顺序自动播放，翻译课程和小节标题并核对学习进度。
// @description:en Queue and automatically play unfinished Kyungnam University e-Class videos, translate course and lesson titles, and review progress.
// @description:ko 경남대학교 e-Class 미완료 강의를 순서대로 자동 재생하고 강좌 및 차시 제목을 번역하며 학습 진도를 확인합니다.
// @match        https://cyber.kyungnam.ac.kr/ilos/*
// @run-at       document-end
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addValueChangeListener
// @grant        GM_getTab
// @grant        GM_saveTab
// @grant        GM_openInTab
// @grant        unsafeWindow
// @grant        window.close
// ==/UserScript==

(function(){
'use strict';
// Pure queue logic. Browser extraction and playback are separate adapters.
function assertCourseScope(courseKey, { mode, currentCourseKey }) {
  if (!courseKey || !['current', 'global'].includes(mode)) {
    throw new Error('课程身份或运行范围无法确认，已停止。');
  }
  if (mode === 'current' && courseKey !== currentCourseKey) {
    throw new Error('课程已切换，已停止当前队列。');
  }
  return true;
}

function makeQueue(lessons, { criterion, courseKey, ...scope }) {
  assertCourseScope(courseKey, scope);
  if (!['attendance', 'video'].includes(criterion)) {
    throw new Error('请先选择完成标准。');
  }
  const seen = new Set();
  return lessons.filter(lesson => {
    if (lesson.courseKey !== courseKey) throw new Error('课时所属课程不一致。');
    if (!lesson.id) throw new Error('课时身份缺失。');
    if (seen.has(lesson.id)) return false;
    seen.add(lesson.id);
    // An unread badge, deadline or elapsed time is not proof of incompletion.
    // Unknown and unavailable items must remain visible but cannot run.
    if (lesson.available !== true) return false;
    return criterion === 'attendance'
      ? lesson.attendance === 'absent' || lesson.attendance === 'partial'
      : lesson.videoCompletion === 'incomplete';
  });
}

function parseRate(input) {
  const rate = Number(input);
  if (!Number.isFinite(rate) || rate < 1 || rate > 16) {
    throw new Error('倍速必须在 1–16 之间。');
  }
  return rate;
}

function rateStatus({ requested, observed = null, credit = 'unknown' }) {
  const rate = parseRate(requested);
  if (!['unknown', 'supported', 'unsupported'].includes(credit)) {
    throw new Error('无效的平台进度验证状态。');
  }
  return {
    requested: rate,
    observed,
    playbackApplied: observed === rate,
    credit,
    // Setting playbackRate proves only the media speed, not server credit.
    verified: observed === rate && credit === 'supported',
  };
}


// This function is serialized by scripting.executeScript. Keep it self contained.
// It reads DOM only: no fetch, navigation, playback or progress writes.
function readLmsPage() {
  const text = node => {
    if (!node) return '';
    const walk = el => Array.from(el.childNodes).map(child => {
      if (child.nodeType === 3) return child.textContent;
      if (child.nodeType !== 1 || child.matches('.immersive-translate-target-wrapper, [data-immersive-translate-translation-element-mark]')) return '';
      return walk(child);
    }).join(' ');
    return walk(node).replace(/\s+/g, ' ').trim();
  };
  if (location.origin !== 'https://cyber.kyungnam.ac.kr') throw new Error('仅支持庆南 e-Class。');
  if (location.pathname === '/ilos/main/main_form.acl') {
    return { kind: 'home', courses: Array.from(document.querySelectorAll('a.sub_open[kj]')).map(a => ({
      key: a.getAttribute('kj'), title: text(a.querySelector('.card_title')),
      section: text(a.querySelector('.card_info')), allowed: true,
    })) };
  }
  // The browser's read-only inspection API masks hidden input values. The page
  // also embeds its current course key in request definitions. Cross-check all
  // available DOM evidence; conflicting keys stop extraction.
  const inputKeys = Array.from(document.querySelectorAll('input[id="KJ_KEY"]')).map(e => e.value).filter(v => v && v !== '<redacted>');
  const embeddedKeys = Array.from(document.scripts).filter(s => !s.src).flatMap(s => [...s.textContent.matchAll(/(?:ky|kj)\s*:\s*["']([AN]\d{4}[A-Z0-9]+)["']/g)].map(m => m[1]));
  const keys = [...new Set([...inputKeys, ...embeddedKeys])];
  if (keys.length !== 1) throw new Error('无法唯一确认当前课程身份，请回到课程首页。');
  const courseKey = keys[0];
  if (location.pathname.endsWith('/online_learning_form.acl')) {
    const cover = document.querySelector('#online_content_viewer_cover');
    const visible = node => {
      if (!node || !node.getClientRects().length) return false;
      for (let el = node; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (el.hidden || style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility)) return false;
      }
      return true;
    };
    // This message remains in the DOM even when a playable video is shown.
    // Only a visible restriction cover can block playback.
    const blockedReason = visible(cover) && text(cover).includes('학습 기간이 아닙니다.') ? '平台提示不在学习期间，无法播放此课时。' : null;
    // The frame can still be blank during initialization. Compare only
    // concrete same-origin lesson and unit numbers, never retain a frame URL.
    const lessons=new Set(),units=new Set();
    const identify=raw=>{
      if(!raw)return;
      let url;
      try{url=new URL(raw,location.origin);}catch{return;}
      if(url.origin!==location.origin||!/^\/ilos\/cls\/st\/online\/online_(?:learning|view_check)\.acl$/.test(url.pathname))return;
      for(const [name,value] of url.searchParams){
        if(!/^\d+$/.test(value))continue;
        if(name.toLowerCase()==='lecture_weeks')lessons.add(value);
        if(name.toLowerCase()==='link_seq')units.add(value);
      }
    };
    identify(document.querySelector('iframe#accessone_iframe')?.getAttribute?.('src'));
    try{identify(document.querySelector('#contentViewer')?.contentWindow?.location?.href);}catch{}
    return {kind:'player',courseKey,blockedReason,lessonId:[...lessons][0],unitId:[...units][0],
      identityConflict:lessons.size>1||units.size>1};
  }
  if (location.pathname.endsWith('/activity_form.acl') && new URL(location.href).searchParams.get('m') === 'lecture_weeks') {
    const seconds = str => { const p = str.match(/\d+(?::\d+){1,2}/)?.[0].split(':').map(Number); return p ? p.reduce((s,n)=>s*60+n,0) : null; };
    const units = Array.from(document.querySelectorAll('button.online_contents_wrap')).map(button => {
      const badges = Array.from(button.querySelectorAll('.online_contents_badge')).map(text);
      const percentText = text(button.querySelector('.percent'));
      return {id:button.getAttribute('onclick')?.match(/learningGo\(\s*'?([0-9]+)'?\s*\)/)?.[1], title:text(button.querySelector('.video_title')), percent:/^\d+(?:\.\d+)?%$/.test(percentText)?Number(percentText.slice(0,-1)):null,
        studiedSeconds:seconds(badges.find(x=>x.startsWith('학습시간'))||''), requiredSeconds:seconds(badges.find(x=>x.startsWith('출석인정'))||'')};
    });
    return {kind:'detail',courseKey,lessonId:new URL(location.href).searchParams.get('n'),units,notice:Array.from(document.querySelectorAll('article li')).slice(0,3).map(text)};
  }
  const links = Array.from(document.querySelectorAll('a.week_activity_lecture_weeks'));
  if (!links.length) return { kind: 'course-detail', courseKey, lessons: [], message: '请停留在课程首页的完整课时列表，随后重新读取。' };
  const ids = new Set();
  const lessons = links.map(a => {
    const u = new URL(a.href, location.href);
    const id = u.searchParams.get('n');
    if (u.origin !== location.origin || u.pathname !== '/ilos/cls/st/activity/activity_form.acl' || u.searchParams.get('m') !== 'lecture_weeks' || !/^\d+$/.test(id || '')) throw new Error('课时链接格式发生变化，停止读取。');
    if (ids.has(id)) throw new Error('课时列表出现重复标识，停止读取。');
    ids.add(id);
    const info = Array.from(a.querySelectorAll('.activity_info')).map(row => ({ label: text(row.querySelector('.activity_info_title')), value: text(row.querySelector('.activity_info_text')) }));
    const value = label => info.find(x => x.label === label)?.value || '';
    const start = value('시작');
    const hasTitle = !!a.querySelector('.activity_title');
    return {
      id, courseKey, title: text(a.querySelector('.activity_title')), url: u.href,
      week: Number(a.closest('.week_list_container')?.id.match(/_(\d+)$/)?.[1]) || null,
      position: value('출석'), duration: value('학습시간'), deadline: value('마감'),
      expired: value('마감').includes('만료됨'),
      available: !a.matches('.disabled, [aria-disabled="true"]') && (!start || start === '시작됨'),
      videoCompletion: a.querySelector('.submit_check') ? 'complete' : hasTitle && a.querySelector('.activity_info') ? 'incomplete' : 'unknown',
      attendance: 'unknown',
    };
  });
  return { kind: 'course-list', courseKey, title: text(document.querySelector('a.lecture_name')), lessons, scannedAt: new Date().toISOString() };
}


function chooseLesson(page,run){
  assertCourseScope(page.courseKey,{mode:run.mode,currentCourseKey:run.currentCourseKey});
  if(page.courseKey!==run.courseKey)throw new Error('共享登录会话切换到了其他课程，已停止。');
  const ignored=new Set(run.ignored||[]);
  return makeQueue(page.lessons,{criterion:'video',courseKey:run.courseKey,currentCourseKey:run.currentCourseKey,mode:run.mode}).find(l=>!ignored.has(l.id)&&(!run.skipExpired||!l.expired))||null;
}
// 完成导向：只要求能确认“这是哪个单元、进度是多少”。出勤时间徽章缺失
// 不再阻塞整个课时；无法解析的单元跳过，其余单元照常播放。
const kyReadableUnit=u=>/^\d+$/.test(u.id||'')&&Number.isFinite(u.percent)&&u.percent>=0&&u.percent<=100;
function chooseUnit(units){
  if(!units.length)throw new Error('视频单元列表尚未加载。');
  return units.find(u=>kyReadableUnit(u)&&u.percent<100)||null;
}
// 缺少保存前快照或保存后徽章时不猜测“完成”；把缺失字段当作“无法核实”，
// 而不是当作 0 参与比较（旧逻辑会误报“进度倒退”）。
function verifyUnit(before,after,noProgress=0){
  if(!before)throw new Error('缺少保存前的单元快照。');
  if(!after||before.id!==after.id||!Number.isFinite(after.percent))throw new Error('无法核实平台保存结果。');
  const beforePercent=Number.isFinite(before.percent)?before.percent:0;
  const hasStudied=Number.isFinite(after.studiedSeconds)&&Number.isFinite(before.studiedSeconds);
  if(after.percent<beforePercent||(hasStudied&&after.studiedSeconds<before.studiedSeconds-2))throw new Error('平台返回的学习进度倒退。');
  const increased=after.percent>beforePercent||(hasStudied&&after.studiedSeconds>before.studiedSeconds);
  const count=increased?0:noProgress+1;
  return {complete:after.percent>=100,noProgress:count,stalled:count>=3};
}


// Use site controls and real HTML media only; never write progress endpoints.
const normalizeConfirm=message=>String(message).replace(/\u00a0/g,' ').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();
const pageWindowRef=()=>typeof unsafeWindow!=='undefined'?unsafeWindow:window;
// 平台的确认框可能在异步请求之后才弹；补丁必须在点击后继续存活一小段时间。
// 只自动接受已知的提示，其余（认证、其他设备）原样交给页面自己的 confirm。
const kyConfirmPolicies=[];
function kyArmConfirm(match,ttl=30000){
  kyConfirmPolicies.push({until:Date.now()+ttl,match});
}
function clickCourseCard(key) {
  const a=Array.from(document.querySelectorAll('a.sub_open[kj]')).find(e=>e.getAttribute('kj')===key);
  if(!a)throw new Error('首页没有找到课程入口。');a.click();return true;
}
function clickVideoUnit(id,allowExpired=false) {
  const wanted=String(id);
  const matches=Array.from(document.querySelectorAll('button.online_contents_wrap')).filter(b=>{
    const m=(b.getAttribute('onclick')||'').match(/learningGo\(\s*'?([0-9]+)'?\s*\)/);
    return m&&m[1]===wanted;
  });
  if(!matches.length)throw new Error('未找到指定的视频单元。');
  const target=matches.find(b=>b.getClientRects&&b.getClientRects().length)||matches[0];
  if(allowExpired)kyArmConfirm(text=>text.includes('출석인정기간이 지나')&&text.includes('그래도 학습'));
  target.click();return true;
}
// Accept only the normal, known save-and-exit prompt. All authentication and
// other-device dialogs remain unchanged. Called in MAIN world for this click.
function saveAndExit() {
  const candidates=Array.from(document.querySelectorAll('button,a,input[type="button"]')).filter(e=>/exitLearning\s*\(\s*\)/.test(e.getAttribute('onclick')||''));
  const target=candidates.find(e=>e.getClientRects&&e.getClientRects().length)||candidates[0];
  kyArmConfirm(text=>text.includes('학습시간이 출석인정시간보다 적습니다')&&text.includes('나가시겠습니까'));
  if(target){target.click();return true;}
  // 选择器失效时退回调用平台自己的退出函数，避免整个队列停在这一步。
  const page=pageWindowRef();
  if(typeof page.exitLearning==='function'){page.exitLearning();return true;}
  throw new Error('未找到平台出勤／结束按钮。');
}
function installPlaybackController(config) {
  if(globalThis.__kyQueueController?.token===config.token)return {installed:true};
  globalThis.__kyQueueController?.stop();
  let timer,video,stopped=false,lastTime=-1,lastMove=Date.now(),lastSentAt=0,rateWrites=0,ready=false,busy=false,loadRetries=0,stallNudges=0,stallRetries=0,loadStarted=config.startedAt,reloadingDocument=null;
  const idleLimit=()=>(typeof document!=='undefined'&&document.visibilityState==='hidden')?90000:45000;
  const send=(type,extra={})=>kyMedia({type,token:config.token,unitId:config.unitId,...extra});
  let paused=!!config.paused,buffering=false,lastEvent='init',resumeAttempt=null;
  // A video can stay connected to its old document after an iframe navigates.
  // Recheck the frame chain before using events, promises or state from it.
  const mediaDocuments=[];
  const currentMedia=source=>{
    if(stopped||!source?.isConnected||source!==video)return false;
    let doc=document;
    try{
      for(const expected of mediaDocuments){
        doc=doc.querySelector('#contentViewer')?.contentDocument;
        if(doc!==expected)return false;
      }
      return true;
    }catch{return false;}
  };
  const secondsSince=at=>Math.max(0,Math.floor((Date.now()-at)/1000));
  const position=()=>Number.isFinite(video?.currentTime)?video.currentTime:null;
  const diagnostics=()=>{
    const isEnded=!!video?.ended,isPaused=!!video?.paused||paused;
    return {
      paused:isPaused,ended:isEnded,seeking:!!video?.seeking,readyState:video?.readyState??null,errorCode:video?.error?.code??null,
      lastEvent,visibility:document.visibilityState||'visible',
      stalledSeconds:isPaused?0:secondsSince(video?lastMove:loadStarted),thresholdSeconds:idleLimit()/1000,
      mediaTime:position(),duration:Number.isFinite(video?.duration)?video.duration:null,
      actualRate:video?.playbackRate??null,
      mediaState:isEnded?'ended':video?.error?'error':isPaused?'paused':buffering||!video||video.readyState<3?'buffering':'playing'
    };
  };
  const report=(type,extra={})=>{
    if(stopped)return;
    lastSentAt=Date.now();
    send(type,{...diagnostics(),...extra});
  };
  const resetClock=()=>{
    lastTime=position()??-1;
    lastMove=Date.now();
    if(video?.readyState<1)loadStarted=lastMove;
  };
  const syncPause=()=>{
    const changed=paused!==video.paused;
    paused=video.paused;
    if(changed||paused){buffering=false;resetClock();}
    return changed;
  };
  const onMediaState=event=>{
    if(!currentMedia(event.target)||video.error)return;
    if(video.ended){ended();return;}
    lastEvent=event.type;
    syncPause();
    if(event.type==='playing'){buffering=false;resetClock();}
    if(!paused&&['waiting','stalled'].includes(event.type))buffering=true;
    report('MEDIA_TICK');
  };
  const onProgress=event=>{
    if(!currentMedia(event.target)||video.error)return;
    if(video.ended){ended();return;}
    const changed=syncPause();
    if(!paused&&position()!==null&&video.currentTime>lastTime+.05){
      lastEvent='timeupdate';buffering=false;resetClock();
    }
    if(changed||Date.now()-lastSentAt>5000)report('MEDIA_TICK');
  };
  const stateEvents=['pause','playing','waiting','stalled'];
  const unhook=target=>{
    if(!target)return;
    resumeAttempt=null;
    for(const event of stateEvents)target.removeEventListener(event,onMediaState);
    target.removeEventListener('ended',ended);target.removeEventListener('error',mediaError);
    target.removeEventListener('timeupdate',onProgress);target.removeEventListener('loadedmetadata',resetPosition);
    target.pause();
  };
  const cleanup=()=>{if(stopped)return;stopped=true;clearInterval(timer);unhook(video);};
  const resetPosition=event=>{if(currentMedia(event?.target??video)&&!paused&&Number.isFinite(video.duration)&&(config.replay||video.ended||video.currentTime>=video.duration-.25))video.currentTime=0;};
  const recover=(kind,details)=>{
    const frame=document.querySelector('#contentViewer');
    if(kind==='stall'?stallRetries>=1:loadRetries>=2)return false;
    if(!frame?.contentWindow)return false;
    if(kind==='stall')stallRetries++;else loadRetries++;
    unhook(video);video=null;ready=false;rateWrites=0;lastTime=-1;lastSentAt=0;loadStarted=lastMove=Date.now();
    // Keep the failed element's diagnostics, including its clock and error code.
    try{reloadingDocument=frame.contentDocument;frame.contentWindow.location.reload();}catch{return false;}
    report('MEDIA_RETRY',{...details,message:kind==='stall'?'媒体停滞，正在重新加载原播放器一次。':'媒体加载失败，正在重新加载原播放器重试。'});
    return true;
  };
  const requestPlay=source=>{
    try{Promise.resolve(source.play()).catch(error=>failed(error,source));}
    catch(error){failed(error,source);}
  };
  const nudge=(details,interrupted=false)=>{
    if(!video||video.paused||stopped||stallNudges>=1)return false;
    stallNudges++;
    report('MEDIA_RETRY',{...details,message:interrupted?'播放中断，正在重试。':'媒体 '+details.stalledSeconds+' 秒没有推进，正在先重试播放。'});
    resetClock();
    requestPlay(video);
    return true;
  };
  const failed=(error,source)=>{
    if(stopped||(source&&!currentMedia(source)))return;
    // During a userscript pause, a failing source must not enter the normal
    // load-error path, which can replace the frame and leave the lesson.
    // Keep polling the same player so a repaired source or a manual Play
    // still works. An explicit Stop can always use the platform's exit.
    if(error.mediaLoad&&config.recovering&&(paused||config.recovering())){
      lastEvent='error';paused=true;buffering=false;resetClock();
      report('MEDIA_TICK',{paused:true,mediaState:'error'});return;
    }
    // A pause can reject an outstanding play() promise before the pause event.
    if(source&&error.name==='AbortError'&&source.paused&&!source.error){
      if(source.ended){ended();return;}
      lastEvent='AbortError';syncPause();report('MEDIA_TICK');return;
    }
    const details=diagnostics();
    if(error.mediaStall)details.mediaState='buffering';
    if(error.name==='NotAllowedError'){
      report('MEDIA_ERROR',{mediaState:'error',message:'浏览器阻止自动播放，请手动开始后重新运行。',fatal:true});cleanup();return;
    }
    if(error.name==='AbortError'&&source){
      if(nudge(details,true)||recover('stall',details))return;
    }
    if(error.mediaStall&&nudge(details))return;
    if(error.name==='NotSupportedError'||error.mediaLoad||error.mediaStall){
      if(recover(error.mediaStall?'stall':'load',details))return;
    }
    report('MEDIA_ERROR',{...details,mediaState:'error',message:error.message});cleanup();
  };
  const ended=event=>{
    if(!currentMedia(event?.target??video))return;
    lastEvent='ended';report('MEDIA_ENDED',{ended:true,mediaState:'ended'});cleanup();
  };
  const mediaError=event=>{
    if(!currentMedia(event.target))return;
    lastEvent='error';
    failed(Object.assign(new Error('播放器报告媒体错误；重试后仍无法加载。'),{mediaLoad:true}),event?.target);
  };
  const locate=doc=>{
    // Navigation is asynchronous: the failed old document can remain attached
    // for several ticks. Wait for its replacement before judging the retry.
    if(doc===reloadingDocument)return null;
    const player=doc.querySelector('#test_player');
    if(player){
      if(player.classList.contains('vjs-error'))throw Object.assign(new Error('原播放器报告媒体加载错误；重试后仍无法加载。'),{mediaLoad:true});
      const media=player.querySelector('video.vjs-tech');
      if(!player.classList.contains('vjs-controls-enabled')||!media?.isConnected)return null;
      return media;
    }
    const all=Array.from(doc.querySelectorAll('video')).filter(v=>v.isConnected);
    if(all.length===1)return all[0];if(all.length>1)throw new Error('播放器存在多个媒体元素。');
    const frame=doc.querySelector('#contentViewer');
    if(frame){
      let inner;
      try{inner=frame.contentDocument;}catch{throw new Error('播放器跨域，当前权限无法控制。');}
      if(inner){mediaDocuments.push(inner);return locate(inner);}
    }
    return null;
  };
  const tick=()=>{
    if(stopped||busy)return;busy=true;
    try{
      if(video&&!currentMedia(video)){
        unhook(video);video=null;ready=false;rateWrites=0;lastTime=-1;lastSentAt=0;loadStarted=lastMove=Date.now();
        lastEvent='waiting';report('MEDIA_TICK');
      }
      if(!video){
        mediaDocuments.length=0;
        const candidate=locate(document);
        // An iframe can change between the queue and media timers. Validate
        // the current target before touching the replacement element.
        if(candidate&&config.canAttach&&!config.canAttach())return;
        video=candidate;
        if(!video){
          if(paused){report('MEDIA_TICK');return;}
          if(Date.now()-loadStarted>idleLimit())throw Object.assign(new Error(secondsSince(loadStarted)+' 秒内未加载媒体。'),{mediaLoad:true});
          return;
        }
        lastEvent='attached';buffering=false;
        for(const event of stateEvents)video.addEventListener(event,onMediaState);
        video.addEventListener('ended',ended);video.addEventListener('error',mediaError);video.addEventListener('timeupdate',onProgress);
      }
      if(video.error){lastEvent='error';throw Object.assign(new Error('视频源加载失败；重试后仍无法加载。'),{mediaLoad:true});}
      if(!ready){
        video.muted=true;video.defaultPlaybackRate=config.rate;video.playbackRate=config.rate;rateWrites++;
        if(video.readyState>=1)resetPosition();else video.addEventListener('loadedmetadata',resetPosition,{once:true});
        ready=true;lastMove=Date.now();
        // A replaced player inherits a paused session until playback resumes.
        if(config.recovering?.())paused=true;
        if(!paused)requestPlay(video);
        else if(!video.paused)video.pause();
      }
      if(!video||stopped)return;
      if(video.ended){ended();return;}
      // Poll too: a suspended tab may miss the event. Pauses never consume the stall budget.
      const changed=syncPause();
      if(paused){report('MEDIA_TICK');return;}
      // A pending resume owns its own retry budget. Never let a delayed
      // stall timer issue an extra play() or reload the paused frame.
      if(config.recovering?.()){
        if(video.currentTime>lastTime+.05){lastEvent='timeupdate';buffering=false;resetClock();}
        report('MEDIA_TICK');return;
      }
      if(video.readyState<1){
        if(Date.now()-loadStarted>idleLimit())throw Object.assign(new Error('视频元数据加载超时。'),{mediaLoad:true});
        if(changed)report('MEDIA_TICK');
        return;
      }
      if(video.playbackRate!==config.rate){
        if(rateWrites>=2){
          // 平台拒绝期望倍速时不再把整个队列停掉：采纳平台速度继续播放，
          // 完成课程优先；界面会显示实际速度。
          const platformRate=video.playbackRate;
          config.rate=Number.isFinite(platformRate)&&platformRate>0?platformRate:config.rate;
          rateWrites=0;
          report('MEDIA_RETRY',{message:'平台重置了播放速度，已按实际速度 '+config.rate+'× 继续，优先完成课程。'});
        }else{video.playbackRate=config.rate;rateWrites++;}
      }
      if(video.currentTime>lastTime+.05){lastTime=video.currentTime;lastMove=Date.now();buffering=false;}
      if(Date.now()-lastMove>idleLimit())throw Object.assign(new Error('媒体 '+secondsSince(lastMove)+' 秒没有推进。'),{mediaStall:true});
      report('MEDIA_TICK');
    }catch(error){failed(error);}
    finally{busy=false;}
  };
  // After a suspended tab wakes, the queue timer can precede both the pause
  // event and this controller's next tick. Check the element before acting.
  const syncPaused=()=>{
    if(!currentMedia(video)||video.error||video.ended||!video.paused)return false;
    syncPause();report('MEDIA_TICK');return true;
  };
  // Keep the element reference inside this controller. The shared queue
  // contains only the attempt ID and media time, never a DOM node or URL.
  const samplePause=()=>{
    if(!ready||!currentMedia(video)||video.ended||video.error||video.seeking||
       position()===null||config.canAttach&&!config.canAttach())return null;
    const target=video,at=position();
    return {paused:target.paused,at,resume(id,allowed,rejected){
      if(!currentMedia(target)||target.error||target.ended||target.seeking||!target.paused||
        position()!==at||(config.canAttach&&!config.canAttach())||!allowed())return false;
      const request=resumeAttempt={id,target,at};
      const fail=err=>{
        if(request===resumeAttempt&&currentMedia(target)&&target.paused&&!target.ended)
          rejected(err?.name||'Error');
      };
      try{Promise.resolve(target.play()).catch(fail);}catch(error){fail(error);}
      return true;
    }};
  };
  const cancelStuck=id=>{
    const request=resumeAttempt;
    if(!request||request.id!==id||!currentMedia(request.target)||video.error||video.ended||
      video.seeking||position()===null||position()>request.at+.1||config.canAttach&&!config.canAttach())return;
    resumeAttempt=null;
    if(!video.paused)video.pause();
    syncPause();report('MEDIA_TICK');
  };
  globalThis.__kyQueueController={token:config.token,stop:cleanup,syncPaused,refreshMedia:tick,samplePause,cancelStuck};
  timer=setInterval(tick,2000);tick();return {installed:true};
}


const KY_VERSION="0.4.19";

const KY_HTML="\n  <aside class=\"sidebar\"><a class=\"brand\" href=\"dashboard.html\"><span class=\"brand-icon\">e</span><span data-ky=\"brand\"></span></a><span class=\"university\">KYUNGNAM UNIVERSITY</span><nav><button type=\"button\" class=\"nav-active\" id=\"nav-queue\" aria-pressed=\"true\"><span class=\"nav-icon\">▤</span><span data-ky=\"nav\"></span></button><button type=\"button\" id=\"nav-help\" aria-pressed=\"false\"><span class=\"nav-icon\">?</span><span data-ky=\"nav.help\"></span></button></nav><div class=\"sidebar-footer\"><span class=\"dot\"></span><span id=\"sidebar-footer-text\" data-ky=\"sidebar.normal\"></span></div></aside>\n  <main>\n    <div id=\"view-queue\">\n    <header><div><p class=\"eyebrow\">E-CLASS / LEARNING QUEUE</p><h1 data-ky=\"hero.title\"></h1><p class=\"subtitle\" data-ky=\"hero.subtitle\"></p></div><span class=\"chip\" id=\"source\">待连接</span></header>\n    <div class=\"notice\" role=\"status\" id=\"message\"></div>\n    <section class=\"connection\"><span data-ky=\"connection.note\"></span><div class=\"lang-switch\" role=\"group\" aria-label=\"语言\"><button type=\"button\" id=\"lang-zh\">中文</button><button type=\"button\" id=\"lang-en\">English</button><button type=\"button\" id=\"lang-ko\">한국어</button></div><label class=\"theme-picker\"><span data-ky=\"theme.label\"></span><select id=\"ky-theme\"><option value=\"system\" data-ky=\"theme.system\"></option><option value=\"light\" data-ky=\"theme.light\"></option><option value=\"dark\" data-ky=\"theme.dark\"></option></select></label></section>\n    <section class=\"controls\" aria-label=\"运行设置\">\n      <div><span class=\"label\" data-ky=\"scope.label\"></span><div class=\"segments\" role=\"group\" aria-label=\"运行范围\"><button class=\"selected\" id=\"current\" aria-pressed=\"true\" data-ky=\"scope.current\"></button><button id=\"global\" aria-pressed=\"false\" data-ky=\"scope.global\"></button></div><p id=\"scope-note\"></p></div>\n      <div class=\"rate\"><div class=\"label\"><label for=\"rate\" data-ky=\"rate.label\"></label><output id=\"rate-label\" for=\"rate\" aria-label=\"已选择的期望倍速\">1×</output></div><input type=\"range\" id=\"rate\" min=\"1\" max=\"16\" step=\"1\" value=\"1\"><span class=\"rate-ticks\"><span>1×</span><span>8×</span><span>16×</span></span></div>\n      <div class=\"actions\"><button id=\"scan\" class=\"secondary\" data-ky=\"action.scan\"></button><button id=\"start\" disabled class=\"primary\" data-ky=\"action.start\"></button><button id=\"stop\" disabled class=\"secondary\" data-ky=\"action.stop\"></button><button id=\"reset\" disabled class=\"secondary\" data-ky=\"action.reset\"></button></div>\n    </section>\n    <section class=\"stats\" aria-label=\"课程概况\"><div><span data-ky=\"stats.total\"></span><strong id=\"total\">—</strong></div><div><span data-ky=\"stats.completed\"></span><strong id=\"completed\">—</strong></div><div><span data-ky=\"stats.pending\"></span><strong id=\"pending\">—</strong></div><div><span data-ky=\"stats.actual\"></span><strong id=\"actual-rate\" class=\"unverified\">尚未播放</strong></div></section>\n    <section id=\"catalog\" class=\"catalog\" aria-label=\"课程完成概况\"></section>\n    <section class=\"course-panel\"><div class=\"course-heading\"><div><span id=\"course-badge\" class=\"chip subtle\">—</span><h2 id=\"course-title\">等待读取课程</h2><p data-ky=\"course.standard\"></p></div><span id=\"queue-count\" class=\"queue-count\"></span></div><div id=\"lessons\" aria-live=\"polite\"></div><div id=\"empty\" hidden data-ky=\"course.empty\">该课程没有可播放的未完成课时。请核对未开放或未知状态。</div></section>\n    <section class=\"run-panel\"><h2 data-ky=\"run.title\"></h2><p id=\"run-status\"></p><ol id=\"run-log\"></ol></section>\n    <footer data-ky=\"footer\"></footer>\n    </div>\n    <div id=\"view-help\" hidden>\n  <header class=\"ky-guide-head\">\n    <div>\n      <p class=\"eyebrow\" data-ky=\"help.eyebrow\"></p>\n      <h1 data-ky=\"help.title\"></h1>\n      <p class=\"subtitle\" data-ky=\"help.subtitle\"></p>\n    </div>\n    <button type=\"button\" id=\"help-back\" class=\"secondary\" data-ky=\"help.back\"></button>\n  </header>\n  <article class=\"help ky-guide\">\n    <div class=\"ky-guide-paths\">\n      <section>\n        <h2 data-ky=\"help.one\"></h2>\n        <ol>\n          <li data-guide=\"whereOne\"></li>\n          <li data-guide=\"choose\"></li>\n          <li data-guide=\"start\"></li>\n        </ol>\n      </section>\n      <section>\n        <h2 data-ky=\"help.all\"></h2>\n        <ol>\n          <li data-guide=\"whereAll\"></li>\n          <li data-guide=\"portal\"></li>\n          <li data-guide=\"order\"></li>\n        </ol>\n      </section>\n    </div>\n    <section class=\"ky-guide-preview\">\n      <h2 data-ky=\"help.preview\"></h2>\n      <p data-guide=\"scan\"></p>\n    </section>\n    <section class=\"ky-guide-run\">\n      <h2 data-ky=\"help.during\"></h2>\n      <dl class=\"help-faq\">\n        <dt data-ky=\"help.watch\"></dt><dd data-guide=\"watchBody\"></dd>\n        <dt data-ky=\"help.resume\"></dt><dd data-guide=\"resumeBody\"></dd>\n        <dt data-ky=\"help.stop\"></dt><dd data-guide=\"stopBody\"></dd>\n      </dl>\n    </section>\n    <div class=\"ky-guide-topics\">\n      <details>\n        <summary data-ky=\"help.options\"></summary>\n        <dl class=\"help-faq\">\n          <dt data-ky=\"help.rate\"></dt><dd data-guide=\"rateBody\"></dd>\n          <dt data-ky=\"help.dialogs\"></dt><dd data-guide=\"dialogsBody\"></dd>\n          <dt data-ky=\"help.auto\"></dt><dd data-guide=\"autoBody\"></dd>\n          <dt data-ky=\"help.unattended\"></dt><dd data-guide=\"unattendedBody\"></dd>\n          <dt data-ky=\"help.wake\"></dt><dd data-guide=\"wakeBody\"></dd>\n          <dt data-ky=\"help.translate\"></dt><dd data-guide=\"translateBody\"></dd>\n        </dl>\n      </details>\n      <details>\n        <summary data-ky=\"help.results\"></summary>\n        <dl class=\"help-faq\">\n          <dt data-ky=\"help.counts\"></dt><dd data-guide=\"countsBody\"></dd>\n          <dt data-ky=\"help.dates\"></dt><dd data-guide=\"datesBody\"></dd>\n          <dt data-ky=\"help.pending\"></dt><dd data-guide=\"pendingBody\"></dd>\n          <dt data-ky=\"help.partial\"></dt><dd data-guide=\"partialBody\"></dd>\n        </dl>\n      </details>\n      <details>\n        <summary data-ky=\"help.trouble\"></summary>\n        <dl class=\"help-faq\">\n          <dt data-ky=\"help.empty\"></dt><dd data-guide=\"emptyBody\"></dd>\n          <dt data-ky=\"help.device\"></dt><dd data-guide=\"deviceBody\"></dd>\n          <dt data-ky=\"help.stuck\"></dt><dd data-guide=\"stuckBody\"></dd>\n          <dt data-ky=\"help.reset\"></dt><dd data-guide=\"resetBody\"></dd>\n        </dl>\n      </details>\n    </div>\n    <button type=\"button\" id=\"help-back-bottom\" class=\"secondary\" data-ky=\"help.back\"></button>\n  </article>\n</div>\n<div hidden id=\"ky-guide-marker\">\n  <span role=\"status\" id=\"ky-guide-status\"></span>\n  <button type=\"button\" class=\"secondary\" id=\"ky-guide-return\" data-ky=\"help.return\"></button>\n</div>\n\n  </main>";

const KY_CSS=":host{color-scheme:light;font-family:Inter,\"Noto Sans CJK SC\",\"Microsoft YaHei\",system-ui,sans-serif;color:#172e2b;background:#f4f6f4;font-synthesis:none}*{box-sizing:border-box}body{margin:0;display:flex;min-height:100vh}button,input{font:inherit}button{cursor:pointer;border:0;border-radius:8px;font-size:13px}button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid #d8a648;outline-offset:3px}button:disabled{cursor:not-allowed;opacity:.48}.sidebar{position:fixed;width:212px;inset:0 auto 0 0;background:#123b34;color:#edf4ef;padding:36px 24px;display:flex;flex-direction:column}.brand{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none;font-size:20px;font-weight:700}.brand-icon{background:#d4e6ba;color:#173e32;border-radius:10px;width:35px;height:35px;display:grid;place-items:center;font:italic 700 28px Georgia}.university{font-size:9px;letter-spacing:1.8px;margin-top:20px;color:#9eb9ae}.sidebar nav{margin-top:55px}.nav-active{display:block;background:#254c43;border-radius:8px;padding:14px;font-size:13px}.sidebar-footer{margin-top:auto;font-size:11px;color:#b6cabf;white-space:nowrap}.dot{display:inline-block;background:#c9dda9;width:6px;height:6px;border-radius:50%;margin-right:5px}main{margin-left:212px;padding:44px 42px;width:calc(100% - 212px);max-width:1510px}header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:26px}.eyebrow{font-size:10px;letter-spacing:2.2px;font-weight:700;color:#698178;margin:0 0 12px}h1{font-size:29px;line-height:1.4;margin:0;font-weight:650;letter-spacing:-.7px}.subtitle{font-size:13px;color:#71817a;margin:12px 0 0}.chip{font-size:11px;border:1px solid #cedbd1;border-radius:20px;padding:7px 12px;display:inline-block;white-space:nowrap;color:#446958}.notice{padding:13px 17px;border:1px solid #e3d7b4;background:#fbf6e8;color:#76613b;border-radius:9px;font-size:12px;line-height:1.65;margin-bottom:22px}.controls{display:grid;grid-template-columns:1.2fr 1fr auto;align-items:center;gap:30px;background:white;padding:23px;border:1px solid #e0e6df;border-radius:12px}.label{display:block;font-size:12px;font-weight:600;margin-bottom:11px}.segments{display:flex;border-radius:8px;padding:3px;background:#eef2ed;max-width:235px}.segments button{padding:10px 16px;flex:1;white-space:nowrap;background:transparent;color:#6b7d73}.segments button.selected{background:white;color:#173f32;box-shadow:0 1px 4px #183d3212;font-weight:650}.controls p{margin:9px 0 0;font-size:10px;color:#7b897e}.rate{display:block}.rate .label{display:flex;justify-content:space-between}.rate output{font-size:18px;color:#2a6049}.rate input{width:100%;accent-color:#35694e}.rate-ticks{display:flex;justify-content:space-between;font-size:10px;color:#87948b}.actions{display:flex;flex-direction:column;gap:9px;min-width:150px}.primary{padding:12px 20px;background:#1f5640;color:white}.secondary{padding:11px 20px;border:1px solid #d5dfd3;background:white;color:#335b44}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:17px;margin:22px 0}.stats>div{padding:20px 24px;background:#fff;border-radius:10px;border:1px solid #e1e7df}.stats span{display:block;color:#7c8b80;font-size:11px}.stats strong{display:block;font-size:31px;font-weight:550;margin-top:10px;font-variant-numeric:tabular-nums}.stats .unverified{font-size:17px;color:#98753c;margin-top:20px}.course-panel{border-radius:12px;border:1px solid #e0e6df;background:#fff;overflow:hidden}.course-heading{padding:23px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid #e8ece6;gap:20px}.subtle{border:0;background:#f0f4ed;font-size:10px;padding:5px 9px}.course-heading h2{font-size:15px;line-height:1.7;margin:10px 0 5px;font-weight:600;max-width:700px}.course-heading p{font-size:11px;color:#7a897e;margin:0}.queue-count{white-space:nowrap;font-size:12px;color:#467053}.lesson{display:grid;grid-template-columns:40px minmax(200px,1fr) 110px 155px;gap:16px;align-items:center;padding:17px 24px;border-bottom:1px solid #eef1eb}.lesson:last-child{border:0}.ordinal{font-size:12px;color:#92a08e;font-variant-numeric:tabular-nums}.lesson h3{margin:0 0 6px;font-size:13px;font-weight:500;overflow-wrap:anywhere}.lesson small{font-size:10px;color:#829080}.duration{font-size:12px;color:#5f7564;font-variant-numeric:tabular-nums}.deadline{font-size:11px;color:#71816f}.expired{color:#a87644}.badge{font-size:9px;border-radius:4px;background:#f5eee0;color:#8d6938;padding:3px 6px;margin-left:8px;white-space:nowrap}footer{font-size:10px;color:#8a978b;padding:20px 0;line-height:1.8}#empty{padding:30px;color:#5c7764;font-size:14px}@media(max-width:1100px){.sidebar{width:170px;padding:30px 18px}main{margin-left:170px;width:calc(100% - 170px);padding:30px 25px}.controls{grid-template-columns:1fr 1fr;gap:20px}.actions{grid-column:1/-1;flex-direction:row;justify-content:flex-end}.lesson{grid-template-columns:24px minmax(180px,1fr) 80px 130px;gap:10px}.stats>div{padding:16px}.sidebar-footer{font-size:9px}}@media(max-width:720px){.sidebar{display:none}main{margin:0;width:100%;padding:24px 16px}h1{font-size:23px}header{gap:15px}.controls{grid-template-columns:1fr}.actions{grid-column:auto;justify-content:stretch}.actions button{flex:1}.stats{grid-template-columns:1fr 1fr;gap:10px}.lesson{grid-template-columns:22px 1fr 68px}.deadline{grid-column:2/-1}.course-heading{padding:18px}.course-heading h2{font-size:13px}.lesson{padding:15px 18px}}\n\n.connection {display:flex;align-items:center;gap:14px;margin:0 0 22px;font-size:12px;flex-wrap:wrap;color:#69806e}\n.connection select {border:1px solid #d7e1d5;border-radius:7px;padding:9px;max-width:440px;background:#fff;color:#335b44;font:inherit}\n.test-lock {display:flex;align-items:center;gap:7px;margin-left:auto;font-size:11px}\n.test-lock input {accent-color:#35694e}\n.catalog {display:flex;gap:12px;flex-wrap:wrap;margin-bottom:18px}\n.catalog-item {display:flex;flex-direction:column;align-items:flex-start;gap:8px;border:1px solid #dce5d7;background:white;padding:14px;max-width:360px;text-align:left;color:#355b41}\n.catalog-item small {color:#84917d;font-size:10px}\n.catalog-item:disabled {opacity:.7;cursor:default}\n.run-panel {border:1px solid #e0e6df;border-radius:10px;background:#fff;margin-top:22px;padding:20px 24px}\n.run-panel h2 {font-size:14px;margin:0 0 12px;font-weight:600}\n#run-status {font-size:12px;color:#56764e;line-height:1.8}\n#run-log {font-size:11px;color:#7e8f75;padding-left:20px;line-height:2}\n@media(max-width:720px){.connection select{width:100%;max-width:100%}.test-lock{margin-left:0}.actions{flex-wrap:wrap}}\n.sidebar nav button{display:flex;align-items:center;gap:9px;width:100%;background:transparent;color:inherit;padding:14px;border-radius:8px;font-size:13px;text-align:left;margin-bottom:6px}\n.sidebar nav button:hover{background:#1b463c}\n.sidebar nav button.nav-active{background:#254c43}\n.nav-icon{width:14px;color:#c9dda9}\n.help{display:grid;gap:14px;max-width:920px}\n.help section{background:#fff;border:1px solid #e0e6df;border-radius:12px;padding:22px 24px}\n.help h2{font-size:15px;margin:0 0 12px;font-weight:650}\n.help p,.help li,.help dd{font-size:13px;line-height:1.9;color:#4e6557}\n.help p{margin:0}\n.help ol,.help ul{margin:0;padding-left:22px}\n.help li{margin:5px 0}\n.help-tip{border-left:3px solid #d8a648;background:#fbf6e8;padding:12px 15px;border-radius:6px;font-size:12px;line-height:1.8;color:#76613b}\n.help-faq{display:grid;gap:12px;margin:0}\n.help-faq dt{font-size:13px;font-weight:650;color:#2d5943}\n.help-faq dd{margin:3px 0 0}\n\n.ky-panel[hidden]{display:none}.ky-panel{position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#f4f6f4;color:#172e2b}.ky-layout{display:flex;min-height:100vh}.ky-close{position:fixed;right:18px;top:8px;z-index:2147483647;background:#1f5640;color:white;padding:7px 12px}.ky-float{position:fixed;right:22px;bottom:24px;z-index:2147483646;background:#1f5640;color:white;border:1px solid #82a27e;box-shadow:0 4px 18px #0002;padding:13px 19px;border-radius:24px;font-size:13px;cursor:pointer}.sidebar a{pointer-events:none}.lang-switch{display:flex;gap:6px;margin-left:8px}.lang-switch button{border:1px solid #d7e1d5;background:#fff;color:#335b44;border-radius:7px;padding:7px 10px;font:inherit;font-size:11px;cursor:pointer}.lang-switch button.selected{background:#1f5640;border-color:#1f5640;color:#fff}\n.theme-picker{display:inline-flex;align-items:center;gap:8px;margin-inline-start:auto;font-weight:600}\n.connection .theme-picker select{width:auto;padding:7px 10px;font-weight:500;cursor:pointer}\n.theme-picker select:focus-visible{outline:3px solid #d8a648;outline-offset:3px}\n@media(max-width:720px){.theme-picker,.lang-switch{margin-inline-start:0}}\n:host([data-theme=\"dark\"]){\n  color-scheme:dark;\n  --ky-base:#101917;--ky-surface:#192622;--ky-raised:#243630;\n  --ky-line:#354a42;--ky-text:#e9f2ed;--ky-muted:#b0c4bb;\n  --ky-mint:#9de3bb;--ky-gold:#f3ca89;\n  background:transparent;color:var(--ky-text)\n}\n:host([data-theme=\"dark\"]) .ky-panel{background:var(--ky-base);color:var(--ky-text);accent-color:var(--ky-mint)}\n:host([data-theme=\"dark\"]) .sidebar{background:#0b221e;border-right:1px solid var(--ky-line)}\n:host([data-theme=\"dark\"]) :is(.controls,.stats>div,.catalog-item,.course-panel,.run-panel,.help section){\n  background:var(--ky-surface);border-color:var(--ky-line);color:var(--ky-text)\n}\n:host([data-theme=\"dark\"]) :is(.lesson,.course-heading,.chip){border-color:var(--ky-line)}\n:host([data-theme=\"dark\"]) :is(.connection,.subtitle,.eyebrow,.controls p,.rate-ticks,.stats span,.catalog-item small,.course-heading p,.ordinal,.lesson small,.duration,.deadline:not(.expired),footer,#empty,#run-log,.help p,.help li,.help dd){color:var(--ky-muted)}\n:host([data-theme=\"dark\"]) :is(.queue-count,.chip,.rate output,#run-status,.help-faq dt){color:var(--ky-mint)}\n:host([data-theme=\"dark\"]) :is(.notice,.help-tip,.badge){background:#352c1e;color:var(--ky-gold);border-color:#765c34}\n:host([data-theme=\"dark\"]) :is(.deadline.expired,.stats .unverified){color:var(--ky-gold)}\n:host([data-theme=\"dark\"]) :is(.secondary,.lang-switch button,.connection select,.subtle){background:var(--ky-raised);border-color:#486156;color:var(--ky-text)}\n:host([data-theme=\"dark\"]) .segments{background:var(--ky-base)}\n:host([data-theme=\"dark\"]) .segments button{color:var(--ky-muted)}\n:host([data-theme=\"dark\"]) :is(.segments button.selected,.lang-switch button.selected,.primary,.ky-float){background:var(--ky-mint);color:#102e23;border-color:var(--ky-mint)}\n:host([data-theme=\"dark\"]) .ky-close{background:#305546;color:var(--ky-text)}\n:host([data-theme=\"dark\"]) .rate input{accent-color:var(--ky-mint)}\n:host([data-theme=\"dark\"]) button:disabled{opacity:.63}\n:host([data-theme=\"dark\"]) button:enabled:hover{filter:brightness(1.13)}\n\n/* Allow translated labels to wrap without pushing controls out of their cards. */\n.brand-icon{flex:none}\n.brand,.sidebar nav button,.sidebar-footer{overflow-wrap:anywhere;line-height:1.4}\n.sidebar-footer{white-space:normal}\n.controls>*,.course-heading>*,.lesson>*,.connection>*{min-width:0}\n.segments{width:fit-content;max-width:100%}\n.segments button{flex:1 1 auto;min-width:0;white-space:normal;overflow-wrap:anywhere;line-height:1.45}\n.rate input{display:block;margin:4px 0}\n.rate .label{align-items:center;gap:10px}\n.actions{flex-wrap:wrap}\n.catalog-item{max-width:min(100%,360px)}\n.catalog-item,.course-heading,.run-panel,.help,.connection,.lesson{overflow-wrap:anywhere}\n.queue-count,.course-heading .chip,.badge{white-space:normal}\n.queue-count{flex-shrink:0;max-width:42%;text-align:end;line-height:1.6}\n@media(max-width:1100px){\n  .segments button{padding-inline:10px}\n  .sidebar nav button{padding-inline:9px}\n}\n@media(max-width:720px){\n  main{padding-top:50px}\n  .course-heading,header{align-items:flex-start;flex-direction:column;gap:12px}\n  .queue-count{max-width:100%;text-align:start}\n  .actions button{flex:1 1 125px}\n}\n#ky-trace{margin:12px 0;font-size:12px}\n#ky-trace summary{cursor:pointer}\n#ky-trace pre{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55;max-height:280px;overflow:auto}\n.ky-wake-row,.ky-unattended-row{gap:6px 12px;line-height:1.55;color:var(--ky-muted,#50675c)}\n:is(.ky-wake-row,.ky-unattended-row) label{display:flex;align-items:center;gap:4px;cursor:pointer;font-weight:600;color:var(--ky-text,#244638)}\n:is(.ky-wake-row,.ky-unattended-row) input{flex:none;cursor:pointer;accent-color:var(--ky-mint,#35694e)}\n.ky-unattended-row label:has(:disabled),#ky-unattended:disabled{cursor:default}\n.ky-unattended-row label span{min-width:0}\n#ky-wake-status{font-weight:600}\n#ky-wake-status[data-state=\"held\"]{color:var(--ky-mint,#23623b)}\n#ky-wake-status:is([data-state=\"denied\"],[data-state=\"unavailable\"],[data-state=\"released\"]){color:var(--ky-gold,#80531d)}\n#ky-wake-hint,#ky-unattended-hint{flex-basis:100%}\n#outcomes summary,#outcomes li{line-height:1.6;overflow-wrap:anywhere}\n#outcomes summary{cursor:pointer}\n#ky-open-prompt[hidden],#ky-retry-open[hidden]{display:none}\n#ky-open-prompt{background:var(--ky-surface,#fffaf0);color:var(--ky-text,#213f35);border:1px solid var(--ky-gold,#c79b4a);border-radius:12px;padding:16px;margin:10px 0 16px;line-height:1.55;font-size:14px;overflow-wrap:anywhere}\n.ky-panel[hidden]~#ky-open-prompt{position:fixed;bottom:78px;right:20px;z-index:2147483647;width:350px;max-width:calc(100vw - 40px);max-height:65vh;overflow:auto;box-sizing:border-box;box-shadow:0 8px 30px #0002}\n#ky-prompt-note{margin-top:6px}\n#ky-retry-open{margin-top:12px;max-width:100%;white-space:normal;line-height:1.4;overflow-wrap:anywhere}\n.ky-resume-row{gap:6px 14px;line-height:1.55;color:var(--ky-muted,#50675c)}\n.ky-resume-row label{display:inline-flex;align-items:center;gap:6px;color:var(--ky-text,#244638);font-weight:600}\n.ky-resume-row input{flex:none;accent-color:var(--ky-mint,#35694e)}\n.ky-resume-row select{width:auto;max-width:100%;padding:5px 8px;cursor:pointer;font:inherit}\n.ky-resume-row select:disabled{opacity:.8;cursor:default}\n#ky-resume-hint{flex-basis:100%}\n#ky-hold{margin-top:12px;max-width:100%;white-space:normal;line-height:1.45;overflow-wrap:anywhere}\n#ky-hold[hidden],#ky-order[hidden]{display:none}\n#ky-order{margin:14px 0;padding:12px 16px;border:1px solid var(--ky-line,#cbded3);border-radius:12px;background:var(--ky-surface,#f2f9f4);color:var(--ky-muted,#425d50);overflow-wrap:anywhere;font-size:13px;line-height:1.65}\n#ky-order summary{cursor:pointer}\n#ky-order-label{color:var(--ky-mint,#1b5940)}\n#ky-order-first{display:block;color:var(--ky-text,#1d4233);margin-top:3px}\n#ky-order[open] summary{margin-bottom:8px}\n#ky-order-list{padding-inline-start:24px;max-height:260px;overflow:auto;margin-bottom:2px}\n#ky-order-list li{padding:5px 0;border-top:1px solid var(--ky-line,#d9e7dc)}\n#ky-launch{max-width:calc(100vw - 36px);white-space:normal;overflow-wrap:anywhere;line-height:1.4;font-variant-numeric:tabular-nums}\n#ky-launch[data-state=\"paused\"],#ky-launch[data-state=\"attention\"]{background:var(--ky-gold,#864513);color:var(--ky-base,#fff);border-color:var(--ky-gold,#d9a56d)}\n#ky-launch[data-state=\"buffer\"]{background:var(--ky-raised,#255674);color:var(--ky-text,#fff);border-color:var(--ky-line,#99bed4)}\n@media(max-width:480px){\n  #ky-launch{right:12px;bottom:14px;padding:10px 14px}\n  .ky-panel[hidden]~#ky-open-prompt{right:12px;max-width:calc(100vw - 24px)}\n}\n.ky-panel[hidden]~#ky-open-prompt{margin:0;max-height:min(65vh,calc(100vh - 88px))}\n#ky-help-mobile{display:none}\n@media(max-width:720px){\n  #ky-help-mobile{display:block;position:absolute;top:8px;left:16px;max-width:55%;padding:7px 10px;overflow-wrap:anywhere}\n}\n@media(max-height:260px){\n  .ky-panel[hidden]~#ky-open-prompt{padding:8px;bottom:62px;max-height:calc(100vh - 70px)}\n  .ky-panel[hidden]~#ky-open-prompt:has(#ky-hold:not([hidden])) #ky-prompt-note{display:none}\n  #ky-hold{margin-top:4px;padding:6px 10px}\n}\n\n/* A guide link only locates its control. Keep action buttons visually distinct. */\n.ky-guide-head,.ky-guide{max-width:1060px;min-width:0}\n.ky-guide-head{gap:18px;align-items:center;margin-bottom:20px}\n.ky-guide-head .subtitle{color:var(--ky-muted,#536e61);line-height:1.65;margin-top:6px}\n.ky-guide-head .secondary,#help-back-bottom,#ky-guide-return{max-width:100%;line-height:1.45;overflow-wrap:anywhere}\n.ky-guide-head .secondary,#ky-guide-return{flex-shrink:0}\n.ky-guide{grid-template-columns:minmax(0,1fr)}\n.ky-guide section{padding:16px 21px}\n.ky-panel:lang(ko) .ky-guide{word-break:keep-all}\n.ky-panel:has(#ky-guide-marker:not([hidden])) main{padding-bottom:140px}\n.ky-guide-paths{display:grid;gap:14px;grid-template-columns:repeat(2,minmax(0,1fr))}\n.ky-guide-paths h2{display:flex;align-items:center;gap:8px;color:var(--ky-mint,#1b503f)}\n.ky-guide-paths h2::before{content:'';flex:none;width:4px;height:1em;border-radius:2px;background:var(--ky-mint,#347859)}\n.ky-guide-paths section+section h2::before{background:var(--ky-gold,#af7327)}\n.ky-guide-paths ol{list-style:none;padding:0;counter-reset:guide-step}\n.ky-guide-paths li{position:relative;padding-inline-start:30px;margin:10px 0 0;counter-increment:guide-step}\n.ky-guide-paths li::before{content:counter(guide-step);position:absolute;left:0;top:2px;width:20px;height:20px;border-radius:50%;text-align:center;font-size:11px;line-height:20px;font-weight:700;background:var(--ky-raised,#eaf2eb);color:var(--ky-mint,#28543b)}\n.ky-guide strong{color:var(--ky-text,#254b3a);font-weight:650}\n.ky-guide-link{display:inline-block;max-width:100%;vertical-align:baseline;white-space:normal;overflow-wrap:anywhere;font:inherit;font-weight:600;color:var(--ky-mint,#16583f);background:var(--ky-raised,#ebf5ee);border-radius:5px;padding:1px 6px;line-height:1.55;text-align:start}\n.ky-guide-link::after{content:' ↗';font-size:11px}\n.ky-guide-link:hover,.ky-guide-link:focus-visible{text-decoration:underline;text-underline-offset:3px}\n:host .ky-guide .ky-guide-preview{padding-block:12px;border-inline-start:4px solid var(--ky-gold,#bb802b)}\n.ky-guide-preview h2{margin-bottom:5px}\n.ky-guide .help-faq{grid-template-columns:minmax(100px,18%) minmax(0,1fr);gap:9px 16px}\n.ky-guide .help-faq dt{line-height:1.8}\n.ky-guide .help-faq dd{margin:0}\n.ky-guide-topics{border:1px solid var(--ky-line,#dce7df);border-radius:12px;background:var(--ky-surface,#fff)}\n.ky-guide-topics details+details{border-top:1px solid var(--ky-line,#dce7df)}\n.ky-guide-topics summary{padding:15px 21px;line-height:1.6;font-size:14px;font-weight:650;cursor:pointer}\n.ky-guide-topics summary::marker{color:var(--ky-mint,#336d4f)}\n.ky-guide-topics dl{padding:0 21px 20px}\n#help-back-bottom{justify-self:start}\n#ky-guide-marker[hidden]{display:none}\n#ky-guide-marker{position:fixed;z-index:2147483646;left:50%;bottom:16px;transform:translateX(-50%);display:flex;align-items:center;gap:10px 18px;width:max-content;max-width:calc(100% - 28px);background:var(--ky-raised,#153f33);color:var(--ky-text,#fff);border:1px solid var(--ky-mint,#326951);padding:10px 12px 10px 18px;box-shadow:0 6px 22px #0003;border-radius:12px;font-size:13px;line-height:1.55;overflow-wrap:anywhere}\n#ky-guide-return{padding:7px 12px}\n.ky-guide-found{outline:3px solid var(--ky-gold,#b5690b) !important;outline-offset:4px;scroll-margin:12px}\n.ky-guide-found:disabled{opacity:.85}\n@media(min-width:721px) and (max-width:1100px){\n  main{padding-top:48px}\n}\n@media(max-width:960px){\n  .ky-guide-paths{grid-template-columns:minmax(0,1fr)}\n}\n@media(max-width:720px){\n  .ky-guide-head{align-items:flex-start;gap:10px}\n  .ky-guide section,.ky-guide-topics summary{padding:14px 16px}\n  .ky-guide-topics dl{padding:0 16px 16px}\n  .ky-guide .help-faq{grid-template-columns:minmax(0,1fr);gap:2px}\n  .ky-guide .help-faq dt:not(:first-child){margin-top:10px}\n  #ky-guide-marker{bottom:8px;gap:8px;flex-wrap:wrap;justify-content:center;text-align:center;padding:8px 12px}\n}\n";

// 界面三语：中文 / English / 한국어。默认中文，保持既有行为。
const KY_LANGS=['zh','en','ko'];
let kyLang='zh';
function kySetLang(lang){kyLang=KY_LANGS.includes(lang)?lang:'zh';return kyLang;}
function kyLangTag(){return kyLang==='zh'?'zh-CN':kyLang==='ko'?'ko-KR':'en-GB';}

const KY_UI={
  zh:{
    'aria.lang':'界面语言','aria.settings':'运行设置','aria.stats':'课程概况','aria.catalog':'课程完成概况',
    brand:'学习队列',nav:'课程与队列','nav.help':'使用说明',
    'sidebar.normal':'按所选范围运行',
    'hero.title':'把未完成的课时，排清楚。',
    'hero.subtitle':'依据平台的视频完成勾筛选，已完成的课时自动跳过。',
    notice:'选好运行范围后，点“开始队列”会自动读取并播放。只想预览，点“读取所选范围”。',
    'connection.note':'原标签页看进度，新标签页播放视频。',
    'scope.label':'运行范围','scope.current':'仅当前课程','scope.global':'全局课程',
    'scope.note.global':"先扫描正规课程，按课时截止时间从早到晚播放。",'scope.note.current':'先打开目标课程首页，按课时列表顺序播放。',
    'rate.label':'期望播放速度','rate.aria':'已选择的期望倍速',
    'action.scan':'读取所选范围','action.start':'开始队列','action.stop':'停止并保存','action.reset':'强制重置',
    'stats.total':'视频课时','stats.completed':'已完成','stats.pending':'待完成',
    'stats.actual':'实际播放速度','stats.unknown':'尚未播放',
    'course.standard':'完成标准：视频列表的完成勾',
    'course.empty':'该课程没有可播放的未完成课时。请核对未开放或未知状态。',
    'run.title':'运行记录','run.idle':'未运行',
    'run.idle.detail':'尚未开始。选择运行范围后点“开始队列”，播放进度会显示在这里。',
    footer:'运行时保留原标签页和工作页，避免在其他标签页切换课程。提前结束请点“停止并保存”，等运行记录显示结果。倍速只影响播放，完成情况以平台记录为准。',
    'status.running':'运行中','status.stopping':'正在停止','status.complete':'已完成',
    'status.partial':'部分未完成','status.error':'异常停止','status.stopped':'已停止',
    'status.playing':'正在播放 {time} / {duration}',
    'catalog.unfinished':'{n} 节未完成','catalog.unscanned':'未扫描',
    'course.waiting':'等待读取范围内课程',
    'queue.unavailable':' · {n} 节暂未开放','badge.unavailable':'暂未开放',
    'queue.count':'{n} 节可加入队列','queue.expired':' · {n} 节过期已跳过',
    week:'第 {n} 周','week.unknown':'周次未知',
    'badge.expired':'已过期 · 自动跳过','badge.attended':'已出勤 · 视频未完成',
    'deadline.unknown':'截止未知',
    launch:'学习队列','launch.running':'学习队列 · 运行中',close:'关闭 ×',
    'att.unknown':'出勤状态未知','att.fallback':'出勤状态 {status}',
    'menu.open':'打开 e-Class 学习队列',
  },
  en:{
    'aria.lang':'Interface language','aria.settings':'Queue settings','aria.stats':'Course summary','aria.catalog':'Course progress',
    brand:'Learning Queue',nav:'Courses & Queue','nav.help':'How to use',
    'sidebar.normal':'Runs in the selected scope',
    'hero.title':'Line up every unfinished lesson.',
    'hero.subtitle':'Lessons with a completion checkmark on e-Class are skipped automatically.',
    notice:'Choose a scope. Select “Start queue” to scan and play, or “Scan selected scope” for a preview.',
    'connection.note':'Track progress here. Videos play in a new tab.',
    'scope.label':'Scope','scope.current':'Current course only','scope.global':'All courses',
    'scope.note.global':"Scan regular courses, then play the earliest deadlines first.",'scope.note.current':'Open the course home page first. Lessons play in list order.',
    'rate.label':'Target playback speed','rate.aria':'Selected target speed',
    'action.scan':'Scan selected scope','action.start':'Start queue','action.stop':'Stop & save','action.reset':'Force reset',
    'stats.total':'Video lessons','stats.completed':'Completed','stats.pending':'Remaining',
    'stats.actual':'Actual speed','stats.unknown':'Not playing yet',
    'course.standard':'Completion standard: checkmarks in the video list',
    'course.empty':'No playable unfinished lessons in this course. Check lessons that are not open or have unknown status.',
    'run.title':'Run log','run.idle':'Not running',
    'run.idle.detail':'Select a scope and choose “Start queue”. Progress will appear here.',
    footer:'Keep both tabs open and avoid switching e-Class courses elsewhere. To finish early, select “Stop & save” and check the run log. Playback speed may not reduce the time required by e-Class.',
    'status.running':'Running','status.stopping':'Stopping','status.complete':'Complete',
    'status.partial':'Partly done','status.error':'Stopped on error','status.stopped':'Stopped',
    'status.playing':'Playing {time} / {duration}',
    'catalog.unfinished':'{n} unfinished','catalog.unscanned':'Not scanned',
    'course.waiting':'Waiting for courses in scope',
    'queue.unavailable':' · {n} unavailable','badge.unavailable':'Unavailable',
    'queue.count':'{n} in queue','queue.expired':' · {n} expired skipped',
    week:'Week {n}','week.unknown':'Week unknown',
    'badge.expired':'Expired · skipped','badge.attended':'Attended · video unfinished',
    'deadline.unknown':'Deadline unknown',
    launch:'Learning Queue','launch.running':'Learning Queue · Running',close:'Close ×',
    'att.unknown':'Attendance state unknown','att.fallback':'Attendance state {status}',
    'menu.open':'Open e-Class Learning Queue',
  },
  ko:{
    'aria.lang':'화면 언어','aria.settings':'실행 설정','aria.stats':'강좌 요약','aria.catalog':'강좌별 진도',
    brand:'학습 대기열',nav:'강좌와 대기열','nav.help':'사용 안내',
    'sidebar.normal':'선택한 범위로 실행',
    'hero.title':'미완료 차시를 차례대로 정리합니다.',
    'hero.subtitle':'플랫폼의 완료 표시로 선별하며, 완료된 차시는 자동으로 건너뜁니다.',
    notice:'실행 범위를 고르세요. ‘대기열 시작’은 목록을 읽고 재생합니다. 목록만 보려면 ‘선택 범위 읽기’를 누르세요.',
    'connection.note':'이 탭에서 진도를 확인하세요. 영상은 새 탭에서 재생됩니다.',
    'scope.label':'실행 범위','scope.current':'현재 강좌만','scope.global':'전체 강좌',
    'scope.note.global':"정규 강좌를 읽고 마감이 빠른 차시부터 재생합니다.",'scope.note.current':'강좌 홈에서 시작하면 차시 목록 순서로 재생합니다.',
    'rate.label':'목표 재생 속도','rate.aria':'선택한 목표 배속',
    'action.scan':'선택 범위 읽기','action.start':'대기열 시작','action.stop':'중지 및 저장','action.reset':'강제 초기화',
    'stats.total':'동영상 차시','stats.completed':'완료','stats.pending':'미완료',
    'stats.actual':'실제 재생 속도','stats.unknown':'아직 재생 전',
    'course.standard':'완료 기준: 동영상 목록의 완료 표시',
    'course.empty':'이 강좌에는 재생 가능한 미완료 차시가 없습니다. 미개방 또는 상태 미확인 차시를 확인하세요.',
    'run.title':'실행 기록','run.idle':'실행 전',
    'run.idle.detail':'실행 범위를 정하고 ‘대기열 시작’을 누르면 여기에 진도가 표시됩니다.',
    footer:'두 탭을 열어 두고 다른 탭에서 강좌를 바꾸지 마세요. 일찍 끝내려면 ‘중지 및 저장’을 누르고 실행 기록에서 결과를 확인하세요. 배속을 높여도 출석 인정 시간은 줄지 않을 수 있습니다.',
    'status.running':'실행 중','status.stopping':'중지 중','status.complete':'완료',
    'status.partial':'일부 미완료','status.error':'오류로 중지','status.stopped':'중지됨',
    'status.playing':'재생 중 {time} / {duration}',
    'catalog.unfinished':'{n}개 미완료','catalog.unscanned':'미스캔',
    'course.waiting':'범위 내 강좌를 기다리는 중',
    'queue.unavailable':' · 미개방 {n}개','badge.unavailable':'미개방',
    'queue.count':'{n}개 차시 대기열 추가 가능','queue.expired':' · 만료 {n}개 건너뜀',
    week:'{n}주차','week.unknown':'주차 미상',
    'badge.expired':'만료 · 자동 건너뜀','badge.attended':'출석 인정 · 동영상 미완료',
    'deadline.unknown':'마감 미상',
    launch:'학습 대기열','launch.running':'학습 대기열 · 실행 중',close:'닫기 ×',
    'att.unknown':'출석 상태 미상','att.fallback':'출석 상태 {status}',
    'menu.open':'e-Class 학습 대기열 열기',
  }
};

function kyT(key,vars){
  const table=KY_UI[kyLang]||KY_UI.zh;
  const fallback=KY_UI.zh;
  let s=table[key]!==undefined?table[key]:(fallback[key]!==undefined?fallback[key]:key);
  if(vars)for(const k of Object.keys(vars))s=s.split('{'+k+'}').join(String(vars[k]));
  return s;
}

// 运行时消息按写入时的界面语言翻译；zh 原样返回（测试即默认中文）。
const KY_LOC_RULES=[
  [/^视频单元列表尚未加载。$/,'The video unit list has not loaded yet.','동영상 단위 목록이 아직 로드되지 않았습니다.'],
  [/^缺少保存前的单元快照。$/,'Missing the unit snapshot from before saving.','저장 전 단위 스냅샷이 없습니다.'],
  [/^无法核实平台保存结果。$/,'Could not verify the saved result on the platform.','플랫폼 저장 결과를 확인할 수 없습니다.'],
  [/^平台返回的学习进度倒退。$/,'The platform reported decreased study progress.','플랫폼이 학습 진도가 줄었다고 보고했습니다.'],
  [/^课程身份或运行范围无法确认，已停止。$/,'Could not confirm the course identity or run scope; stopped.','강좌 신원 또는 실행 범위를 확인할 수 없어 중지했습니다.'],
  [/^课程已切换，已停止当前队列。$/,'The course changed; the current queue was stopped.','강좌가 변경되어 현재 대기열을 중지했습니다.'],
  [/^请先选择完成标准。$/,'Choose a completion criterion first.','먼저 완료 기준을 선택하세요.'],
  [/^课时所属课程不一致。$/,'The lesson belongs to a different course.','차시가 다른 강좌에 속해 있습니다.'],
  [/^课时身份缺失。$/,'Lesson identity is missing.','차시 신원이 없습니다.'],
  [/^倍速必须在 1–16 之间。$/,'Speed must be between 1 and 16.','배속은 1–16 사이여야 합니다.'],
  [/^无效的平台进度验证状态。$/,'Invalid platform progress verification state.','플랫폼 진도 확인 상태가 올바르지 않습니다.'],
  [/^仅支持庆南 e-Class。$/,'Only Kyungnam e-Class is supported.','경남 e-Class만 지원합니다.'],
  [/^无法唯一确认当前课程身份，请回到课程首页。$/,'Could not uniquely confirm the current course; return to the course home.','현재 강좌 신원을 하나로 확인할 수 없습니다. 강좌 홈으로 돌아가세요.'],
  [/^平台提示不在学习期间，无法播放此课时。$/,'The platform says this is outside the study period; the lesson cannot be played.','플랫폼이 학습 기간이 아니라고 알려 이 차시를 재생할 수 없습니다.'],
  [/^请停留在课程首页的完整课时列表，随后重新读取。$/,'Stay on the full lesson list on the course home, then read again.','강좌 홈의 전체 차시 목록에 머문 뒤 다시 읽어 주세요.'],
  [/^课时链接格式发生变化，停止读取。$/,'The lesson link format changed; reading stopped.','차시 링크 형식이 변경되어 읽기를 중지했습니다.'],
  [/^课时列表出现重复标识，停止读取。$/,'Duplicate lesson identifiers found; reading stopped.','차시 목록에 중복 식별자가 있어 읽기를 중지했습니다.'],
  [/^首页没有找到课程入口。$/,'No course entry was found on the home page.','홈 페이지에서 강좌 입구를 찾지 못했습니다.'],
  [/^进入课程失败：首页没有找到课程入口。$/,'Could not enter the course: no course entry was found on the home page.','강좌에 들어가지 못했습니다: 홈 페이지에서 강좌 입구를 찾지 못했습니다.'],
  [/^门户首页没有发现课程入口。$/,'No course entry was found on the portal home.','포털 홈에서 강좌 입구를 찾지 못했습니다.'],
  [/^点击课程入口后未跳转，已跳过本课程。$/,'The course entry did not navigate; this course was skipped.','강좌 입구를 눌렀지만 이동하지 않아 이 강좌를 건너뛰었습니다.'],
  [/^课程课时列表无法读取（可能没有视频课时），已跳过本课程。$/,'The course lesson list could not be read (it may have no video lessons); this course was skipped.','강좌 차시 목록을 읽을 수 없어(동영상 차시가 없을 수 있음) 이 강좌를 건너뛰었습니다.'],
  [/^门户另列非正规科目，全局模式仅处理正规科目列表。$/,'The portal lists non-regular courses separately; all-courses mode only handles the regular course list.','포털은 비정규 과목을 따로 표시하며, 전체 모드는 정규 과목 목록만 처리합니다.'],
  [/^未找到指定的视频单元。$/,'The requested video unit was not found.','지정한 동영상 단위를 찾지 못했습니다.'],
  [/^未找到平台出勤／结束按钮。$/,"Could not find the platform's attendance/exit button.",'플랫폼의 출석/종료 버튼을 찾지 못했습니다.'],
  [/^媒体停滞，正在重新加载原播放器一次。$/,'Media stalled; reloading the original player once.','미디어가 멈춰 원래 플레이어를 한 번 다시 로드합니다.'],
  [/^媒体加载失败，正在重新加载原播放器重试。$/,'Media failed to load; reloading the original player to retry.','미디어 로드에 실패해 원래 플레이어를 다시 로드해 재시도합니다.'],
  [/^媒体 (\d+) 秒没有推进，正在先重试播放。$/,'Media stalled for $1 s. Retrying playback.','미디어가 $1초 동안 진행되지 않아 재생을 재시도합니다.'],
  [/^浏览器阻止自动播放，请手动开始后重新运行。$/,'The browser blocked autoplay; start it manually and run again.','브라우저가 자동 재생을 차단했습니다. 직접 시작한 뒤 다시 실행하세요.'],
  [/^播放器无法继续。$/,'The player cannot continue.','플레이어를 계속할 수 없습니다.'],
  [/^播放器报告媒体错误；重试后仍无法加载。$/,'The player reported a media error; it still will not load after retries.','플레이어가 미디어 오류를 보고했으며 재시도 후에도 로드되지 않습니다.'],
  [/^原播放器报告媒体加载错误；重试后仍无法加载。$/,'The original player reported a media load error; it still will not load after retries.','원래 플레이어가 미디어 로드 오류를 보고했으며 재시도 후에도 로드되지 않습니다.'],
  [/^播放器存在多个媒体元素。$/,'The player contains multiple media elements.','플레이어에 미디어 요소가 여러 개 있습니다.'],
  [/^播放器跨域，当前权限无法控制。$/,'The player is cross-origin and cannot be controlled with the current permissions.','플레이어가 교차 출처이며 현재 권한으로 제어할 수 없습니다.'],
  [/^(\d+) 秒内未加载媒体。$/,'Media did not load within $1 s.','$1초 안에 미디어가 로드되지 않았습니다.'],
  [/^视频源加载失败；重试后仍无法加载。$/,'The video source failed to load; it still will not load after retries.','동영상 소스 로드에 실패했으며 재시도 후에도 로드되지 않습니다.'],
  [/^视频元数据加载超时。$/,'Video metadata timed out while loading.','동영상 메타데이터 로드 시간이 초과되었습니다.'],
  [/^媒体 (\d+) 秒没有推进。$/,'Media did not advance for $1 s.','미디어가 $1초 동안 진행되지 않았습니다.'],
  [/^平台重置了播放速度，已按实际速度 (.+?)× 继续，优先完成课程。$/,'The platform reset the playback speed; continuing at the actual $1× to finish the course first.','플랫폼이 재생 속도를 초기화해 실제 $1×로 계속하며 강좌 완료를 우선합니다.'],
  [/^出勤状态请求超时$/,'Attendance status request timed out','출석 상태 요청 시간 초과'],
  [/^出勤状态请求失败 ?(\d*)$/,'Attendance status request failed $1','출석 상태 요청 실패 $1'],
  [/^出勤片段缺少当前单元状态。$/,'The attendance fragment lacks the current unit state.','출석 조각에 현재 단위 상태가 없습니다.'],
  [/^结束按钮暂时不可用，稍后由工作窗口重试：(.*)$/,'The exit button is temporarily unavailable; the worker will retry shortly: $1','종료 버튼을 잠시 사용할 수 없어 작업 창이 곧 재시도합니다: $1'],
  [/^平台出勤已达到要求，保存并切换。$/,'Platform attendance has met the requirement; saving and moving on.','플랫폼 출석이 기준을 충족해 저장하고 전환합니다.'],
  [/^出勤等待超时（(.*)），保存已有时长并跳到下一课时。$/,'Attendance wait timed out ($1); saving the time already earned and skipping to the next lesson.','출석 대기 시간 초과($1). 지금까지의 시간을 저장하고 다음 차시로 건너뜁니다.'],
  [/^出勤状态读取失败：(.*)$/,'Failed to read attendance status: $1','출석 상태 읽기 실패: $1'],
  [/^连续多次无法读取出勤状态，已停止。$/,'Could not read the attendance status repeatedly; stopped.','출석 상태를 여러 번 읽지 못해 중지했습니다.'],
  [/^平台出勤 (.*)$/,'Platform attendance: $1','플랫폼 출석: $1'],
  [/^出勤 (.*)，继续等待。$/,'Attendance $1; continuing to wait.','출석 $1, 계속 대기합니다.'],
  [/^媒体错误：(.*)；保留已累计时长并转入出勤等待。$/,'Media error: $1; keeping the accrued time and switching to attendance wait.','미디어 오류: $1. 누적된 시간을 유지하고 출석 대기로 전환합니다.'],
  [/^媒体错误：(.*)；媒体未有效播放，但平台会按在场时间累计出勤，保持页面打开等待。$/,'Media error: $1; media never played, but the platform accrues attendance while the page stays open, so it is kept open.','미디어 오류: $1. 미디어가 정상 재생되지 않았지만 플랫폼은 페이지가 열려 있는 동안 출석을 누적하므로 페이지를 열어 둡니다.'],
  [/^媒体已结束，等待平台出勤达标。$/,'Media ended; waiting for platform attendance to meet the requirement.','미디어가 끝났습니다. 플랫폼 출석 기준 충족을 기다립니다.'],
  [/^检测到旧队列长时间无响应，已标记停止；如工作窗口仍在播放请手动关闭，然后可以重新开始。$/,'A stale queue was unresponsive for a long time and was marked stopped; if the worker window is still playing, close it manually, then start again.','오래된 대기열이 장시간 응답하지 않아 중지로 표시했습니다. 작업 창이 아직 재생 중이면 직접 닫은 뒤 다시 시작하세요.'],
  [/^保存后多次无法返回原课时，已停止跳转，保存结果未确认。$/,'Could not return to the original lesson after repeated attempts. Navigation stopped. Save unconfirmed.','원래 차시로 여러 번 돌아가지 못해 페이지 이동을 중단했습니다. 저장 결과는 확인되지 않았습니다.'],
  [/^保存返回的页面不是原视频课时，且缺少课时标识。$/,'The page after saving is not the original lesson and lacks a lesson ID.','저장 후 페이지가 원래 동영상 차시가 아니며 차시 식별자도 없습니다.'],
  [/^已请求停止，但保存结果无法核实：(.*)$/,'Stop requested, but the saved result could not be verified: $1','중지를 요청했지만 저장 결과를 확인할 수 없습니다: $1'],
  [/^保存后课程身份变化。$/,'The course identity changed after saving.','저장 후 강좌 신원이 변경되었습니다.'],
  [/^已通过出勤／结束按钮退出；平台记录已增加至 (\d+)%，累计 (\d+) 秒。$/,'Exited via the attendance/exit button; the platform record rose to $1%, $2 seconds in total.','출석/종료 버튼으로 나왔으며 플랫폼 기록이 $1%로 증가, 누적 $2초입니다.'],
  [/^已通过出勤／结束按钮退出，但平台记录未增加；不宣称保存了新增时长。$/,'Exited via the attendance/exit button, but the platform record did not increase; no new time is claimed.','출석/종료 버튼으로 나왔지만 플랫폼 기록이 늘지 않았습니다. 새 시간은 주장하지 않습니다.'],
  [/^已请求停止，但保存结果未确认：(.*)$/,'Stop requested, but the saved result is unconfirmed: $1','중지를 요청했지만 저장 결과가 확인되지 않았습니다: $1'],
  [/^工作窗口已停止；未处于视频保存阶段。$/,'The worker window has stopped; it was not in the video-saving stage.','작업 창이 중지되었습니다. 동영상 저장 단계가 아니었습니다.'],
  [/^页面切换或保存超过 (\d+) 秒，未确认完成。$/,'Page change or save exceeded $1 seconds; completion was not confirmed.','페이지 전환 또는 저장이 $1초를 넘어 완료를 확인하지 못했습니다.'],
  [/^没有发现范围内的课程。$/,'No courses were found in scope.','범위 내 강좌를 찾지 못했습니다.'],
  [/^课程身份发生变化，未操作其他课程。$/,'The course identity changed; other courses were not touched.','강좌 신원이 변경되어 다른 강좌는 조작하지 않았습니다.'],
  [/^平台列表缺少待核实的课时。$/,'The platform list is missing the lesson to verify.','플랫폼 목록에 확인할 차시가 없습니다.'],
  [/^单元已满，但平台未显示完成勾；可能已过期或尚未更新。$/,'The unit is at 100%, but the platform shows no completion checkmark; it may be expired or not yet updated.','단위가 100%이지만 플랫폼에 완료 표시가 없습니다. 만료되었거나 아직 갱신되지 않았을 수 있습니다.'],
  [/^平台完成勾已确认：(.*)$/,'Platform completion checkmark confirmed: $1','플랫폼 완료 표시 확인: $1'],
  [/^播放中断，正在重试。$/,'Playback interrupted. Retrying.','재생이 중단되어 다시 시도합니다.'],
  [/^已过期，按设置跳过$/,'Expired; skipped per settings','만료되어 설정에 따라 건너뜀'],
  [/^已跳过过期课时：(.*)$/,'Skipped expired lesson: $1','만료된 차시를 건너뜀: $1'],
  [/^未开放或状态未知$/,'Not open or status unknown','미개방 또는 상태 미상'],
  [/^准备课时：(.*?)（已过期，不保证补成）$/,'Preparing lesson: $1 (expired; completion not guaranteed)','차시 준비: $1 (만료됨, 완료 보장 없음)'],
  [/^准备课时：(.*)$/,'Preparing lesson: $1','차시 준비: $1'],
  [/^视频课时身份不一致。$/,'Video lesson identity mismatch.','동영상 차시 신원이 일치하지 않습니다.'],
  [/^缺少保存前的单元快照，无法核实，已跳过本课时。$/,'Missing the pre-save unit snapshot; cannot verify, so this lesson was skipped.','저장 전 단위 스냅샷이 없어 확인할 수 없으므로 이 차시를 건너뛰었습니다.'],
  [/^保存结果暂无法核实，稍后重试：(.*)$/,'The saved result cannot be verified yet; retrying shortly: $1','저장 결과를 아직 확인할 수 없어 곧 재시도합니다: $1'],
  [/^保存后无法核实平台进度，已跳过本课时：(.*)$/,'Could not verify platform progress after saving; this lesson was skipped: $1','저장 후 플랫폼 진도를 확인할 수 없어 이 차시를 건너뛰었습니다: $1'],
  [/^连续三次播放保存后，平台进度没有增加。$/,'Platform progress did not increase after three play-and-save rounds.','세 번 재생·저장 후에도 플랫폼 진도가 늘지 않았습니다.'],
  [/^出勤等待超时后单元仍未完成，已跳过本课时。$/,'The unit is still incomplete after the attendance wait timed out; this lesson was skipped.','출석 대기 시간 초과 후에도 단위가 미완료라 이 차시를 건너뛰었습니다.'],
  [/^平台确认单元进度 (\d+)%$/,'Platform confirmed unit progress $1%','플랫폼이 단위 진도 $1%를 확인했습니다'],
  [/^有 (\d+) 个视频单元状态无法解析，按平台可读进度继续。$/,'$1 video unit states could not be parsed; continuing with the platform-readable progress.','동영상 단위 $1개의 상태를 해석할 수 없어 플랫폼에서 읽을 수 있는 진도로 계속합니다.'],
  [/^重复播放达到 64 次上限，平台仍未确认。$/,'Reached the 64-replay limit; the platform still has not confirmed.','재생 64회 상한에 도달했지만 플랫폼이 아직 확인하지 않았습니다.'],
  [/^打开视频单元：(.*)，进度 (\d+)%$/,'Opening video unit: $1, progress $2%','동영상 단위 열기: $1, 진도 $2%'],
  [/^保存后页面未跳转，重试结束按钮（(\d+)\/3）。$/,'The page did not navigate after saving; retrying the exit button ($1/3).','저장 후 페이지가 넘어가지 않아 종료 버튼을 재시도합니다 ($1/3).'],
  [/^结束按钮仍不可用：(.*)$/,'The exit button is still unavailable: $1','종료 버튼을 여전히 사용할 수 없습니다: $1'],
  [/^(.*) 正常结束后保留未完成状态，继续下一节。$/,'$1 Ended normally with the lesson left unfinished; continuing to the next one.','$1 정상 종료 후 미완료 상태로 두고 다음 차시로 계속합니다.'],
  [/^等待真实媒体；仅通过正常播放累计时长。$/,'Waiting for real media; study time accrues only through normal playback.','실제 미디어를 기다리는 중이며 정상 재생으로만 학습 시간이 누적됩니다.'],
  [/^媒体长时间没有进度，转入出勤等待。$/,'Media made no progress for a long time; switching to attendance wait.','미디어가 오랫동안 진행되지 않아 출석 대기로 전환합니다.'],
  [/^媒体长时间没有进度且未有效播放；保持页面打开，等待平台出勤累计。$/,'Media never played; keeping the page open and waiting for platform attendance to accrue.','미디어가 정상 재생되지 않았습니다. 페이지를 열어 두고 플랫폼 출석 누적을 기다립니다.'],
  [/^播放页面已离开，按平台结束处理并核对进度。$/,'The player page was left; treating it as a platform-side end and verifying progress.','재생 페이지를 벗어났습니다. 플랫폼 종료로 간주하고 진도를 확인합니다.'],
  [/^检测到其他设备正在观看本课程，队列已停止；没有改动其他设备。$/,'Another device is watching this course; the queue stopped without touching the other device.','다른 기기에서 이 강좌를 시청 중이어서 대기열을 중지했습니다. 다른 기기는 건드리지 않았습니다.'],
  [/^检测到旧队列长时间无响应，已标记停止；可以重新开始。$/,'A stale queue was unresponsive for a long time and was marked stopped; you can start again.','오래된 대기열이 장시간 응답하지 않아 중지로 표시했습니다. 다시 시작할 수 있습니다.'],
  [/^已有队列在运行，请先停止。$/,'A queue is already running; stop it first.','이미 실행 중인 대기열이 있습니다. 먼저 중지하세요.'],
  [/^请先正常结束当前学习，再回课程首页或门户首页启动队列。$/,'End the current learning session normally first, then start the queue from the course home or portal home.','현재 학습을 정상 종료한 뒤 강좌 홈 또는 포털 홈에서 대기열을 시작하세요.'],
  [/^当前课程模式需要先打开课程首页；在门户首页请切换到全局课程。$/,'Current-course mode needs the course home page first; on the portal home, switch to all courses.','현재 강좌 모드는 먼저 강좌 홈을 열어야 합니다. 포털 홈에서는 전체 강좌로 전환하세요.'],
  [/^请先停止队列。$/,'Stop the queue first.','먼저 대기열을 중지하세요.'],
  [/^请在课程首页完整课时列表读取，或切换到全局课程。$/,'Read from the full lesson list on the course home, or switch to all courses.','강좌 홈의 전체 차시 목록에서 읽거나 전체 강좌로 전환하세요.'],
  [/^正式模式，按所选范围运行。$/,'Live mode: running in the selected scope.','정식 모드: 선택한 범위로 실행합니다.'],
  [/^油猴没有返回工作窗口句柄。$/,'Tampermonkey did not return a worker-window handle.','Tampermonkey가 작업 창 핸들을 반환하지 않았습니다.'],
  [/^工作窗口关闭；最后一次保存需以平台为准。$/,'The worker window closed; the last save must be confirmed on the platform.','작업 창이 닫혔습니다. 마지막 저장은 플랫폼에서 확인해야 합니다.'],
  [/^正在停止并尝试平台保存；未确认的进度不会标为完成。$/,'Stopping and attempting a platform save; unconfirmed progress will not be marked complete.','중지하며 플랫폼 저장을 시도합니다. 확인되지 않은 진도는 완료로 표시하지 않습니다.'],
  [/^已强制重置：不再尝试保存，平台已记录的进度不受影响；若工作窗口仍在，请手动关闭。$/,'Force reset: no further save will be attempted. Progress already recorded by the platform is unaffected; if a worker window is still open, close it manually.','강제 초기화: 더 이상 저장을 시도하지 않습니다. 플랫폼에 이미 기록된 진도는 그대로 유지됩니다. 작업 창이 남아 있으면 직접 닫아 주세요.'],
  [/^停止等待已超时，保存结果未确认。$/,'The stop wait timed out; the saved result is unconfirmed.','중지 대기가 시간 초과되어 저장 결과가 확인되지 않았습니다.'],
  [/^工作窗口超过 (\d+) 秒无响应，已关闭；保存结果未确认。$/,'The worker window was unresponsive for over $1 seconds and was closed; the saved result is unconfirmed.','작업 창이 $1초 넘게 응답하지 않아 닫았습니다. 저장 결과는 확인되지 않았습니다.'],
  [/^队列结束，部分课时仍未完成。$/,'Queue finished; some lessons are still unfinished.','대기열이 끝났습니다. 일부 차시가 아직 미완료입니다.'],
  [/^范围内课程列表读取完成。$/,'Finished reading the course list in scope.','범위 내 강좌 목록 읽기를 완료했습니다.'],
  [/^本次队列已逐节核对平台完成勾。$/,'This queue checked the platform completion checkmarks lesson by lesson.','이번 대기열은 차시별로 플랫폼 완료 표시를 확인했습니다.']
];

function kyLoc(text){
  if(kyLang==='zh'||text===undefined||text===null)return text;
  const s=String(text);
  for(const rule of KY_LOC_RULES){
    const m=s.match(rule[0]);
    if(m)return (kyLang==='ko'?rule[2]:rule[1]).replace(/\$(\d)/g,(_,i)=>m[Number(i)]!==undefined?m[Number(i)]:'');
  }
  return s;
}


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


// Per-document guards. A URL (or a duplicated tab) cannot restore a missing owner.
const KY_TRACE='kyungnam-queue-diagnostics';
const KY_RECHECK_MS=15000;
const KY_TAB_DELAYS=[1500,1500,3000,6000,12000,24000,30000];
const KY_OBSERVER_GAP_MS=90000;
const KY_WAKE_RECHECK_MS=KY_TAB_DELAYS.reduce((total,ms)=>total+ms,KY_RECHECK_MS);
let kyObserverWakeAt=0;
let kyChildToken=null,kyProbe=null,kyReloadAt=0,kyFirstAdvance=true,kyLastAdvance=0,kyTabNotice='';
const kyActive=r=>!!r&&['running','stopping'].includes(r.status);
const kyReturning=r=>!!r&&(r.needsSaveRefresh||r.phase==='verify'||r.phase==='stopping-save');
function kySameDetail(r){
  const u=new URL(location.href);
  return !!r?.lessonId&&u.pathname.endsWith('/activity_form.acl')&&
    u.searchParams.get('m')==='lecture_weeks'&&u.searchParams.get('n')===String(r.lessonId);
}
function kyPageName(){
  const path=location.pathname;
  if(path.endsWith('/online_learning_form.acl'))return 'player';
  if(path.endsWith('/activity_form.acl'))return 'detail';
  if(path.endsWith('/main_form.acl'))return 'home';
  if(path.endsWith('/submain_form.acl'))return 'course';
  return 'other';
}
// Never copy URLs, keys, dialog text, exception messages or the GM tab object.
function kyTrace(event,r,media,dialog){
  try{
    if(!r||r.token!==kyLoad().run?.token)return;
    const data=GM_getValue(KY_TRACE,{}),at=Date.now();
    const rows=data?.startedAt===r.startedAt&&Array.isArray(data.rows)?data.rows:[];
    const entry={at,event,page:kyPageName(),phase:r.phase,own:!!kyOwn(r),
      ageMs:Math.max(0,at-(r.lastAlive||at)),refresh:!!r.needsSaveRefresh};
    if(media)entry.media=media;
    if(dialog)entry.dialog=dialog;
    GM_setValue(KY_TRACE,{startedAt:r.startedAt,rows:[...rows.slice(-49),entry]});
    kyRenderTrace();
  }catch{} // Diagnostic storage is never a prerequisite for progress.
}
function kyTraceRows(r){
  const data=GM_getValue(KY_TRACE,{});
  return r&&data?.startedAt===r.startedAt&&Array.isArray(data.rows)?data.rows:[];
}
function kyRenderTrace(){
  const box=kyShadow?.getElementById('ky-trace');
  if(!box?.open)return;
  box.querySelector('pre').textContent=kyTraceRows(kyLoad().run).slice().reverse().map(row=>{
    const {at,event,page,phase,own,ageMs,refresh,media}=row;
    return [new Date(at).toLocaleTimeString(kyLangTag()),event,page,phase,'own='+own,
      'age='+ageMs+'ms','refresh='+refresh,media||row.dialog?JSON.stringify(media||row.dialog):''].join(' ');
  }).join('\n');
}
function kyRenderSafe(){
  try{kyRender();}catch{
    kyRender=()=>{};
    kyTrace('render-failed',kyLoad().run);
    kyFallbackNotice('initFailed');
  }
}
function kyFallbackNotice(reason,id='ky-boot-warning'){
  try{
    const host=document.documentElement;
    if(!host||document.getElementById(id))return;
    const node=document.createElement('div');node.id=id;
    node.setAttribute('role','alert');node.textContent=kyT(reason);
    node.style.cssText='position:fixed;bottom:65px;right:16px;z-index:2147483647;background:#442e14;color:#fff;padding:10px;max-width:340px';
    host.append(node);return node;
  }catch{}
}
let kyTabWarning;
function kyWarnTab(){
  if(kyTabNotice&&kyActive(kyLoad().run)&&!kyTabWarning)kyTabWarning=kyFallbackNotice(kyTabNotice,'ky-tab-warning');
}
function kyClearTabWarning(){
  kyTabNotice='';
  kyTabWarning?.remove();kyTabWarning=null;
}
function kyPreviousWorker(r){
  if(!kyTab.kyQueueToken||kyOwn(r))return false;
  globalThis.__kyQueueController?.stop();
  return true;
}
// Parent watchdog and other observers use the same two-step check. A sleeping
// worker gets a chance to run even when the manager's timers resume first.
function kyObserve(r,limit){
  if(!kyActive(r)||kyOwn(r)||r.waitingAt||Date.now()-r.lastAlive<=limit)return;
  const now=Date.now();
  const unchanged=x=>x?.token===r.token&&x.ownerId===r.ownerId&&x.status===r.status&&
    x.phase===r.phase&&x.lastAlive===r.lastAlive&&x.needsSaveRefresh===r.needsSaveRefresh&&!x.waitingAt;
  if(!unchanged(kyProbe)){
    kyProbe={token:r.token,ownerId:r.ownerId,status:r.status,phase:r.phase,
      lastAlive:r.lastAlive,needsSaveRefresh:r.needsSaveRefresh,at:now,wakeUntil:0};
    kyTrace('heartbeat-late',r);
  }
  // Only this observer's own scheduling gap justifies extra time. The deadline
  // is fixed for this heartbeat, even across another suspension. No worker
  // heartbeat or queue state is written on the strength of an unverified tab.
  if(!kyProbe.wakeUntil&&kyObserverWakeAt-r.lastAlive>=KY_OBSERVER_GAP_MS&&
     now-kyObserverWakeAt<KY_WAKE_RECHECK_MS&&r.ownerId&&kyUnattended(r)&&!kyStopRequested(r)){
    kyProbe.wakeUntil=kyObserverWakeAt+KY_WAKE_RECHECK_MS;
    kyTrace('heartbeat-wake',r);
  }
  if(now-kyProbe.at<KY_RECHECK_MS||(now<kyProbe.wakeUntil&&!kyStopRequested(r)))return;
  const s=kyLoad(),live=s.run;
  if(!unchanged(live)||kyOwn(live)||Date.now()-live.lastAlive<=limit)return;
  kyProbe=null;
  const returning=kyReturning(live);
  live.status='error';live.interrupted=true;
  if(returning&&live.unitId&&live.courseKey&&live.lessonId)kyPending(live,false);
  kyLog(live,kyT('noHeartbeat',{phase:live.phase}));
  // Recheck the original snapshot at the write boundary as well. A worker
  // may have refreshed while we were formatting the interrupted result.
  if(kySave(s,{guard:unchanged}))kyTrace('heartbeat-timeout',live);
}
function kyParentWatchdog(){
  const r=kyLoad().run;
  kySyncWake(r);
  if(!r||r.token!==kyChildToken||!kyChild||kyChild.closed||kyOwn(r))return;
  kyObserve(r,kyGrace(120000,240000));
  if(!r.interrupted&&['error','stopped','complete','partial'].includes(r.status))kyChild.close();
}
function kySetupUI(){
  const optional=(name,fn)=>{
    try{fn();}catch{
      kyTrace(name+'-failed',kyLoad().run);
      if(name==='panel'){kyRender=()=>{};kyFallbackNotice('initFailed');}
    }
  };
  optional('wake',kyInstallWake);
  optional('panel',()=>{kyMountPanel();kyTrace('panel-ready',kyLoad().run);});
  optional('menu',()=>GM_registerMenuCommand(kyT('menu.open'),()=>kyPanelOpen(true)));
  const listen=(key,fn)=>optional('listener',()=>GM_addValueChangeListener(key,fn));
  listen('kyungnam-queue-settings',(_key,_old,prefs)=>{kySetLang(prefs?.lang);kySyncWake();kyRenderSafe();});
  listen(KY_CONFIRM,()=>kyRenderSafe());
  listen(KY_TRACE,()=>{try{kyRenderTrace();}catch{}});
  listen(KY_HOLD,()=>{if(kyOwn(kyLoad().run))kyAdvance();kyRenderSafe();});
  listen(KY_STOP,()=>{if(kyOwn(kyLoad().run))kyAdvance();});
  listen(KY_STORE,()=>{
    const live=kyLoad().run;
    if(!kyActive(live))kyClearTabWarning();
    if(live?.task==='play'&&kyActive(live))kyOptIn=false;
    kyPreviousWorker(live);kySyncWake(live);kyRenderSafe();
    if(live?.status==='stopping'&&kyOwn(live))kyAdvance();
  });
}
// Re-read transiently empty tab metadata after navigation. A DOM match only
// permits another read. It never supplies an owner or extends the heartbeat.
let kyPageAway=false;
function kyExpectedArrival(r){
  if(!kyActive(r)||!r.ownerId||!r.token)return false;
  const page=kyPageName();
  if(kyReturning(r))return ['home','course','detail','player'].includes(page);
  if(page==='home')return ['home-initial','home-next','course'].includes(r.phase);
  if(page==='course')return ['course','confirm-lesson','blocked-save','playing','attendance-wait'].includes(r.phase);
  if(page==='detail')return kySameDetail(r)&&['detail','opening','playing','attendance-wait','blocked-save'].includes(r.phase);
  return page==='player'&&r.task==='play'&&['opening','playing','attendance-wait','blocked-save'].includes(r.phase);
}
function kyBoot(){
  if(globalThis.__kyQueueBooted)return;
  globalThis.__kyQueueBooted=true;
  kySetLang(kyPrefs().lang);
  try{kyInstallDialogGuard();}catch{kyTrace('dialog-init-failed',kyLoad().run);}
  try{kyInstallAttendanceHook();}catch{kyTrace('hook-init-failed',kyLoad().run);}
  const token=new URL(location.href).hash.match(/^#kyq-worker=([0-9a-f-]+)$/)?.[1];
  const arrival=kyLoad().run;
  const expected=kyExpectedArrival(arrival);
  const sameTarget=r=>kyActive(r)&&['token','ownerId','phase','courseKey','lessonId','unitId','changedAt'].every(k=>r[k]===arrival[k]);
  let initialized=false,accepted=false,attempt=0,epoch=0,retryTimer;
  const setup=()=>{
    if(initialized)return;
    initialized=true;
    // These two timers can resume in either order. A stale worker heartbeat
    // alone cannot establish that the observing document also slept.
    let lastTick=Date.now();
    const tick=fn=>()=>{
      if(kyPageAway)return;
      const now=Date.now();
      if(now-lastTick>=KY_OBSERVER_GAP_MS)kyObserverWakeAt=now;
      lastTick=now;
      fn();
    };
    setInterval(tick(()=>{if(accepted)kyAdvance();}),2000);
    setInterval(tick(kyParentWatchdog),5000);
    kySetupUI();
  };
  function finish(){
    accepted=true;
    clearTimeout(retryTimer);
    kyClearTabWarning();
    setup();kySyncWake();kyRenderSafe();
  }
  function retry(reason,r,failed=false){
    const delay=KY_TAB_DELAYS[attempt-1];
    // A non-responsive extension is different from a successful, empty read.
    const again=delay!=null&&(!failed||attempt<3);
    kyTabNotice=again?'tabRetry':kyPageName()==='player'?'tabPlayerMissing':failed?'tabInitFailed':'tabUnknown';
    kyTrace(reason,r,null,{attempt,retryMs:again?delay:0});
    setup();kyRenderSafe();
    if(!again){kyWarnTab();return;}
    const generation=epoch;
    clearTimeout(retryTimer);
    retryTimer=setTimeout(()=>{if(epoch===generation)readTab();},delay);
  }
  function bind(info){
    const r=kyLoad().run;
    const tab={...(info||{})};
    // A manager may reload while its worker moves on to another phase.
    if(tab.kyManagerToken&&tab.kyManagerToken===r?.token){
      kyTab={kyManagerToken:tab.kyManagerToken};
      kyTrace('tab-manager',r);finish();return;
    }
    if(expected&&!sameTarget(r)){finish();return;}
    // Only a newly launched work tab can create an identity. The hash is
    // not a fallback when a previously assigned identity is unavailable.
    const initial=!!token&&token===arrival?.token&&token===r?.token&&!arrival.ownerId&&
      !r.ownerId&&kyActive(r)&&!tab.kyManagerToken&&!tab.kyQueueToken;
    if(initial){
      tab.kyQueueId=tab.kyQueueId||crypto.randomUUID();
      tab.kyQueueToken=token;
      try{GM_saveTab(tab);}catch{
        kyTabNotice='tabInitFailed';kyTrace('tab-save-failed',r);setup();kyRenderSafe();kyWarnTab();return;
      }
      const fresh=kyLoad();
      const unclaimed=x=>kyActive(x)&&x.token===token&&!x.ownerId;
      if(!unclaimed(fresh.run)){finish();return;}
      fresh.run.ownerId=tab.kyQueueId;fresh.run.lastAlive=Date.now();
      if(!kySave(fresh,{guard:unclaimed})){finish();return;}
    }
    const live=kyLoad().run;
    if(expected&&!sameTarget(live)){finish();return;}
    const matches=!tab.kyManagerToken&&!!live?.token&&!!live.ownerId&&tab.kyQueueToken===live.token&&tab.kyQueueId===live.ownerId;
    if(matches)kyTab=tab;
    kyTrace('tab-callback',live);
    if(!matches){
      const foreign=tab.kyManagerToken||(tab.kyQueueToken&&tab.kyQueueToken!==live?.token)||
        (tab.kyQueueId&&tab.kyQueueId!==live?.ownerId);
      if(expected&&!foreign){retry('tab-missing',live);return;}
      if(expected)kyTrace('tab-mismatch',live);
      finish();return;
    }
    if(attempt>1)kyTrace('tab-recovered',live,null,{attempt});
    if(live.waitingAt){
      const current=kyLoad();
      if(kyOwn(current.run)&&kyActive(current.run)){
        current.run.waitingAt=0;current.run.lastAlive=current.run.changedAt=Date.now();kySave(current);
      }
    }
    finish();kyAdvance();
  }
  function readTab(){
    if(accepted||kyPageAway||attempt>KY_TAB_DELAYS.length)return;
    if(expected&&attempt&&!sameTarget(kyLoad().run)){finish();return;}
    const turn=++attempt,generation=epoch;
    let called=false,timedOut=false;
    const stale=()=>accepted||kyPageAway||generation!==epoch;
    const fail=reason=>{
      if(!stale()&&turn===attempt)retry(reason,kyLoad().run,true);
    };
    try{
      GM_getTab(info=>{
        if(called||stale())return;
        called=true;
        // A timed-out callback may still prove ownership, but an old empty
        // reply must not schedule a second set of retries.
        if(timedOut||turn!==attempt){
          const provenWorker=expected&&info?.kyQueueToken===arrival.token&&info.kyQueueId===arrival.ownerId;
          const manager=!!info?.kyManagerToken&&info.kyManagerToken===arrival?.token;
          const launching=!!token&&token===arrival?.token&&!arrival.ownerId;
          if(!provenWorker&&!manager&&!launching)return;
        }
        try{bind(info);}catch{fail('tab-init-failed');}
      });
    }catch{called=true;fail('tab-read-failed');}
    if(!called)setTimeout(()=>{
      if(!called){timedOut=true;fail('tab-callback-timeout');}
    },5000);
  }
  // A cached document can wake after its old callbacks have already expired.
  window.addEventListener?.('pagehide',()=>{kyPageAway=true;epoch++;clearTimeout(retryTimer);});
  window.addEventListener?.('pageshow',event=>{
    if(!event.persisted)return;
    kyPageAway=false;
    kyTrace('pageshow',kyLoad().run);
    if(!accepted){attempt=0;readTab();return;}
    kyAdvance();
  });
  readTab();
}


// A screen wake lock belongs to this document. Never store the sentinel in GM
// or treat a different tab's visible/held status as proof for the current tab.
let kyWakeStatus='idle';
const {install:kyInstallWake,sync:kySyncWake}=(()=>{
  let installed=false,away=false,token=null,held=null,pending=null;
  let retryAt=0,failures=0,heldAt=0;
  function display(status){
    if(kyWakeStatus===status)return;
    kyWakeStatus=status;
    if(['held','denied','released','unavailable'].includes(status)){
      try{kyTrace('wake-'+status,kyLoad().run);}catch{}
    }
    kyRenderSafe();
  }
  function release(lock){
    if(!lock||lock.released)return;
    try{Promise.resolve(lock.release()).catch(()=>{});}catch{}
  }
  function clear(status){
    const old=held;
    token=held=pending=null;retryAt=failures=heldAt=0;
    release(old);
    if(status)display(status);
  }
  function inactive(r){
    if(kyPrefs()?.wakeLock===false)return 'off';
    if(!r?.token||!kyActive(r)||r.interrupted||r.task!=='play')return 'idle';
    if(!kyOwn(r)&&kyChildToken!==r.token&&kyTab.kyManagerToken!==r.token)return 'idle';
    if(away||globalThis.document?.visibilityState!=='visible')return 'hidden';
    return null;
  }
  function defer(reason){
    // The existing five-second watchdog checks retryAt. Avoid prompt loops if
    // the OS is saving power or a site policy denies this API.
    retryAt=Date.now()+Math.min(300000,(reason==='released'?5000:60000)*2**Math.min(failures++,6));
    display(reason);
  }
  function lost(lock){
    if(held!==lock)return;
    held=null;
    if(Date.now()-heldAt>=30000)failures=0;
    defer('released');
    sync();
  }
  async function acquire(api,request){
    let lock;
    try{
      lock=await api.request('screen');
      // The permission response can arrive after stop, pagehide or a new run.
      if(pending!==request){release(lock);return;}
      const r=kyLoad().run,reason=inactive(r);
      if(reason||r.token!==token){
        release(lock);clear(reason||'idle');return;
      }
      if(!lock||typeof lock.release!=='function')throw Error();
      pending=null;
      if(lock.released){defer('released');return;}
      held=lock;heldAt=Date.now();
      lock.addEventListener('release',()=>lost(lock),{once:true});
      display('held');
    }catch{
      if(pending!==request&&held!==lock){release(lock);return;}
      held=pending=null;
      release(lock);defer('denied');
    }
  }
  function sync(run){
    if(!installed)return;
    try{
      const r=run===undefined?kyLoad().run:run;
      const reason=inactive(r);
      if(reason){clear(reason);return;}
      if(token!==r.token){clear();token=r.token;}
      if(held){if(held.released)lost(held);return;}
      if(pending){
        if(Date.now()-pending.at>15000){pending=null;defer('denied');}
        return;
      }
      if(Date.now()<retryAt)return;
      const api=globalThis.navigator?.wakeLock??(typeof unsafeWindow!=='undefined'?unsafeWindow.navigator?.wakeLock:null);
      if(typeof api?.request!=='function'){display('unavailable');return;}
      const request={at:Date.now()};
      pending=request;
      display('requesting');
      void acquire(api,request);
    }catch{clear('unavailable');}
  }
  function install(){
    if(installed)return;
    installed=true;
    globalThis.document?.addEventListener?.('visibilitychange',()=>sync());
    window.addEventListener?.('pagehide',()=>{away=true;clear('hidden');});
    window.addEventListener?.('pageshow',()=>{away=false;sync();});
    sync();
  }
  return {install,sync};
})();


// A result belongs to one course, lesson and video, even when titles repeat.
const kyResultKey=(r,id=r.unitId)=>JSON.stringify([r.courseKey,r.lessonId,id]);
const kyCanRecheck=(r,x)=>kyUnattended(r)&&x?.status==='unknown'&&x.readFailed===true&&!x.retried;
function kyPending(r,verifiedPage=true){
  r.results??={};
  const key=kyResultKey(r);
  if(verifiedPage&&(!r.results[key]||r.results[key].status==='retrying'))kyTrace('pending',r);
  if(r.results[key]?.status==='retrying')r.results[key].status='pending';
  r.results[key]??={courseKey:r.courseKey,lessonId:r.lessonId,unitId:r.unitId,title:r.before?.title,status:'pending'};
}
let kyChecking=false;
function kyReview(state,finishCourse){
  const r=state.run;
  const pending=Object.values(r.results||{}).filter(x=>x.status==='pending');
  if(pending.length<=(finishCourse?0:1))return false;
  const item=pending[0],key=kyResultKey(item);
  kyChecking=true;
  r.lastAlive=Date.now();kySave(state);
  (async()=>{
    let status='unknown',timer,readFailed=false;
    try{
      if(item.courseKey!==r.courseKey||readLmsPage().courseKey!==item.courseKey)throw Error();
      // A failed read can be checked against a fresh list later. Conflicting
      // course or video IDs must never qualify for an automatic retry.
      const u=await Promise.race([kyReadAttendance(item),new Promise((_,reject)=>{timer=setTimeout(reject,11000);})])
        .catch(()=>{readFailed=true;});
      if(readLmsPage().courseKey===item.courseKey&&u?.id===item.unitId&&Number.isFinite(u.percent)&&u.percent>=0&&u.percent<=100)
        status=u.percent===100?'done':'incomplete';
    }catch{}finally{clearTimeout(timer);kyChecking=false;}
    const s=kyLoad(),live=s.run;
    if(!kyOwn(live)||live.token!==r.token||live.status!=='running'||kyStopRequested(live)||live.results?.[key]?.status!=='pending')return;
    live.results[key].status=status;
    if(readFailed&&kyUnattended(live)&&!live.secondPass)live.results[key].readFailed=true;
    kyLog(live,kyT(status)+' · '+(item.title||item.unitId));kySave(s);
    if(finishCourse)kyNextCourse(s);else kyAdvance();
  })();
  return true;
}


const KY_CONFIRM='kyungnam-round-confirm';
const kyEnabled=r=>!!r&&r.status==='running'&&GM_getValue(KY_CONFIRM,'')===r.token;
let kyOptIn=false;
const kySensitive=/로그인|인증|비밀번호|기기|브라우저|보안|권한|결제|삭제|제출|탈퇴|초기화|계정|다른 장치|로그아웃|접속|login|sign.?in|sign.?out|auth|verif|device|password|permission|delete|reset|payment|submit|captcha|account|security|otp|登录|退出登录|验证|密码|删除|安全|授权|设备|提交|支付|账号|重置/i;
function kyDialogBackground(){
  return kyHidden()||globalThis.document?.hasFocus?.()===false;
}
function kyDialogKind(text,exiting){
  if(/다른\s*(?:기기|장치|브라우저)|(?:other|another) (?:device|browser)|其他(?:设备|浏览器)/i.test(text))return 'device';
  if(/^출석인정기간이 지나 출석시간으로 인정되지 않습니다\. 그래도 학습 하겠습니까\?$/.test(text))return 'expired';
  if(kySensitive.test(text)||/(https?:|www\.)/i.test(text))return 'sensitive';
  const routine=exiting
    ? /^(?:end this (?:video|lesson)|结束(?:本节)?(?:视频|学习)|(?:학습|수강)을 종료하시겠습니까)[?？]$/i
    : /^(?:play this (?:video|lesson)|播放(?:本节)?视频|(?:학습|수강)을 시작하시겠습니까)[?？]$/i;
  return routine.test(text)?'routine':'unknown';
}
function kyRetryOpen(automatic=false){
  const s=kyLoad(),r=s.run;
  if(!r?.openPrompt||r.phase!=='opening'||!kyOwn(r)||!r.ownerId||r.status!=='running'||
    r.waitingAt||kyStopRequested(r)||!kySameDetail(r))return false;
  const held=r.openPrompt;
  if(automatic){
    const deviceDue=held.kind==='device'&&held.retryAt&&Date.now()>=held.retryAt&&
      (r.deviceRetries||0)<KY_DEVICE_DELAYS.length;
    const justAuthorized=held.kind==='routine'&&held.deferAt&&kyEnabled(r);
    if(!kyUnattended(r)||(!deviceDue&&!justAuthorized))return false;
  }else if(kyDialogBackground())return false;
  const unit=kyOpeningUnit(r);
  if(!unit||!Number.isFinite(unit.percent)||unit.percent<0||unit.percent>=100)return false;
  const guard=kyOpeningGuard(r);
  delete r.openPrompt;
  r.manualOpen=!automatic;
  if(automatic&&held.kind==='device')r.deviceRetries=(r.deviceRetries||0)+1;
  r.before=unit;r.changedAt=r.lastAlive=Date.now();
  kyLog(r,kyT(automatic?'retryAutomatic':'retryOpen')+' · '+unit.title);
  if(!kySave(s,{guard})||r.status!=='running')return false;
  kyTrace(automatic?'opening-auto-retry':'dialog-retry',r);
  try{kyDispatchOpen(r);return true;}
  catch{
    const current=kyLoad(),live=current.run;
    if(kyOpeningGuard(r)(live)){
      live.openPrompt=held;kyLog(live,kyT('retryChanged'));kySave(current);
    }
    return false;
  }
}
function kyInstallDialogGuard(){
  if(globalThis.__kyDialogGuard)return;
  const original=unsafeWindow.confirm;
  const guard=function(message){
    const state=kyLoad(),r=state.run;
    const manual=()=>original.call(unsafeWindow,message);
    if(!kyOwn(r)||!r.ownerId||Date.now()-r.lastAlive>300000||!kyActive(r))return manual();
    let page;
    try{page=readLmsPage();}catch{return manual();}
    // While waiting, unassociated site prompts (for example from another
    // button) must not be interpreted as answers for the queued unit.
    if(page.courseKey!==r.courseKey||r.openPrompt||(page.kind==='player'&&kyWrongVideo(page,r)))return manual();
    const text=normalizeConfirm(message);
    const exiting=page.kind==='player'&&['verify','blocked-save','stopping-save'].includes(r.phase);
    const opening=page.kind==='detail'&&page.lessonId===r.lessonId&&r.phase==='opening';
    const kind=kyDialogKind(text,exiting),optIn=kyEnabled(r);
    const info={kind,optIn,background:kyDialogBackground()};
    const trace=(event,run)=>kyTrace('dialog-'+event,run,null,info);
    if(opening&&kind==='expired'&&r.skipExpired&&r.status==='running'&&!kyStopRequested(r)){
      trace('expired-skip',r);
      if(!r.ignored.includes(r.lessonId)){
        r.ignored.push(r.lessonId);
        r.issues.push({courseKey:r.courseKey,lessonId:r.lessonId,expired:true,message:'已过期，按设置跳过'});
      }
      delete r.openPrompt;
      kyLog(r,kyT('expiredPrompt'));kyNavigate(state,KY_COURSE,'course');return false;
    }
    const known=kyConfirmPolicies.some(p=>p.until>=Date.now()&&p.match(text));
    const safe=(opening||exiting)&&Date.now()-(exiting?r.exitClickAt:r.changedAt)<30000&&
      text.length>0&&text.length<300&&kind!=='sensitive'&&kind!=='device';
    if(safe&&(known||(optIn&&kind==='routine'&&!kyStopRequested(r)))){
      trace('auto',r);kyLog(r,kyT('accepted')+' · '+r.phase);return kySave(state);
    }
    // Return a negative answer to the original site call while a nonmodal
    // reminder is scheduled. A retry always starts a new normal opening.
    if(opening&&kyScheduleOpening(state,kind,text,info))return false;
    r.waitingAt=Date.now();
    kyLog(r,kyT('manual')+' · '+kyT('prompt.'+kind)+' · '+r.phase);
    if(!kySave(state))return false;
    trace('manual',r);
    let answer=false,failed=false;
    try{answer=manual()===true;}catch{failed=true;}
    const s=kyLoad(),live=s.run;
    // Stop/reset in the manager takes priority over a late answer.
    if(!kyOwn(live)||live.token!==r.token||!kyActive(live)||live.phase!==r.phase||
      live.unitId!==r.unitId||live.lessonId!==r.lessonId||live.courseKey!==r.courseKey)return false;
    const now=Date.now(),elapsed=Math.max(0,now-r.waitingAt);
    live.waitingAt=0;live.lastAlive=now;live.changedAt=now;
    for(const k of ['stopAt','attendanceWaitStartedAt','attendanceLastProgressAt','lastMediaTick','courseClickAt'])
      if(live[k])live[k]+=Math.min(elapsed,Math.max(0,now-live[k]));
    if(exiting)live.exitClickAt=now;
    info.elapsedMs=elapsed;
    info.background=info.background||kyDialogBackground();
    if(opening&&(live.status!=='running'||kyStopRequested(live))){
      trace('stopped',live);kySave(s);return false;
    }
    if(answer){
      // A genuine affirmative answer to a device prompt is a user decision.
      // Let the site process it. Never manufacture a positive answer here.
      trace('accepted',live);delete live.openPrompt;kyLog(live,kyT('resume')+' · '+kyT('prompt.'+kind));
    }else if(opening&&(info.background||failed)){
      // Browsers can suppress background confirm() and return false. Never
      // infer consent, retry automatically, or discard the rest of the run.
      trace(failed?'failed':'unanswered',live);
      live.openPrompt={at:now,kind};
      kyLog(live,kyT('prompt.'+kind)+' · '+kyT('promptPending'));
    }else{
      trace(failed?'failed':'negative',live);
      live.status=opening?'stopped':'error';
      kyLog(live,kyT('prompt.'+kind)+' · '+kyT('notConfirmed'));
      globalThis.__kyQueueController?.stop();
    }
    return kySave(s)&&answer&&(!opening||live.status==='running');
  };
  globalThis.__kyDialogGuard={original,guard};
  unsafeWindow.confirm=guard;
}


// Only new playback runs opt into this policy. Old runs keep their original behavior.
const KY_DEVICE_DELAYS=[60000,180000,300000];
const KY_OPEN_GRACE=30000;
const KY_OPEN_RENDER_MS=20000;
const kyUnattended=r=>r?.unattended===true&&r.task==='play'&&r.status==='running';
const kyRetryable=x=>!!x&&!x.retried&&(x.status==='incomplete'||x.status==='deferred');
function kyOpeningGuard(r){
  const {token,ownerId,courseKey,lessonId,unitId,changedAt,openPrompt}=r;
  return live=>!!ownerId&&kyOwn(live)&&live.token===token&&live.ownerId===ownerId&&
    live.status==='running'&&live.phase==='opening'&&!live.waitingAt&&!kyStopRequested(live)&&
    live.courseKey===courseKey&&live.lessonId===lessonId&&live.unitId===unitId&&
    live.changedAt===changedAt&&live.openPrompt?.at===openPrompt?.at&&
    live.openPrompt?.kind===openPrompt?.kind&&live.openPrompt?.loadingUntil===openPrompt?.loadingUntil;
}
function kyOpeningSnapshot(r){
  if(!kySameDetail(r)||r.lessonExpired||kyPastDeadline(r,Date.now())||!/^\d+$/.test(r.unitId)||r.before?.id!==r.unitId)return null;
  try{
    const page=readLmsPage();
    assertCourseScope(page.courseKey,r);
    if(page.kind!=='detail'||page.courseKey!==r.courseKey||page.lessonId!==r.lessonId)return null;
    if(!page.units.length)return {loading:true};
    const matches=page.units.filter(u=>u.id===r.unitId);
    if(matches.length!==1)return null;
    return matches[0].percent==null?{loading:true}:{unit:matches[0]};
  }catch{return null;}
}
function kyOpeningUnit(r){return kyOpeningSnapshot(r)?.unit||null;}
// A notification of a competing session is never permission to disconnect it.
// Recognize only the exact message. Combined security or unknown prompts remain manual.
function kyScheduleOpening(s,kind,text,info){
  const r=s.run;
  if(!kyUnattended(r)||r.manualOpen||!kySameDetail(r)||kyStopRequested(r)||r.waitingAt)return false;
  const device=kind==='device'&&/^다른 기기나 브라우저에서 강의를 시청 중입니다\. 연결을 해제하고 시청\s*하시겠습니까\?$/.test(text);
  const routine=kind==='routine'&&!info.optIn;
  if(!device&&!routine)return false;
  const guard=kyOpeningGuard(r),now=Date.now();
  const delay=device?KY_DEVICE_DELAYS[r.deviceRetries||0]:null;
  const prompt={kind,at:now};
  if(delay)prompt.retryAt=now+delay;
  if(routine)prompt.deferAt=now+KY_OPEN_GRACE;
  r.openPrompt=prompt;r.lastAlive=now;
  kyLog(r,kyT(routine?'deferPrompt':delay?'deviceRetry':'deviceHold'));
  if(kySave(s,{guard}))kyTrace(routine?'opening-grace':delay?'device-wait':'device-hold',r,null,info);
  return true;
}
function kyHoldOpening(s){
  const r=s.run,guard=kyOpeningGuard(r);
  r.openPrompt={at:Date.now(),kind:r.openPrompt?.kind==='loading'?'unknown':r.openPrompt?.kind||'unknown'};
  r.lastAlive=Date.now();
  kyLog(r,kyT('retryChanged'));kySave(s,{guard});
}
// During an AJAX refresh the verified detail can temporarily contain no
// buttons or an empty progress badge. Keep the original decision and deadline
// across ticks and reloads. Never use the previous percentage to take action.
function kyWaitOpening(s,reload=false){
  const r=s.run,guard=kyOpeningGuard(r),now=Date.now(),p=r.openPrompt;
  if(r.manualOpen){kyHoldOpening(s);return;}
  if(p?.loadingUntil){
    if(now-r.lastAlive>=5000){r.lastAlive=now;kySave(s,{guard});}
    return;
  }
  r.openPrompt={...(p||{at:now,kind:'loading',reload}),loadingUntil:now+KY_OPEN_RENDER_MS,
    loadingTarget:kyResultKey(r),loadingAt:r.changedAt};
  r.lastAlive=now;kyLog(r,kyT('openingLoading'));kySave(s,{guard});
}
function kyDeferOpen(s,reason,reload=false){
  const r=s.run;
  if(!kyUnattended(r)||r.phase!=='opening'||!kyOwn(r)||kyStopRequested(r)||r.waitingAt)return;
  const guard=kyOpeningGuard(r),snapshot=kyOpeningSnapshot(r),unit=snapshot?.unit;
  if(snapshot?.loading){kyWaitOpening(s,reload);return;}
  if(!unit||!Number.isFinite(unit.percent)||unit.percent<0||unit.percent>100){
    kyHoldOpening(s);return;
  }
  const key=kyResultKey(r),prior=r.results?.[key];
  if(prior&&prior.status!=='retrying'){kyHoldOpening(s);return;}
  const final=!!(r.secondPass||prior?.retried);
  const status=unit.percent===100?'done':final?'skipped':'deferred';
  const message=kyT(status==='done'?'done':final?'openSkipped':reason);
  r.results??={};
  r.results[key]={courseKey:r.courseKey,lessonId:r.lessonId,unitId:r.unitId,title:unit.title,
    status,retried:final,...(status==='done'?{}:{message})};
  delete r.openPrompt;
  r.phase='detail';r.changedAt=r.lastAlive=Date.now();
  kyLog(r,message+' · '+(unit.title||unit.id));
  if(!kySave(s,{guard})||r.status!=='running')return;
  kyTrace('opening-'+status,r);
  // A timed-out navigation can still deliver a late callback to the old
  // document. Discard it before choosing any other unit.
  if(reload){kyReloadAt=Date.now();location.reload();}
}
function kyDispatchOpen(r){
  const guard=kyOpeningGuard(r);
  if(!guard(kyLoad().run))return;
  // Refresh only the existing worker's tab metadata before the document
  // changes. Never derive a missing worker identity from shared run data.
  try{GM_saveTab({...kyTab});}catch{kyTrace('tab-refresh-failed',r);}
  if(!guard(kyLoad().run)||kyPastDeadline(r,Date.now()))return;
  try{clickVideoUnit(r.unitId,r.lessonExpired);}
  catch(error){
    const current=kyLoad();
    if(!guard(current.run))return;
    if(!kyUnattended(current.run))throw error;
    kyDeferOpen(current,'deferTimeout');
  }
}
function kyScheduledOpening(s,now){
  const r=s.run,p=r.openPrompt;
  if(!kyUnattended(r)||!p)return false;
  if(p.loadingUntil){
    if(now>=p.loadingUntil||r.manualOpen||p.loadingTarget!==kyResultKey(r)||p.loadingAt!==r.changedAt){
      kyHoldOpening(s);return true;
    }
    if(p.kind==='loading'){kyDeferOpen(s,'deferTimeout',p.reload);return true;}
  }
  const due=p.kind==='device'&&p.retryAt&&now>=p.retryAt;
  const ordinary=p.kind==='routine'&&p.deferAt;
  if(due||(ordinary&&kyEnabled(r))){
    const snapshot=kyOpeningSnapshot(r);
    if(snapshot?.loading)kyWaitOpening(s);
    else if(snapshot?.unit?.percent===100)kyDeferOpen(s,'deferTimeout');
    else if(!snapshot?.unit||!kyRetryOpen(true))kyHoldOpening(s);
    return true;
  }
  if(ordinary&&now>=p.deferAt){kyDeferOpen(s,'deferPrompt');return true;}
  if(ordinary&&p.loadingUntil){
    // Authorization was revoked before the original deferral became due.
    const guard=kyOpeningGuard(r);
    r.openPrompt={kind:p.kind,at:p.at,deferAt:p.deferAt};
    r.lastAlive=now;kySave(s,{guard});return true;
  }
  return false;
}
function kyFinishDeferred(r,courseKey){
  for(const x of Object.values(r.results||{})){
    if(x.status==='deferred'&&(!courseKey||x.courseKey===courseKey)){
      x.status='skipped';x.message=kyT('openNotRetried');
    }
  }
}


// The list shows Korean local time, often without a year. Never use Date.parse
// on display text or the time zone of the computer running the queue.
const KY_KST=9*3600000;
function kyDeadline(text,now=Date.now()){
  const raw=String(text||'').normalize('NFKC').trim().replace(/\s+/g,' ');
  const m=raw.match(/^(?:(\d{4})\s*(?:년|[.\/-])\s*)?(\d{1,2})\s*(?:월|[.\/-])\s*(\d{1,2})(?:\s*일|\.)?\s*(?:\(([일월화수목금토])\))?\s*(?:(오전|오후|AM|PM)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?$/i);
  if(!m||m[5]&&m[9])return null;
  const month=Number(m[2]),day=Number(m[3]),weekday=m[4],period=(m[5]||m[9]||'').toUpperCase();
  let hour=Number(m[6]||0);
  const minute=Number(m[7]||0),second=Number(m[8]||0);
  if(month<1||month>12||day<1||day>31||minute>59||second>59||hour>23)return null;
  if(period){
    if(hour<1||hour>12)return null;
    hour=hour%12+(['오후','PM'].includes(period)?12:0);
  }
  const ref=new Date(now+KY_KST).getUTCFullYear();
  const years=m[1]?[Number(m[1])]:[ref,ref-1,ref+1];
  const dates=[];
  for(const year of years){
    const stamp=Date.UTC(year,month-1,day,hour,minute,second);
    const local=new Date(stamp);
    if(local.getUTCMonth()!==month-1||local.getUTCFullYear()!==year)continue;
    // A date without a clock is usable through the end of that local day.
    dates.push({stamp:stamp-KY_KST+(m[6]?0:86400000),day:local.getUTCDay()});
  }
  const closest=(a,b)=>Math.abs(a.stamp-now)-Math.abs(b.stamp-now);
  const matched=weekday&&dates.filter(d=>'일월화수목금토'[d.day]===weekday);
  return (matched?.length?matched:dates).sort(closest)[0]?.stamp??null;
}
const kyPastDeadline=(l,now)=>Number.isFinite(l?.dueAt)&&l.dueAt<=now;
const kyByDeadline=(a,b)=>(a.dueAt??Infinity)-(b.dueAt??Infinity)||0;
function kyNewPlan(r){
  // Indexed by the portal order. Lesson and video numbers can repeat across courses.
  r.plan={stage:'scan',rows:r.courseKeys.map(key=>({key,state:'pending',ignored:[]}))};
  kyLog(r,kyT('plan.scan',{n:1,total:r.courseKeys.length}));
}
// A course can first render only some weeks. Give missing lessons the same
// bounded wait as an empty list. Never open one by its cached URL.
function kyPlanLoading(state,page,now){
  const r=state.run;
  if(r.plan?.stage!=='play')return false;
  const present=new Set(page.lessons.map(l=>l.id));
  const previous=state.catalog[r.courseKey]?.lessons||[];
  const absent=previous.filter(l=>!present.has(l.id)&&l.available&&!l.expired&&
    l.videoCompletion==='incomplete'&&!r.ignored.includes(l.id)&&
    !(r.phase==='confirm-lesson'&&r.lessonId===l.id));
  if(absent.length&&kyWaitForRows(state,now))return true;
  r.issues=r.issues.filter(x=>x.courseKey!==r.courseKey||!x.missing||!present.has(x.lessonId));
  for(const l of absent){
    if(kyPastDeadline(l,now))kyRecordSkipped(r,r.courseKey,l,true);
    else r.issues.push({courseKey:r.courseKey,lessonId:l.id,missing:true,title:l.title,message:kyT('plan.missing')});
  }
  return false;
}
function kyPlanRead(r,page,now){
  const row=r.plan.rows[r.courseIndex];
  if(row?.key!==page.courseKey)throw new Error(kyT('wrongVideo'));
  row.state='ready';
  for(const l of page.lessons){
    l.dueAt=kyDeadline(l.deadline,now);
    if(kyPastDeadline(l,now))l.expired=true;
  }
}
// Compute the order only from this run's successfully scanned lists. URLs are
// never taken from another course's cached list. Re-read the winner on arrival.
function kyRank(state,now=Date.now()){
  const r=state.run,items=[];
  if(!r?.plan)return items;
  for(const row of r.plan.rows){
    if(row.state!=='ready')continue;
    const ignored=new Set(row.key===r.courseKey?r.ignored:row.ignored);
    for(const l of state.catalog[row.key]?.lessons||[]){
      if(l.courseKey!==row.key||ignored.has(l.id)||l.videoCompletion!=='incomplete'||
        l.available!==true||l.expired||kyPastDeadline(l,now))continue;
      items.push(l);
    }
  }
  return items.sort(kyByDeadline);
}
function kyRecordSkipped(r,key,l,expired){
  const existing=r.issues.find(x=>x.courseKey===key&&x.lessonId===l.id&&(x.expired||x.unavailable));
  if(existing&&!!existing.expired===expired)return;
  if(existing)r.issues.splice(r.issues.indexOf(existing),1);
  const message=expired?'已过期，按设置跳过':'未开放或状态未知';
  r.issues.push({courseKey:key,lessonId:l.id,message,...(expired?{expired:true}:{unavailable:true})});
  if(expired)kyLog(r,'已跳过过期课时：'+l.title);
}
function kyPlanRefresh(state,now){
  const r=state.run;
  for(const row of r.plan.rows){
    if(row.state!=='ready')continue;
    const ignored=new Set(row.key===r.courseKey?r.ignored:row.ignored);
    for(const l of state.catalog[row.key]?.lessons||[]){
      if(l.videoCompletion==='complete'||ignored.has(l.id))continue;
      if(kyPastDeadline(l,now))l.expired=true;
      if(l.expired||!l.available||l.videoCompletion!=='incomplete')kyRecordSkipped(r,row.key,l,!!l.expired);
    }
  }
}
function kyPlanGo(state,index,scan=false){
  const r=state.run,row=r.plan.rows[index],same=row.key===r.courseKey;
  r.plan.leaving=r.courseKey;
  r.courseIndex=index;r.courseKey=row.key;r.ignored=[...row.ignored];
  r.secondPass=!!row.secondPass;r.checkListAgain=false;
  r.lessonId=null;r.unitId=null;r.before=null;r.dueAt=null;r.lessonExpired=false;
  kyResetAttendance(r);
  if(scan)kyLog(r,kyT('plan.scan',{n:index+1,total:r.courseKeys.length}));
  kyNavigate(state,same?KY_COURSE:KY_HOME,same?'course':'home-next');
}
function kyPlanDispatch(state){
  const r=state.run,plan=r.plan,now=Date.now();
  if(kyStopRequested(r)||r.status!=='running'){kySave(state);return;}
  if(plan.stage==='scan'){
    if(r.courseIndex+1<plan.rows.length){kyPlanGo(state,r.courseIndex+1,true);return;}
    plan.stage=r.task==='play'?'play':'preview';
    if(plan.stage==='preview'){kyFinishQueue(state);return;}
    kyLog(r,kyT('plan.ready',{n:kyRank(state,now).length}));
  }
  kyPlanRefresh(state,now);
  const winner=kyRank(state,now)[0];
  if(!winner){
    // A deferred lesson can outlive the last normal candidate in its course.
    const review=plan.rows.findIndex(row=>row.state==='ready'&&r.issues.some(x=>x.noCheck&&x.courseKey===row.key));
    if(review>=0){kyPlanGo(state,review);return;}
    kyFinishQueue(state);return;
  }
  const index=r.courseKeys.indexOf(winner.courseKey);
  kyLog(r,kyT('plan.next')+' · '+(state.catalog[winner.courseKey]?.title||winner.courseKey)+' · '+winner.title+' · '+kyLessonMeta(winner).deadline);
  kyPlanGo(state,index);
}
function kyPlanLeave(state){
  const r=state.run,row=r.plan.rows[r.courseIndex];
  row.ignored=[...r.ignored];row.secondPass=!!r.secondPass;
  if(!r.plan.yielding){
    kyFinishDeferred(r,r.courseKey);
    if(row.state==='ready')row.state='done';
  }
  delete r.plan.yielding;
  kyPlanDispatch(state);
}
// No extra player tab. Finish the current lesson and flush its pending checks
// before a different card can change the LMS session.
function kyPlanChoose(state,page,now){
  const r=state.run;
  kyPlanRefresh(state,now);
  const eligible=makeQueue(page.lessons,{mode:r.mode,currentCourseKey:r.currentCourseKey,courseKey:r.courseKey,criterion:'video'})
    .filter(l=>!l.expired&&!r.ignored.includes(l.id)).sort(kyByDeadline);
  const first=eligible[0];
  if(!first)return first;
  const winner=kyRank(state,now)[0];
  if(!winner||winner.courseKey===r.courseKey)return first;
  // A page that rewrites its deadline on every visit must not bounce two
  // courses back and forth indefinitely. Reset when a lesson actually starts.
  r.plan.reorders=(r.plan.reorders||0)+1;
  if(r.plan.reorders>2*r.courseKeys.length)throw new Error(kyT('plan.changing'));
  r.plan.yielding=true;
  kyNextCourse(state);
  return null;
}


// Auto-resume is opt-out for new play runs. An older run without a policy
// keeps its original pause behavior even after an in-place userscript update.
const KY_HOLD='kyungnam-queue-hold-pause';
const KY_RESUME_CHECK=15000;
const KY_RESUME_DELAYS=[15,30,60,120,300];
function kyResumePolicy(p){
  return {enabled:p.autoResume!==false,delay:KY_RESUME_DELAYS.includes(p.resumeDelay)?p.resumeDelay:60,
    max:[1,2,3].includes(p.resumeAttempts)?p.resumeAttempts:3};
}
function kyCanHold(r){
  return r?.status==='running'&&r.phase==='playing'&&r.recovery?.stage==='waiting'&&
    (kyOwn(r)||r.token===kyChildToken||r.token===kyTab.kyManagerToken);
}
function kyHeld(r){
  const hold=GM_getValue(KY_HOLD,null);
  return !!r?.recovery&&hold?.token===r.token&&hold.id===r.recovery.id;
}
function kyHoldPause(id){
  const r=kyLoad().run;
  if(!kyCanHold(r)||r.recovery.id!==id||kyStopRequested(r))return;
  // A manager must not write a stale copy of the entire worker state.
  GM_setValue(KY_HOLD,{token:r.token,id});
  if(kyOwn(r))kyAdvance();
  kyRenderSafe();
}
function kyResumeStatus(r){
  const p=r.recovery;
  if(!p)return 'mediaPaused';
  if(p.stage==='manual')return p.reason;
  if(p.stage==='checking')return 'resume.checking';
  return kyHeld(r)?'resume.held':'resume.wait';
}
function kyWaitResume(r,now){
  const p=r.recovery;
  p.stage='waiting';p.due=now+r.resumePolicy.delay*1000;
  kyLog(r,kyT('resume.scheduled',{seconds:r.resumePolicy.delay,n:p.tries+1,max:r.resumePolicy.max}));
}
function kyManualResume(r,reason){
  const p=r.recovery;
  p.stage='manual';p.reason=reason;delete p.due;
  kyLog(r,kyT(reason));kyTrace('resume-manual',r);
}
function kyRecoveryTick(r,m,wasPaused){
  let p=r.recovery;
  if(!p&&r.paused&&r.resumePolicy?.enabled&&r.task==='play'&&
    globalThis.__kyQueueController?.samplePause){
    p=r.recovery={id:crypto.randomUUID(),tries:0,position:m.mediaTime};
    if(!r.lessonExpired&&!kyPastDeadline(r,Date.now()))kyWaitResume(r,Date.now());
    else kyManualResume(r,'resume.expired');
    return;
  }
  if(!p){
    if(r.paused&&!wasPaused)kyLog(r,kyT('mediaPaused'));
    else if(!r.paused&&wasPaused){r.attendanceLastCheckAt=0;kyLog(r,kyT('mediaResumed'));}
    return;
  }
  if(r.paused||m.seeking||!Number.isFinite(m.mediaTime)){
    if(Number.isFinite(m.mediaTime))p.position=m.mediaTime;
    return;
  }
  if(!Number.isFinite(p.position)||m.mediaTime<p.position){p.position=m.mediaTime;return;}
  // play() and the "playing" event may both succeed while the clock is frozen.
  if(m.mediaState!=='playing'||m.readyState<2||m.mediaTime<=p.position+.1)return;
  delete r.recovery;r.attendanceLastCheckAt=0;
  kyTrace('resume-moving',r);kyLog(r,kyT('mediaResumed'));
}
function kyResumeGuard(r){
  const {token,courseKey,lessonId,unitId,ownerId}=r;
  const {id,tries,stage}=r.recovery;
  return live=>kyOwn(live)&&live.token===token&&live.ownerId===ownerId&&live.status==='running'&&
    live.task==='play'&&live.phase==='playing'&&live.courseKey===courseKey&&live.lessonId===lessonId&&
    live.unitId===unitId&&!live.waitingAt&&!live.openPrompt&&!live.interrupted&&!live.attendanceExitStarted&&
    !kyStopRequested(live)&&live.recovery?.id===id&&live.recovery.tries===tries&&live.recovery.stage===stage;
}
function kyResumeMiss(guard,why){
  const s=kyLoad(),r=s.run;
  if(!guard(r))return;
  const blocked=why==='NotAllowedError'||why==='NotSupportedError'||why==='SecurityError';
  if(kyHeld(r))kyManualResume(r,'resume.held');
  else if(blocked)kyManualResume(r,'resume.denied');
  else if(r.recovery.tries>=r.resumePolicy.max)kyManualResume(r,'resume.limit');
  else kyWaitResume(r,Date.now());
  r.lastAlive=Date.now();
  if(kySave(s,{guard}))kyTrace(blocked?'resume-denied':'resume-miss',r);
}
function kyResumeAdvance(s,now){
  const r=s.run,p=r.recovery,ctl=globalThis.__kyQueueController;
  const guard=kyResumeGuard(r);
  if(!guard(kyLoad().run))return;
  if(p.stage==='waiting'&&(kyHeld(r)||r.lessonExpired||kyPastDeadline(r,now))){
    kyManualResume(r,kyHeld(r)?'resume.held':'resume.expired');kySave(s,{guard});return;
  }
  if(p.stage==='manual'||now<p.due){
    if(now-(r.lastPersistedHeartbeat||0)>5000){r.lastPersistedHeartbeat=now;kySave(s,{guard});}
    return;
  }
  if(ctl?.token!==r.token||!kyMediaGuard(r)())return;
  if(p.stage==='checking'){
    // On wake the media timer may not have sampled the current frame yet.
    ctl.refreshMedia();
    if(!guard(kyLoad().run))return;
    ctl.cancelStuck(p.id+':'+p.tries);
    kyResumeMiss(guard,'Timeout');return;
  }
  const sample=ctl.samplePause?.();
  if(sample&&!sample.paused){
    ctl.refreshMedia();
    const live=kyLoad();
    if(!guard(live.run)||live.run.paused)return;
    // A manual play just before the deadline might still be buffering. Don't
    // issue another play() on top of it or leave an expired countdown visible.
    kyManualResume(live.run,'resume.stalled');kySave(live,{guard});return;
  }
  p.stage='checking';p.tries++;p.due=now+KY_RESUME_CHECK;
  if(sample)p.position=sample.at;
  kyLog(r,kyT('resume.try',{n:p.tries,max:r.resumePolicy.max}));
  if(!kySave(s,{guard})||r.status!=='running')return;
  const match=kyResumeGuard(r);
  const allowed=()=>{
    const live=kyLoad().run;
    return match(live)&&live.paused&&!kyHeld(live)&&live.resumePolicy?.enabled&&
      !live.lessonExpired&&!kyPastDeadline(live,Date.now())&&live.recovery.tries<=live.resumePolicy.max;
  };
  if(!sample||!sample.resume(p.id+':'+p.tries,allowed,why=>kyResumeMiss(match,why))){
    kyResumeMiss(match,'Unavailable');return;
  }
  kyTrace('resume-play',r);
}


const kyWords={
  'resume.label':['暂停后自动续播','Auto-resume after a pause','일시 정지 후 자동 재개'],
  'resume.delay':['等待','Wait','대기 시간'],
  'resume.seconds':['{n} 秒','{n} s','{n}초'],
  'resume.max':['最多尝试','Max attempts','최대 시도 횟수'],
  'resume.hint':['主动暂停也会倒计时。想停留在原处，点“保持暂停”。','The countdown also starts after an intentional pause. Select “Stay paused” to cancel it.','직접 일시 정지해도 카운트다운이 시작됩니다. 취소하려면 ‘일시 정지 유지’를 누르세요.'],
  'resume.hold':['保持暂停','Stay paused','일시 정지 유지'],
  'resume.wait':['已暂停 · {n} 秒后尝试续播','Paused · Retrying in {n}s','일시 정지 · {n}초 후 재시도'],
  'resume.due':['已暂停 · 等待播放器响应','Paused · Waiting for player','일시 정지 · 플레이어 응답 대기 중'],
  'resume.scheduled':['视频已暂停。{seconds} 秒后尝试续播（{n}/{max}）。','Paused. Retry in {seconds}s ({n}/{max}).','일시 정지됨. {seconds}초 후 재시도합니다 ({n}/{max}).'],
  'resume.try':['尝试续播（{n}/{max}），正在核对播放进度。','Resume attempt {n}/{max}. Checking playback progress.','재개 시도 {n}/{max}. 재생 위치를 확인합니다.'],
  'resume.checking':['正在确认视频是否继续播放','Checking playback progress','영상 재생 확인 중'],
  'resume.recheck':['已重新连接，正在核对暂停状态。','Reconnected. Checking pause status.','다시 연결했습니다. 일시 정지 상태를 확인합니다.'],
  'resume.held':['已保持暂停。请在播放器中手动继续。','Staying paused. Press Play in the player to continue.','일시 정지를 유지합니다. 플레이어에서 직접 재생하세요.'],
  'resume.source':['暂停期间视频源加载失败。请检查原播放器，或点“停止并保存”。','The media failed to load while paused. Check the original player or select Stop & save.','일시 정지 중 영상을 불러오지 못했습니다. 원래 플레이어를 확인하거나 중지 및 저장을 누르세요.'],
  'resume.expired':['已过截止时间，不再自动续播。','The deadline has passed. Auto-resume is off for this lesson.','마감이 지나 이 차시는 자동 재개하지 않습니다.'],
  'resume.denied':['浏览器拒绝续播，请在原播放器中点播放。','Auto-resume was blocked. Press Play in the original player.','자동 재개가 차단되었습니다. 원래 플레이어에서 재생을 누르세요.'],
  'resume.limit':['多次尝试后视频仍未推进，请检查播放器。','Playback has not advanced. Check the player.','재시도 후에도 재생이 진행되지 않습니다. 플레이어를 확인하세요.'],
  'plan.missing':['重新读取时找不到该课时，未打开缓存链接。','Lesson missing on recheck. The cached link was not opened.','다시 읽을 때 차시가 없어 저장된 링크를 열지 않았습니다.'],
  'plan.changing':['课程截止时间反复变化，无法确认顺序。请重新读取。','The deadlines keep changing. Scan the courses again.','마감 시간이 계속 바뀝니다. 강좌를 다시 읽어 주세요.'],
  'plan.scan':['正在扫描课程 {n}/{total}','Scanning course {n}/{total}','강좌 읽는 중 {n}/{total}'],
  'plan.ready':['扫描结束，按截止时间排列了 {n} 节。','Scan complete. Ordered {n} lessons by deadline.','읽기 완료. {n}개 차시를 마감순으로 정렬했습니다.'],
  'plan.next':['截止优先','Earliest deadline','마감 우선'],
  'plan.queue':['全局播放顺序 · {n} 节','Global order · {n} lessons','전체 재생 순서 · {n}개 차시'],
  'plan.preview':['全局预览 · {n} 节','Preview · {n} lessons','전체 미리 보기 · {n}개 차시'],
  'plan.hint':['韩国时间 · 同时截止按原顺序，截止未知排最后','Korean time · Original order for ties, unknown dates last','한국 시간 · 마감이 같으면 원래 순서, 미상은 마지막'],
  'plan.empty':['没有待播放的课时','No lessons queued','대기 중인 차시 없음'],
  'plan.now':['正在处理','Current','진행 중'],
  'float.scanned':['读取完成','Scan complete','목록 읽기 완료'],
  'resume.stalled':['播放器没有暂停，但进度尚未推进。请检查缓冲状态。','Playback is pending. Check for buffering.','재생이 진행되지 않습니다. 버퍼링 상태를 확인하세요.'],
  'float.play':['播放中','Playing','재생 중'],
  'float.pause':['已暂停','Paused','일시 정지'],
  'float.check':['续播确认中','Checking playback','재생 확인 중'],
  'float.pending':['需要处理','Needs attention','확인 필요'],
  'float.save':['保存中','Saving','저장 중'],
  'float.verify':['核验中','Verifying','확인 중'],
  'float.wait':['等待平台确认','Waiting for platform','플랫폼 확인 대기'],
  'float.load':['正在加载','Loading','불러오는 중'],
  listLoading:['正在等待页面加载列表。','Waiting for the list to load.','목록을 불러오는 중입니다.'],
  listDeferred:['暂时读不到视频列表，切课前会再检查这节课。','Video list unavailable. The queue will check this lesson again before leaving the course.','영상 목록을 읽지 못했습니다. 강좌를 떠나기 전에 이 차시를 다시 확인합니다.'],
  'prompt.loading':['正在读取视频信息','Loading video details','영상 정보 확인 중'],
  openingLoading:['视频信息还在加载，最多等待 20 秒。','Waiting up to 20 seconds for video details.','영상 정보를 불러올 때까지 최대 20초 기다립니다.'],
  tabRetry:['正在重新确认工作页身份，请保留原标签页。','Rechecking the worker tab. Keep the original tab open.','작업 탭을 다시 확인하고 있습니다. 기존 탭을 열어 두세요.'],
  tabPlayerMissing:['尚未确认播放页身份。视频可能仍在播放，请勿重复开课。如未恢复，请在原播放器使用「출석(종료)」正常退出并核对进度。','The player tab is unverified. The video may still be playing. Avoid opening it twice. If the queue does not recover, use 출석(종료) in the original player and check progress.','재생 탭을 확인하지 못했습니다. 영상이 재생 중일 수 있으니 중복으로 열지 마세요. 복구되지 않으면 원래 창에서 출석(종료)을 누르고 진도를 확인하세요.'],
  wrongVideo:['播放器的课时或视频编号与队列不符，已停止操作。请核对工作页。','The lesson or video ID differs from the queue. Check the worker tab before restarting.','재생 중인 차시 또는 영상 번호가 대기열과 달라 중지했습니다. 작업 탭을 확인하세요.'],
  traceTitle:['运行诊断（最近 50 条）','Run diagnostics (last 50 events)','실행 진단 (최근 50개)'],
  returned:['已返回课时详情，正在刷新。','Back on the lesson page. Refreshing.','차시 상세 페이지로 돌아와 새로고침 중입니다.'],
  checkingReturn:['详情已刷新，正在核对视频。','Lesson refreshed. Checking the video.','새로고침이 끝나 영상을 확인하고 있습니다.'],
  noHeartbeat:['工作页心跳中断，阶段 {phase}，保存结果未确认。请核对平台进度，关闭旧工作页后强制重置。','No worker heartbeat during {phase}. Save unconfirmed. Check progress, close the old worker and use Force reset.','작업 창 응답 없음 ({phase}). 저장 여부를 확인하지 못했습니다. 진도를 확인하고 기존 작업 창을 닫은 후 강제 초기화하세요.'],
  tabUnknown:['当前页无法确认工作页身份，未接管队列。若这是原工作页，请刷新此页重试。','This tab could not verify its worker identity. If this is the original worker, refresh it to retry.','이 탭의 작업 창 정보를 확인할 수 없습니다. 기존 작업 창이라면 새로고침하세요.'],
  tabInitFailed:['油猴标签页信息读取或保存失败。请刷新原工作页重试。','Could not read or save tab information. Refresh the original worker to retry.','탭 정보를 읽거나 저장하지 못했습니다. 기존 작업 창을 새로고침하세요.'],
  initFailed:['队列面板初始化失败，请在原管理页查看运行诊断。','Panel failed to load. Check diagnostics on the original queue tab.','패널 초기화 실패. 기존 관리 탭에서 실행 진단을 확인하세요.'],
  checkWorker:['请核对平台进度，关闭旧工作页并强制重置后重试。','Check progress, close the previous worker and use Force reset before restarting.','진도를 확인하고 이전 작업 창을 닫은 후 강제 초기화하세요.'],
  mediaPaused:['已暂停，原因待确认。请在播放器中恢复播放。','Paused. Cause unknown. Resume in the player.','일시 정지됨. 원인을 확인할 수 없습니다. 플레이어에서 다시 재생하세요.'],
  mediaResumed:['已恢复播放。','Playback resumed.','재생을 재개했습니다.'],
  mediaBuffering:['正在缓冲','Buffering','버퍼링 중'],
  'theme.label':['外观','Appearance','테마'],
  'theme.system':['跟随系统','System','시스템 설정'],
  'theme.light':['浅色','Light','라이트'],
  'theme.dark':['深色','Dark','다크'],
  'wake.label':['队列运行时保持屏幕常亮','Keep screen awake while the queue runs','대기열 실행 중 화면 켜짐 유지'],
  'wake.hint':['请让本轮管理页或播放页保持可见。系统仍可能休眠。','Keep the original queue tab or the player tab visible. The computer may still sleep.','이번 대기열을 시작한 탭이나 재생 탭이 화면에 보이도록 하세요. 컴퓨터는 절전 모드로 전환될 수 있습니다.'],
  'wake.off':['已关闭','Off','꺼짐'],
  'wake.idle':['当前页未申请','Inactive in this tab','이 탭에서 요청하지 않음'],
  'wake.hidden':['当前页不可见，未启用常亮','Inactive while this tab is hidden','탭이 숨겨져 작동하지 않음'],
  'wake.requesting':['当前页正在申请常亮','Requesting a wake lock for this tab','이 탭에서 화면 켜짐 유지 요청 중'],
  'wake.held':['当前页已获得唤醒锁','Wake lock active in this tab','이 탭에서 화면 켜짐 유지 중'],
  'wake.unavailable':['当前页不支持常亮','Wake lock unavailable in this tab','이 탭에서 지원되지 않음'],
  'wake.denied':['当前页的常亮请求未获批准','Wake lock request denied for this tab','이 탭의 화면 켜짐 유지 요청이 거부됨'],
  'wake.released':['当前页的唤醒锁已释放','Wake lock released in this tab','이 탭의 화면 켜짐 유지 해제됨'],
  noCheck:['课时完成勾尚未确认','Lesson checkmark not confirmed','차시 완료 표시 미확인'],
  'unattended.label':['无人看守时优先继续','Keep going when unattended','자리 비움 중에도 계속 진행'],
  'unattended.hint':['开始前可更改。普通打开提示 30 秒未确认时先播其他视频。建议同时勾选本轮自动确认。','Set before starting. If a routine prompt goes unanswered for 30 seconds, other videos play first. Consider enabling automatic confirmation for this run too.','시작 전에 설정하세요. 일반 재생 확인에 30초간 응답이 없으면 다른 영상부터 재생합니다. 이번 실행의 자동 확인도 함께 켜는 것이 좋습니다.'],
  consent:['自动确认工作页弹窗（仅本轮）','Auto-confirm worker dialogs this run','이번 작업 창에서만 자동 확인'],
  warning:['本轮工作页的普通课程确认框会自动选择确定。请确认你接受这些操作。安全验证和浏览器权限仍需手动处理。','Confirm ordinary course actions in this worker for this run? Security and permission prompts remain manual.','이번 작업 창의 일반 강의 확인을 자동 승인할까요? 보안 및 권한 요청은 직접 처리하세요.'],
  accepted:['已自动确认','Automatically confirmed','자동 확인됨'],
  manual:['等待人工确认','Waiting for your confirmation','사용자 확인 대기'],
  'prompt.device':['其他设备或浏览器正在观看','Playback on another device or browser','다른 기기 또는 브라우저에서 재생 중'],
  'prompt.routine':['课程确认','Course prompt','강의 확인'],
  'prompt.expired':['已过出勤期','Attendance period ended','출석 인정 기간 만료'],
  'prompt.sensitive':['账号或权限提示','Account or permission prompt','계정 또는 권한 확인'],
  'prompt.unknown':['未识别的提示','Unrecognized prompt','미확인 안내'],
  expiredPrompt:['平台提示已过出勤期，已跳过该课时。','Skipped this lesson because its attendance period ended.','출석 인정 기간이 지난 차시를 건너뛰었습니다.'],
  promptPending:['打开视频时未收到确认，已保留当前进度。','No confirmation received. The queue is waiting at this video.','영상 열기 확인을 받지 못해 현재 영상에서 대기 중입니다.'],
  promptWorker:['请重新打开本节，并亲自处理平台提示。','Reopen this video and respond to the site prompt.','영상을 다시 열고 안내를 직접 확인하세요.'],
  promptManager:['请切回原工作页，点“重新打开本节”处理平台提示。','Switch to the original worker tab and click “Reopen video” to review the site prompt.','기존 작업 탭에서 “영상 다시 열기”를 누르고 안내를 확인하세요.'],
  promptDeviceNote:['手动同意切换设备可能断开另一台设备。','Approving a switch manually may disconnect the other device.','기기 전환에 직접 동의하면 다른 기기의 연결이 끊길 수 있습니다.'],
  promptRetryAt:['将在本地时间 {time} 重试打开本节，不会断开其他设备。','The queue will retry at {time} local time without disconnecting the other device.','현지 시각 {time}에 다른 기기의 연결을 끊지 않고 이 영상을 다시 엽니다.'],
  promptDeferAt:['若到本地时间 {time} 仍未确认，将暂缓本节，先播其他视频。','If there is no confirmation by {time} local time, the queue will set this video aside and play others first.','현지 시각 {time}까지 응답이 없으면 이 영상을 보류하고 다른 영상부터 재생합니다.'],
  promptEarlyWorker:['也可点“重新打开本节”立即处理。','To handle it now, click “Reopen video”.','지금 처리하려면 “영상 다시 열기”를 누르세요.'],
  promptEarlyManager:['也可切回原工作页，点“重新打开本节”立即处理。','To handle it now, click “Reopen video” in the original worker tab.','지금 처리하려면 기존 작업 탭에서 “영상 다시 열기”를 누르세요.'],
  deferPrompt:['普通打开确认未获授权，将先处理其他视频。','Routine playback confirmation was not authorized. Other videos will play first.','일반 재생 확인 권한이 없어 다른 영상부터 재생합니다.'],
  deferTimeout:['未能打开视频，先处理其他视频。','Could not open this video. Other videos will play first.','영상을 열 수 없어 다른 영상부터 재생합니다.'],
  openSkipped:['补试后仍无法打开，已跳过。','Skipped this video after the retry failed.','다시 시도해도 열리지 않아 이 영상을 건너뛰었습니다.'],
  openNotRetried:['本轮未能补试，请核对平台进度。','Could not retry this video during this run. Check your progress in e-Class.','이번 실행에서 다시 시도하지 못했습니다. e-Class에서 진도를 확인하세요.'],
  deviceRetry:['其他设备正在观看，稍后重试打开本节，不会断开其他设备。','Another device is playing the video. The queue will retry later without disconnecting it.','다른 기기에서 시청 중입니다. 연결을 끊지 않고 잠시 후 이 영상을 다시 엽니다.'],
  deviceHold:['其他设备仍在观看，请人工处理。','Another device is still playing the video. Please review the prompt.','다른 기기에서 계속 시청 중입니다. 안내를 직접 확인하세요.'],
  retryAutomatic:['正在重试打开本节','Retrying this video','영상 다시 여는 중'],
  retryUnattended:['补试暂缓的视频','Retrying a deferred video','보류한 영상 다시 시도 중'],
  waitingRetry:['等待重试','Waiting to retry','재시도 대기 중'],
  waitingDefer:['即将暂缓','Deferral scheduled','보류 예정'],
  retryOpen:['重新打开本节','Reopen video','영상 다시 열기'],
  retryChanged:['无法核对当前视频。请在原工作页核对课程和进度，必要时停止后重新读取。','Cannot verify the current video. Check the original tab and progress, then stop and scan again if needed.','현재 영상을 확인할 수 없습니다. 기존 탭에서 강좌와 진도를 확인하고 필요하면 중지 후 다시 읽으세요.'],
  pendingLabel:['等待确认','Awaiting confirmation','확인 대기 중'],
  notConfirmed:['未收到确认，队列已停止。','No confirmation received. Queue stopped.','확인을 받지 못해 대기열을 중지했습니다.'],
  resume:['已处理提示，正在检查页面','Checking page after dialog','확인 후 페이지 확인 중'],
  leaving:['已发起结束，等待离开播放页','Exit requested. Waiting to leave the player.','종료 요청 후 이동 대기'],
  stuck:['未离开播放页，已停止重试，保存未确认','Still in player. Retries stopped. Save unconfirmed.','재생 화면 종료 실패. 재시도 중단, 저장 미확인'],
  pending:['待核验','Pending verification','확인 대기'],
  done:['平台确认完成','Confirmed complete','완료 확인'],
  incomplete:['平台仍显示未完成','Still incomplete','미완료'],
  unknown:['未核验／读不到','Unverified or unreadable','확인 불가'],
  skipped:['已跳过','Skipped','건너뜀'],
  deferred:['暂缓待补试','Deferred for retry','재시도 예정'],
  retryList:['切课前重新读取完成勾','Refreshing lesson checkmarks before leaving','강좌 전환 전 완료 표시 다시 확인'],
  retryOnce:['仍未完成，补播一次','Still incomplete, retrying once','미완료 영상 한 번 더 재생'],
  expiredOnly:['可学课时已处理，已跳过 {n} 节过期课时。','Available lessons processed. Skipped {n} expired lessons.','수강 가능한 차시 처리 완료. 만료된 차시 {n}개 건너뜀.'],
  readLost:['连续无法读取进度，尝试正常保存后核验。','Progress unavailable. Saving normally before verification.','진도 조회 실패. 정상 종료 후 다시 확인합니다.'],
  translate:['翻译课程与小节','Translate courses and lessons','강좌 및 차시 번역'],
  original:['显示原名','Show originals','원문 표시'],
  download:['正在下载翻译模型','Downloading translation model','번역 모델 다운로드 중'],
  working:['正在翻译课程与小节','Translating course names','강좌명 번역 중'],
  click:['点击翻译课程与小节以启用此语言','Click to enable this language','클릭하여 언어 활성화'],
  glossary:['已使用内置课程术语表','Translated with the built-in glossary','내장 강좌 용어집으로 번역됨'],
  missing:['当前环境没有可用的 Translator 接口','No Translator API in this context','현재 환경에서 Translator API 사용 불가'],
  pair:['浏览器报告此语言对不可用','Language pair unavailable','언어 쌍 사용 불가'],
  probeError:['无法查询语言对','Availability check failed','지원 여부 확인 실패'],
  creating:['正在创建本地翻译器','Creating local translator','로컬 번역기 생성 중'],
  createError:['本地翻译器创建失败，保留原名','Local translator creation failed. Originals retained.','로컬 번역기 생성 실패. 원문 유지'],
  modelError:['模型尚未就绪，创建失败。请检查浏览器语言包下载','Model not ready. Check browser language pack downloads.','모델 준비 실패. 브라우저 언어 팩 다운로드 확인'],
  itemError:['部分标题翻译失败，保留原名','Some titles failed. Originals retained.','일부 번역 실패. 원문 유지'],
  cacheError:['译名本地缓存写入失败','Local cache write failed','로컬 캐시 저장 실패'],
  diagnostic:['翻译诊断','Translation details','번역 진단'],
  success:['标题已翻译','Course names translated','강좌명 번역 완료'],
  footer:['倍速不保证缩短认可时长。按平台时长正常退出，下一视频结束后或切课前复查单元。整节课以平台完成勾为准。','Speed may not shorten required time. Video results are checked after the next video or before leaving a course. Lesson checkmarks are separate.','배속은 인정 시간을 줄이지 않을 수 있습니다. 다음 영상 종료 후 또는 강좌 전환 전에 개별 영상을 확인합니다. 차시 완료 표시는 별도입니다.']
};
for(const [key,values] of Object.entries(kyWords))KY_LANGS.forEach((lang,i)=>KY_UI[lang][key]=values[i]);
// Longest term first. Only use a glossary result if the whole title is covered.
const kyTerms=`듣기|听力|Listening
쓰기|写作|Writing
읽기|阅读|Reading
말하기|口语|Speaking
본문|课文|Text
총복습|总复习|General Review
복습|复习|Review
어휘|词汇|Vocabulary
문형|句型|Sentence Patterns
문법|语法|Grammar
종합연습|综合练习|Comprehensive Practice
연습|练习|Practice
점프페이지|跳转页|Jump Page
발음|发音|Pronunciation
대화|对话|Conversation
표현|表达|Expressions
듣고말하기|听说|Listening and Speaking
관광|旅游|Tourism
소비자행동|消费者行为|Consumer Behavior
상품|产品|Product
기획|策划|Planning
관광상품|旅游产品|Tourism Product
론|论|Theory
여행|旅行|Travel
항공|航空|Aviation
여행항공|旅行与航空|Travel and Aviation
실무|实务|Practice
외식|餐饮|Food Service
외식상품|餐饮产品|Food Service Product
과|与|and
와|与|and
구매관리|采购管理|Purchasing Management
카지노산업론|博彩业概论|Introduction to the Casino Industry
카지노산업|博彩业|Casino Industry
카지노|赌场|Casino
산업|产业|Industry
호텔|酒店|Hotel
컨벤션|会展|Convention
경영|管理|Management
프로젝트|项目|Project
국제처|国际处|Office of International Affairs
한국어교육센터|韩语教育中心|Korean Language Education Center
학위과정|学位课程|Degree Program
보강반|补习班|Supplementary Class
중급|中级|Intermediate
초급|初级|Beginner
고급|高级|Advanced
대학생활문화원|大学生活文化院|University Life and Culture Center
유학생학교적응프로그램|留学生校园适应项目|Campus Adjustment Program for International Students
유학생|留学生|International Students
학교적응프로그램|校园适应项目|Campus Adjustment Program
선배특강|学长学姐专题讲座|Senior Student Lecture
앵커사업단|锚点项目组|Anchor Project Team
창업|创业|Entrepreneurship
컨소시엄|联盟|Consortium
외국인유학생대상온라인강의|（面向外国留学生的在线讲座）|Online Lecture for International Students
외국인유학생대상|面向外国留学生的|for International Students
온라인강의|在线讲座|Online Lecture
컴퓨터|计算机|Computer
네트워크|网络|Networks
자료구조|数据结构|Data Structures
운영체제|操作系统|Operating Systems
인공지능|人工智能|Artificial Intelligence
미래사회|未来社会|Future Society
데이터베이스|数据库|Databases
알고리즘|算法|Algorithms
소프트웨어|软件|Software
공학|工程|Engineering
경제학|经济学|Economics
개론|概论|Introduction
마케팅|营销|Marketing
서비스|服务|Service
문화|文化|Culture
한국어|韩语|Korean
실습|实习|Practicum
관리|管理|Management
이론|理论|Theory`.split('\n').map(row=>row.split('|')).sort((a,b)=>b[0].length-a[0].length);
function kyTitleParts(text){
  const suffix=text.match(/\s*[(（]\s*\d+\s*-\s*\d+\s*[)）]\s*$/)?.[0]||'';
  return [text.slice(0,text.length-suffix.length).trim(),suffix];
}
function kyGlossary(title,lang){
  if(lang==='ko')return '';
  const [body,suffix]=kyTitleParts(title);
  let s=body.replace(/([가-힣])\s+(?=[가-힣])/g,'$1'),semester='';
  const en=lang==='en',out=[];
  while(s){
    const term=s.match(/^(\d{4})(?:학년도|년도?)\s*(?:(\d+)학기)?/);
    if(term){
      if(!term[2]&&semester.startsWith(term[1])){s=s.slice(term[0].length).trimStart();continue;}
      const label=en?term[1]+(term[2]?' Semester '+term[2]:' Academic Year'):term[1]+'学年'+(term[2]?'第'+term[2]+'学期':'');
      if(label!==semester)out.push(label);
      semester=label;s=s.slice(term[0].length).trimStart();continue;
    }
    const token=s.match(/^[A-Za-z0-9Ⅰ-Ⅻ]+(?:-[A-Za-z0-9]+)*|^[\[\]().·:/&+\-]/);
    const word=token?null:kyTerms.find(row=>s.startsWith(row[0]));
    if(!word&&!token)return '';
    out.push(word?word[en?2:1]:token[0]);
    s=s.slice((word||token)[0].length).trimStart();
  }
  if(!out.length)return '';
  return (en?out.join(' ').replace(/\[ | \]/g,x=>x.trim()):out.join('').replaceAll('/','／').replace(/(学期|\]|中心|补习班)(?=.)/g,'$1 ').replace(/([A-Za-z])(?=[一-鿿])/g,'$1 '))+suffix;
}
const kyModels=new Map(),kyTranslations=new Map();
let kyTitleJob=0,kyTitleSig='',kyTitleStatus='',kyTitleRev=0;
const kyCacheKey=(lang,title)=>'ky-title-v2:'+lang+':'+title;
function kyDisplayTitle(c){
  const title=c.title||c.key;
  if(kyLang==='ko'||!kyPrefs().translate)return title;
  const key=kyCacheKey(kyLang,title),t=kyGlossary(title,kyLang)||kyTranslations.get(key)||GM_getValue(key,'');
  return t&&t!==title?t+'（'+title+'）':title;
}
let kyTitleDetail='';
const kyTitleRetry=()=>['click','itemError','createError','modelError','probeError','cacheError'].includes(kyTitleStatus);
function kyTranslatorSource(){
  let script,page;
  try{if(typeof globalThis.Translator?.create==='function')script=globalThis.Translator;}catch{}
  try{if(typeof unsafeWindow.Translator?.create==='function')page=unsafeWindow.Translator;}catch{}
  return {api:script||page,detail:'globalThis.Translator=' + !!script + ' · unsafeWindow.Translator=' + !!page};
}
function kyErrorName(e){
  return /^[A-Za-z]{1,40}Error$/.test(e?.name||'')?e.name:'Error';
}
async function kyTranslate(courses,click=false){
  const lang=kyLang,enabled=kyPrefs().translate;
  const names=[...new Set(courses.flatMap(c=>[c.title,...(c.lessons||[]).filter(l=>l.videoCompletion==='incomplete').map(l=>l.title)]).filter(t=>t&&/[가-힣]/.test(t)))];
  const sig=JSON.stringify([lang,!!enabled,names]);
  if(!click&&kyTitleSig===sig)return;
  kyTitleSig=sig;
  const job=++kyTitleJob;
  const active=()=>job===kyTitleJob&&kyLang===lang;
  kyTitleStatus='';kyTitleDetail='';
  if(!enabled||lang==='ko')return;
  const todo=names.filter(t=>!kyGlossary(t,lang)&&!GM_getValue(kyCacheKey(lang,t),''));
  if(!todo.length){
    kyTitleStatus=names.length?(names.every(t=>kyGlossary(t,lang))?'glossary':'success'):'';
    return;
  }
  const {api,detail}=kyTranslatorSource();
  const opts={sourceLanguage:'ko',targetLanguage:lang};
  let availability='unknown',stage='availability',failure='';
  const show=(key,error='')=>{
    if(!active())return;
    kyTitleStatus=key;
    kyTitleDetail=[detail,'ko → '+lang,'availability='+availability,stage+(error?' · '+error:'')].join(' · ');
    kyTitleRev++;kyRender();
  };
  if(!api){stage='API';show('missing');return;}
  try{
    if(!kyModels.has(lang)){
      // Start both calls in the click task. Awaiting availability first can lose activation.
      const check=(async()=>{
        if(typeof api.availability!=='function')return;
        try{availability=await api.availability(opts);}
        catch(e){availability=kyErrorName(e);}
      })();
      if(!click){
        await check;
        if(!active())return;
        if(availability==='unavailable'){show('pair');return;}
        if(availability.endsWith('Error')){show('probeError');return;}
        if(availability!=='available'){show('click');return;}
      }
      if(!kyModels.has(lang)){
        stage='create()';
        const promise=Promise.resolve(api.create({...opts,monitor:m=>m.addEventListener('downloadprogress',()=>show('download'))}));
        kyModels.set(lang,promise);
        promise.catch(()=>{if(kyModels.get(lang)===promise)kyModels.delete(lang);});
        show('creating');
        check.then(()=>{if(active()&&stage==='create()'&&kyTitleStatus==='createError')show(availability==='unavailable'?'pair':['downloadable','downloading'].includes(availability)?'modelError':'createError',failure);});
      }
    }else availability='session';
    stage='create()';
    const model=await kyModels.get(lang);
    if(!active())return;
    stage='translate()';show('working');
    let failed=0,cacheFailed=false;
    for(const title of todo){
      if(!active())return;
      try{
        const [base,suffix]=kyTitleParts(title);
        const translated=(await model.translate(base)).trim();
        if(!translated||translated===base||String(base.match(/\d+/g))!==String(translated.match(/\d+/g)))throw Error();
        const value=translated+suffix;
        if(!active())return;
        if(!value)throw Error();
        const key=kyCacheKey(lang,title);kyTranslations.set(key,value);
        try{GM_setValue(key,value);}catch(e){cacheFailed=true;failure=kyErrorName(e);}
      }catch(e){failed++;failure=kyErrorName(e);}
    }
    if(failed){if(failed===todo.length)kyModels.delete(lang);show('itemError',failure+' · '+failed+'/'+todo.length);}
    else if(cacheFailed){stage='cache';show('cacheError',failure);}
    else show(todo.length?'success':'');
  }catch(e){
    failure=kyErrorName(e);
    show(availability==='unavailable'?'pair':['downloadable','downloading'].includes(availability)?'modelError':'createError',failure);
  }
}
function kyLessonMeta(l){
  const position=l.position||(l.week?kyT('week',{n:l.week}):kyT('week.unknown'));
  const deadline=l.deadline||kyT('deadline.unknown');
  if(kyLang==='ko'||!kyPrefs().translate)return {position,deadline};
  const en=kyLang==='en';
  const dayNames=en?['Sun','Mon','Tue','Wed','Thu','Fri','Sat']:[...'日一二三四五六'];
  const date=deadline.replace(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일(?:\s*\(([일월화수목금토])\))?/g,
    (_,year,month,day,dow)=>{
      const weekday=dayNames['일월화수목금토'.indexOf(dow)];
      if(en)return (weekday?weekday+', ':'')+['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+month]+' '+day+(year?', '+year:'');
      return (year?year+'年':'')+month+'月'+day+'日'+(weekday?'（周'+weekday+'）':'');
    }).replace(/(오전|오후)\s*(\d{1,2}):(\d{2})/g,(_,ampm,h,m)=>{
      const pm=ampm==='오후';
      return en?h+':'+m+(pm?' PM':' AM'):String(+h%12+(pm?12:0)).padStart(2,'0')+':'+m;
    }).replace(/만료됨/g,en?'Expired':'已过期');
  return {position:position.replace(/(\d+)\s*주(?:차)?\s*(\d+)\s*차시/g,
    (_,w,n)=>en?'Week '+w+' · Lesson '+n:'第 '+w+' 周 · 第 '+n+' 节'),deadline:date};
}


// [[key]] uses the live UI vocabulary in all three languages. Only targets
// in the explicit table below are locators. A locator never calls .click().
const KY_GUIDE_TARGETS={
  'scope.current':'current','scope.global':'global','action.scan':'scan','action.start':'start',
  'action.stop':'stop','action.reset':'reset','rate.label':'rate','stats.actual':'actual-rate',
  'run.title':'run-status','unattended.label':'ky-unattended','wake.label':'ky-wake',
  consent:'round-confirm','resume.label':'ky-resume','resume.delay':'ky-delay',
  'resume.max':'ky-tries','theme.label':'ky-theme',translate:'translate',traceTitle:'ky-trace'
};
const KY_GUIDE_TEXT={
  eyebrow:['E-CLASS  /  学习队列','E-CLASS  /  LEARNING QUEUE','E-CLASS  /  학습 대기열'],
  title:['使用说明','How to use','사용 안내'],
  subtitle:[
    '点带 ↗ 的名称，面板会标出它的位置。再点面板上的按钮才会执行。',
    'Select a name marked ↗ to find it on the panel. Use the highlighted control to perform the action.',
    '↗ 표시가 있는 이름을 누르면 패널에서 위치를 보여 줍니다. 강조된 실제 버튼을 눌러야 실행됩니다.'
  ],
  back:['返回课程与队列','Back to Courses & Queue','강좌와 대기열로 돌아가기'],
  return:['返回刚才的说明','Back to this step','보던 안내로 돌아가기'],
  locate:['定位“{name}”','Find “{name}” on the panel','‘{name}’ 위치 보기'],
  found:['已标出“{name}”。','Highlighted “{name}”.','‘{name}’ 위치를 표시했습니다.'],
  disabled:['已标出“{name}”，当前不可用。','“{name}” is highlighted but currently unavailable.','‘{name}’ 위치입니다. 지금은 사용할 수 없습니다.'],
  one:['只播一门课','One course','강좌 하나만 재생'],
  whereOne:[
    '从能看到各周课时列表的课程首页开始。还在门户时，点右上角 [[close]]，选课程，再点右下角 [[launch]]。',
    'Start on the course page with the weekly lessons. On the portal, select [[close]], open the course, then select [[launch]] at the bottom right.',
    '먼저 주차별 차시 목록이 보이는 강좌 홈으로 가세요. 포털에 있다면 [[close]]를 누르고 강좌를 연 뒤 오른쪽 아래 [[launch]]을 누르세요.'
  ],
  choose:[
    '在 [[scope.label]] 里选 [[scope.current]]。点下方课程卡片只会切换预览。',
    'Under [[scope.label]], select [[scope.current]]. Course cards only change the preview.',
    '[[scope.label]]에서 [[scope.current]]을 선택하세요. 강좌 카드를 눌러도 미리 보기만 바뀝니다.'
  ],
  start:[
    '点 [[action.start]]。工作页会按列表顺序打开未完成的视频。',
    'Select [[action.start]]. A new tab plays unfinished videos in list order.',
    '[[action.start]]을 누르세요. 새 작업 탭에서 목록 순서대로 미완료 영상을 재생합니다.'
  ],
  all:['跨课程按截止时间播放','All courses by deadline','전체 강좌 마감순 재생'],
  whereAll:[
    '从显示多门课程卡片的 e-Class 门户首页开始。也可以在课程首页切换范围。',
    'Start on the e-Class portal with the course cards. You can also switch scope on a course home page.',
    '강좌 카드가 보이는 e-Class 포털 홈에서 시작하세요. 강좌 홈에서도 범위를 바꿀 수 있습니다.'
  ],
  portal:[
    '点 [[scope.global]]，再点 [[action.start]]。工作页先扫描门户里的全部正规课程。',
    'Select [[scope.global]], then [[action.start]]. The worker tab scans all regular courses first.',
    '[[scope.global]] 선택 후 [[action.start]]을 누르세요. 작업 탭에서 정규 강좌를 모두 읽습니다.'
  ],
  order:[
    '扫描完自动播放最早到期的课时。在原面板展开“全局播放顺序”查看接下来的课时。',
    'Playback starts with the earliest deadline. Expand “Global order” on the original tab to see what comes next.',
    '마감이 가장 빠른 차시부터 자동 재생합니다. 원래 탭에서 ‘전체 재생 순서’를 펼치면 다음 차시를 볼 수 있습니다.'
  ],
  preview:['只想先看队列？','Want a preview first?','순서만 먼저 확인하려면'],
  scan:[
    '选好范围后点 [[action.scan]]，只读列表。全局读取结束后展开“全局预览”。想播放时点 [[action.start]]，会重新读取。',
    'Choose a scope and select [[action.scan]] to list lessons without playing them. For all courses, expand “Preview” when scanning ends. Select [[action.start]] when ready. This reads the lists again.',
    '범위를 정하고 [[action.scan]]를 누르면 목록만 표시됩니다. 전체 강좌를 읽은 뒤 ‘전체 미리 보기’를 펼치세요. 재생할 때 [[action.start]]을 누르면 목록을 다시 읽습니다.'
  ],
  during:['播放、暂停与结束','While the queue runs','재생 중 조작'],
  watch:['看进度','Track progress','진도 확인'],
  watchBody:[
    '新标签页播放视频，原标签页的 [[run.title]] 显示进度。保留这两页，避免在别的标签页切换 e-Class 课程。右上角 [[close]] 只收起面板。',
    'Keep the player tab and the original tab open. Check [[run.title]] on the original tab. Avoid switching e-Class courses elsewhere. [[close]] hides the panel only.',
    '새 탭에서 재생하고 원래 탭의 [[run.title]]에서 진행 상황을 봅니다. 두 탭을 열어 두고 다른 탭에서 강좌를 바꾸지 마세요. [[close]]는 패널만 닫습니다.'
  ],
  resume:['保持暂停','Stay paused','일시 정지 유지'],
  resumeBody:[
    '在播放器点暂停，默认 60 秒后尝试续播。要保持暂停，倒计时期间在原面板或工作页点 [[resume.hold]]。要继续时回播放器点 ▶ 播放。',
    'Pause in the player. The default countdown is 60 seconds. Select [[resume.hold]] in either tab during the countdown to cancel this retry. Press ▶ Play in the player to continue.',
    '플레이어에서 일시 정지하면 기본 60초 후 재개를 시도합니다. 계속 멈추려면 카운트다운 중 원래 탭이나 작업 탭에서 [[resume.hold]]를 누르세요. 다시 보려면 플레이어의 ▶ 재생을 누르세요.'
  ],
  stop:['提前结束','Finish early','일찍 끝내기'],
  stopBody:[
    '回原面板点一次 [[action.stop]]，等待 [[run.title]] 显示结果。若保存未确认或时长未增加，回平台刷新原课时核对。整节课以视频列表的完成勾为准。',
    'Select [[action.stop]] once on the original tab. Wait for the result in [[run.title]]. If saving is unconfirmed or time did not increase, refresh the lesson on e-Class. Check the video list for the completion mark.',
    '원래 탭에서 [[action.stop]]을 한 번 누르고 [[run.title]]에 결과가 뜰 때까지 기다리세요. 저장 여부가 불분명하거나 시간이 늘지 않았다면 원래 차시를 새로고침하세요. 영상 목록의 완료 표시가 최종 기준입니다.'
  ],
  options:['开始前的选项、翻译和外观','Playback settings, translation and appearance','재생 설정, 번역 및 테마'],
  rate:['播放速度','Speed','재생 속도'],
  rateBody:[
    '拖动 [[rate.label]] 滑块选择 1–16×，第一次建议用 1×。启动后看 [[stats.actual]]。倍速不保证缩短平台认可的学习时长。',
    'Move the [[rate.label]] slider from 1× to 16×. Try 1× first. Check [[stats.actual]] after starting. Faster playback may not reduce the time e-Class requires.',
    '[[rate.label]] 슬라이더에서 1~16배를 선택합니다. 처음에는 1배를 권장합니다. 시작 후 [[stats.actual]]를 확인하세요. 배속을 높여도 출석 인정 시간이 줄어들지 않을 수 있습니다.'
  ],
  dialogs:['普通确认框','Routine prompts','일반 확인창'],
  dialogsBody:[
    '默认关闭。需要时勾选 [[consent]]，阅读提示后确认。每轮单独选择。登录、身份验证、其他设备和未知提示由你处理。',
    'Off by default. To enable it, check [[consent]], read the prompt and confirm. Choose again for each run. Handle sign-in, identity checks, other-device alerts and unknown prompts yourself.',
    '기본값은 꺼짐입니다. 필요하면 [[consent]]을 선택하고 안내를 읽은 뒤 확인하세요. 실행할 때마다 선택합니다. 로그인, 본인 인증, 다른 기기 및 알 수 없는 안내는 직접 처리하세요.'
  ],
  auto:['调整自动续播','Adjust auto-resume','자동 재개 조정'],
  autoBody:[
    '开始前可取消 [[resume.label]]。开启时用 [[resume.delay]] 和 [[resume.max]] 选择 15、30、60、120 或 300 秒，最多 1–3 次。默认等 60 秒，最多 3 次。主动暂停也会倒计时。',
    'Before starting, clear [[resume.label]] to disable it. Use [[resume.delay]] and [[resume.max]] to choose 15, 30, 60, 120 or 300 seconds and 1–3 tries. Defaults are 60 seconds and 3 tries. Intentional pauses also start the countdown.',
    '시작 전 [[resume.label]]를 끌 수 있습니다. [[resume.delay]]은 15, 30, 60, 120, 300초, [[resume.max]]는 1~3회 중 선택하세요. 기본값은 60초와 3회입니다. 직접 멈춰도 카운트다운이 시작됩니다.'
  ],
  unattended:['列表慢或弹窗没人处理','Slow lists and unattended prompts','목록과 확인창 대기'],
  unattendedBody:[
    '[[unattended.label]] 默认勾选。列表暂时为空时等 20 秒。未授权的普通打开提示等 30 秒，再处理其他视频。仍可学习且未完成的视频最多补试一次。',
    '[[unattended.label]] is on by default. The queue allows 20 seconds for empty lists and 30 seconds for unanswered routine prompts before moving on. Eligible unfinished videos can get one more attempt.',
    '[[unattended.label]]은 기본으로 켜져 있습니다. 빈 목록은 20초, 미응답 일반 재생 확인창은 30초 기다린 뒤 다른 영상을 진행합니다. 재생 가능한 미완료 영상은 한 번 더 시도할 수 있습니다.'
  ],
  wake:['减少自动休眠','Keep the screen awake','화면 꺼짐 방지'],
  wakeBody:[
    '勾选 [[wake.label]]，让原面板或工作页至少有一页可见。查看旁边的唤醒锁状态。系统可能拒绝或撤销请求，休眠会延迟重试。',
    'Enable [[wake.label]]. Keep the original tab or player visible and check the status beside the switch. The system can refuse or release a wake lock. Sleep may delay retries.',
    '[[wake.label]]를 선택하고 원래 탭이나 작업 탭 중 하나를 화면에 띄우세요. 옆에 표시되는 상태를 확인하세요. 시스템이 요청을 거부하거나 해제할 수 있고 절전 중에는 재시도가 늦어질 수 있습니다.'
  ],
  translate:['切换语言、翻译和外观','Language, titles and theme','언어, 제목 번역 및 테마'],
  translateBody:[
    '在原面板顶部选中文、English 或 한국어。读取后，在中文或英文界面点 [[translate]]，点 [[original]] 恢复韩文。翻译不可用时保留原名。用 [[theme.label]] 切换跟随系统、浅色或深色。',
    'Choose 中文, English or 한국어 at the top of the original panel. After scanning, use [[translate]] in Chinese or English, then [[original]] to revert. If unavailable, titles stay in Korean. Choose System, Light or Dark under [[theme.label]].',
    '원래 패널 상단에서 中文, English 또는 한국어를 선택하세요. 목록을 읽은 뒤 중국어나 영어 화면에서 제목 번역 버튼을 누르세요. 원문 표시 버튼으로 되돌릴 수 있습니다. 번역할 수 없는 제목은 한국어로 유지됩니다. [[theme.label]]에서 시스템 설정, 라이트 또는 다크를 고르세요.'
  ],
  results:['看懂顺序、课时和核验结果','Lesson order and results','재생 순서 및 결과 확인'],
  counts:['未完成 6 节，为什么只排了 5 节？','Why are only 5 of 6 unfinished lessons queued?','미완료가 6개인데 5개만 재생되는 이유'],
  countsBody:[
    '点课程卡片看明细。例如 1 节已经过期，另外 5 节已开放，就只排这 5 节。暂未开放、完成状态不明的课时也会单独标出。',
    'Select a course card to inspect the lessons. If one expired and the other five are open, only five are queued. Unavailable lessons and unknown completion states are also marked separately.',
    '강좌 카드를 눌러 차시별 상태를 확인하세요. 1개가 만료되고 5개가 열려 있으면 5개만 재생합니다. 아직 열리지 않았거나 완료 여부를 알 수 없는 차시도 따로 표시됩니다.'
  ],
  dates:['全局顺序怎么排？','How are deadlines sorted?','마감순 정렬 기준'],
  datesBody:[
    '按韩国时间逐节比较。A 课的两节分别在周一和周五截止，B 课的一节周三截止，就按 A → B → A 播放。同时截止按门户和课时列表顺序，时间未知排最后。',
    'Deadlines use Korean time. If course A has lessons due Monday and Friday and B has one due Wednesday, the order is A → B → A. Ties follow portal and lesson order. Unknown dates come last.',
    '한국 시간 기준으로 차시별로 비교합니다. A 강좌 마감이 월·금요일이고 B 강좌가 수요일이면 A → B → A 순서입니다. 마감이 같으면 포털과 차시 목록 순서를 따르고 마감 미상은 마지막에 재생합니다.'
  ],
  pending:['为什么显示待核验？','Why is a video pending?','확인 대기란?'],
  pendingBody:[
    '在 [[run.title]] 下方展开结果。[[pending]] 表示平台记录还需复查，通常在下一视频结束后或切课前核对。视频播完后，平台要求的时长仍可能不足。',
    'Expand the results below [[run.title]]. [[pending]] means the platform record will be checked again, usually after the next video ends or before changing courses. A finished video may still fall short of the required time.',
    '[[run.title]] 아래 결과를 펼치세요. [[pending]] 상태는 보통 다음 영상 종료 후나 강좌 전환 전에 다시 확인합니다. 끝까지 재생해도 인정 시간이 부족할 수 있습니다.'
  ],
  partial:['部分未完成怎么办？','What if the queue is partly done?','일부 미완료가 남았을 때'],
  partialBody:[
    '查看 [[incomplete]]、[[unknown]] 和 [[skipped]] 旁的原因。队列结束后回课程首页刷新，选 [[scope.current]] → [[action.scan]] 核对。需要继续时再点 [[action.start]]。',
    'Read the reasons next to [[incomplete]], [[unknown]] and [[skipped]]. After the run, refresh the course home page and select [[scope.current]] → [[action.scan]]. Select [[action.start]] to continue if needed.',
    '[[incomplete]], [[unknown]], [[skipped]] 옆의 사유를 읽으세요. 종료 후 강좌 홈을 새로고침하고 [[scope.current]] → [[action.scan]] 순으로 확인하세요. 필요하면 [[action.start]]을 누르세요.'
  ],
  trouble:['按钮不可用、弹窗和卡住时怎么办','Disabled controls, prompts and stalled playback','버튼 비활성화, 확인창 및 멈춤 해결'],
  empty:['读不到列表或按钮变灰','Missing list or disabled button','목록이 없거나 버튼이 회색일 때'],
  emptyBody:[
    '回原面板看 [[run.title]]。正在读取或播放时，范围和开始按钮会锁定。单门课要先进入有周次列表的课程首页，全局模式只扫描门户里的正规课程。遇到登录提示请先登录。',
    'Check [[run.title]] on the original tab. Scope and start controls are locked during a scan or run. For one course, open its weekly lesson list. The all-courses scan includes only regular courses on the portal. Sign in again if prompted.',
    '원래 탭의 [[run.title]]을 확인하세요. 읽기 또는 재생 중에는 범위와 시작 버튼이 잠깁니다. 단일 강좌는 주차 목록이 있는 강좌 홈에서 시작합니다. 전체 강좌는 포털의 정규 강좌만 포함합니다. 필요하면 다시 로그인하세요.'
  ],
  device:['需要处理或等待确认','Needs attention or awaiting confirmation','확인 필요 또는 확인 대기 중'],
  deviceBody:[
    '切回原工作页。若有 [[retryOpen]]，点它并阅读平台提示。其他设备正在观看时会依次等 1、3、5 分钟重试，是否切换设备由你决定。浏览器拦截播放时点播放器的 ▶。',
    'Return to the original worker tab. Select [[retryOpen]] if shown and read the prompt. For device conflicts the queue waits 1, then 3, then 5 minutes between attempts. You decide whether to switch devices. Press ▶ in the player if autoplay is blocked.',
    '기존 작업 탭으로 돌아가 [[retryOpen]] 버튼이 보이면 누르고 안내를 확인하세요. 기기가 충돌하면 1분, 3분, 5분씩 기다린 뒤 다시 시도합니다. 기기 전환은 직접 결정하세요. 자동 재생이 차단되면 플레이어의 ▶를 누르세요.'
  ],
  stuck:['翻页后一直没有动静','Page change appears stuck','페이지 전환 후 멈췄을 때'],
  stuckBody:[
    '保留原工作页，展开 [[traceTitle]]。出现 tab-recovered 表示已重新识别工作页。仍卡住时先检查工作页的提示和视频。若页面提示需手动结束，点平台的 출석(종료)，回课时列表核对进度。',
    'Keep the worker tab open. Expand [[traceTitle]]. The entry tab-recovered means the worker was recognized again. If the queue still stalls, check the prompt and player. If asked to finish manually, use 출석(종료) on e-Class and verify the lesson record.',
    '작업 탭을 열어 두고 [[traceTitle]] 항목을 펼치세요. tab-recovered는 작업 탭을 다시 인식했다는 뜻입니다. 계속 멈춰 있으면 안내와 영상을 확인하세요. 수동 종료 요청이 있으면 플랫폼의 출석(종료)을 누르고 차시 목록에서 진도를 확인하세요.'
  ],
  reset:['最后才用强制重置','Force reset is a last resort','강제 초기화는 마지막 수단'],
  resetBody:[
    '先点 [[action.stop]]，处理工作页提示，等待约一分钟。仍卡住时先核对平台进度。[[action.reset]] 会放弃尚未完成的保存。确认旧工作页已关闭，再重新读取。',
    'Try [[action.stop]] first, handle any prompt and wait about a minute. If stuck, check e-Class progress. [[action.reset]] abandons any pending save. Make sure the old worker tab is closed before scanning again.',
    '먼저 [[action.stop]]을 누르고 안내를 처리한 뒤 약 1분 기다리세요. 계속 멈춰 있다면 플랫폼 진도를 확인하세요. [[action.reset]]를 누르면 진행 중인 저장을 포기합니다. 기존 작업 탭이 닫혔는지 확인한 뒤 다시 읽으세요.'
  ]
};

const KY_GUIDE_REF=/\[\[([\w.]+)\]\]/g;
for(const [key,values] of Object.entries(KY_GUIDE_TEXT)){
  KY_LANGS.forEach((lang,index)=>{
    const table=KY_UI[lang];
    table['help.'+key]=values[index].replace(KY_GUIDE_REF,(_,ref)=>table[ref]);
  });
}

let kyGuideActive=null;
function kyGuideRender(){
  const help=kyShadow.getElementById('view-help');
  if(!help||help.dataset.guideLang===kyLang)return;
  for(const el of help.querySelectorAll('[data-guide]')){
    const line=KY_GUIDE_TEXT[el.dataset.guide][KY_LANGS.indexOf(kyLang)];
    const parts=line.split(KY_GUIDE_REF).map((key,index)=>{
      if(index%2===0)return key;
      const interactive=Object.hasOwn(KY_GUIDE_TARGETS,key);
      const node=document.createElement(interactive?'button':'strong');
      node.textContent=kyT(key);
      if(interactive){
        node.type='button';node.className='ky-guide-link';node.dataset.guideTarget=key;
        node.title=kyT('help.locate',{name:node.textContent});
        node.setAttribute('aria-label',node.title);
        node.onclick=()=>kyGuideLocate(key,node);
      }
      return node;
    });
    el.replaceChildren(...parts);
  }
  help.dataset.guideLang=kyLang;
}

function kyGuideLocate(key,source){
  const control=kyShadow.getElementById(KY_GUIDE_TARGETS[key]);
  if(!control)return;
  // Highlight the label too, so that small checkboxes can be found at a glance.
  const highlight=control.closest('label')||control.querySelector('summary')||control;
  const top=kyPanel.scrollTop;
  kyShowView('queue');
  kyGuideActive={key,control,highlight,source,top};
  highlight.classList.add('ky-guide-found');
  kyGuideUpdate();
  // Scroll the panel only. Leave already visible controls in place so the
  // fixed close button cannot cover the version badge after a small jump.
  const bounds=highlight.getBoundingClientRect();
  const first=kyShadow.getElementById('ky-close').getBoundingClientRect().bottom+12;
  const last=kyShadow.getElementById('ky-guide-marker').getBoundingClientRect().top-12;
  if(bounds.top<first||bounds.bottom>last){
    kyPanel.scrollTop+=Math.round((bounds.top+bounds.bottom-first-last)/2);
  }
  kyShadow.getElementById('ky-guide-return').focus({preventScroll:true});
}
function kyGuideUpdate(){
  if(!kyGuideActive)return;
  const {key,control}=kyGuideActive;
  const name=key==='translate'?control.textContent:kyT(key);
  const text=kyT(control.disabled?'help.disabled':'help.found',{name});
  const status=kyShadow.getElementById('ky-guide-status');
  if(status.textContent!==text)status.textContent=text;
  kyShadow.getElementById('ky-guide-marker').hidden=false;
}
function kyGuideClear(){
  if(!kyGuideActive)return;
  kyGuideActive.highlight.classList.remove('ky-guide-found');
  kyShadow.getElementById('ky-guide-marker').hidden=true;
  kyGuideActive=null;
}
function kyGuideMount($){
  $('help-back').onclick=$('help-back-bottom').onclick=()=>kyShowView('queue');
  $('ky-guide-return').onclick=()=>{
    if(!kyGuideActive)return;
    const {top,source}=kyGuideActive;
    kyShowView('help');
    kyPanel.scrollTop=top;
    if(source.isConnected)source.focus({preventScroll:true});
  };
  for(const event of ['click','input'])$('view-queue').addEventListener(event,kyGuideClear);
}


function kyThemeChoice(value){
  return value==='light'||value==='dark'?value:'system';
}
function kyResolvedTheme(choice,dark){
  return kyThemeChoice(choice)==='system'?(dark?'dark':'light'):choice;
}
function kyLessonGroups(lessons){
  const unfinished=lessons.filter(l=>l.videoCompletion==='incomplete');
  const queue=unfinished.filter(l=>!l.expired&&l.available===true);
  const expired=unfinished.filter(l=>l.expired);
  const unavailable=lessons.filter(l=>l.videoCompletion==='unknown'||(l.videoCompletion==='incomplete'&&!l.expired&&l.available!==true));
  return {queue,expired,unavailable,displayed:[...queue,...expired,...unavailable]};
}
let kyShadow,kyPanel,kySelected=null,kyNoticeLang=null,kyView='queue';
function kyPanelOpen(open){
  if(!open)kyGuideClear();
  kyPanel.hidden=!open;
  const prompt=kyShadow.getElementById('ky-open-prompt');
  if(open){kyShadow.getElementById('message').after(prompt);kyRender();}
  else kyShadow.append(prompt);
}
function kyShowView(next){
  kyView=next;if(!kyShadow)return;
  kyGuideClear();
  if(next==='help')kyGuideRender();
  const q=kyShadow.getElementById('view-queue'),h=kyShadow.getElementById('view-help');
  if(!q||!h)return;
  q.hidden=next!=='queue';h.hidden=next!=='help';
  for(const [id,v] of [['nav-queue','queue'],['nav-help','help']]){const b=kyShadow.getElementById(id);if(!b)continue;b.classList.toggle('nav-active',v===next);b.setAttribute('aria-pressed',String(v===next));}
  if(kyPanel)kyPanel.scrollTop=0;
}
function kyApplyLabels(){
  if(kyPanel.lang===kyLangTag())return;
  kyPanel.lang=kyLangTag();
  for(const el of kyShadow.querySelectorAll('[data-ky]'))el.textContent=kyT(el.getAttribute('data-ky'));
  for(const [selector,key] of [
    ['#ky-close','close'],['.lang-switch','aria.lang'],['.controls','aria.settings'],
    ['.segments','scope.label'],['#rate-label','rate.aria'],['.stats','aria.stats'],['#catalog','aria.catalog']
  ])kyShadow.querySelector(selector).setAttribute('aria-label',kyT(key));
}
const kyPausedError=r=>r.paused&&r.mediaInfo?.mediaState==='error'&&r.recovery?.stage!=='waiting';
function kyFloatStatus(r,prompt,now=Date.now()){
  const status=(key,tone='active',vars)=>({text:kyT(key,vars),tone});
  if(!r)return status('launch','idle');
  if(r.status==='stopping')return status('float.save');
  if(r.status==='complete'&&r.task==='scan')return status('float.scanned','idle');
  if(r.status!=='running')return status('status.'+r.status,['partial','error'].includes(r.status)?'attention':'idle');
  if(prompt)return status(prompt,'attention');
  if(r.waitingAt||r.openPrompt)return status('float.pending','attention');
  if(r.plan?.stage==='scan'&&r.courseKeys.length)return status('plan.scan','active',{n:r.courseIndex+1,total:r.courseKeys.length});
  if(r.phase==='attendance-wait')return status('float.wait');
  if(r.phase==='verify'||r.phase==='confirm-lesson')return status('float.verify');
  if(r.phase==='blocked-save')return status('float.save');
  if(r.phase!=='playing')return status('float.load');
  if(kyPausedError(r))return status('float.pending','attention');
  if(r.recovery){
    const label=kyResumeStatus(r),n=Math.max(0,Math.ceil((r.recovery.due-now)/1000));
    if(label==='resume.wait')return status(n?'resume.wait':'resume.due','paused',{n});
    if(label==='resume.checking')return status('float.check');
    if(label!=='resume.held')return status('float.pending','attention');
    return status('float.pause','paused');
  }
  if(r.paused)return status('float.pause','paused');
  if(r.mediaInfo?.mediaState==='buffering')return status('mediaBuffering','buffer');
  return status(r.mediaInfo?.mediaState==='playing'?'float.play':'float.load');
}
let kyOrderSignature='';
function kyShowOrder($,s,p){
  const r=s.run,box=$('ky-order');
  box.hidden=p.mode!=='global'||!r?.plan||r.plan.stage==='scan'&&r.status!=='running';
  if(box.hidden)return null;
  const scanning=r.plan.stage==='scan',items=kyRank(s);
  const first=items[0];
  const active=r.status==='running'&&first&&r.courseKey===first.courseKey&&r.lessonId===first.id&&
    ['detail','opening','playing','verify','attendance-wait'].includes(r.phase);
  const title=l=>[kyDisplayTitle(s.catalog[l.courseKey]),kyDisplayTitle(l),kyLessonMeta(l).deadline].filter(Boolean).join(' · ');
  $('ky-order-label').textContent=scanning&&r.courseKeys.length?kyT('plan.scan',{n:r.courseIndex+1,total:r.courseKeys.length}):
    kyT(r.task==='scan'?'plan.preview':'plan.queue',{n:items.length});
  $('ky-order-first').textContent=scanning?kyT('plan.hint'):first?kyT(active?'plan.now':'plan.next')+' · '+title(first):kyT('plan.empty');
  $('ky-order-list').hidden=scanning||!items.length;
  const signature=JSON.stringify([r.token,kyLang,kyTitleRev,p.translate,scanning,items.map(l=>[l.courseKey,l.id,l.title,l.deadline,s.catalog[l.courseKey]?.title])]);
  if(signature!==kyOrderSignature){
    kyOrderSignature=signature;
    $('ky-order-list').replaceChildren(...(scanning?[]:items).map(l=>{
      const li=document.createElement('li');li.textContent=title(l);return li;
    }));
  }
  return !scanning&&first?.courseKey;
}
function kyMountPanel(){
  if(document.getElementById('kyungnam-queue-root'))return;
  const host=document.createElement('div');host.id='kyungnam-queue-root';document.documentElement.append(host);kyShadow=host.attachShadow({mode:'open'});
  kyShadow.innerHTML=`<style>${KY_CSS}</style><button class="ky-float" id="ky-launch">学习队列</button><div class="ky-panel" hidden><button class="ky-close" id="ky-close" aria-label="关闭队列页面">关闭 ×</button><div class="ky-layout">${KY_HTML}</div></div>`;
  kyPanel=kyShadow.querySelector('.ky-panel');const $=id=>kyShadow.getElementById(id);
  $('view-queue').insertAdjacentHTML('afterbegin','<button type="button" id="ky-help-mobile" class="secondary" data-ky="nav.help"></button>');
  $('ky-help-mobile').onclick=()=>kyShowView('help');
  $('catalog').insertAdjacentHTML('beforebegin','<section class="connection" style="flex-wrap:wrap;gap:12px"><label><input type="checkbox" id="round-confirm"> <span data-ky="consent"></span></label><button class="secondary" id="translate"></button><small role="status" id="translation-status"></small><details id="translation-info"><summary data-ky="diagnostic"></summary><code></code></details></section>');
  $('catalog').insertAdjacentHTML('beforebegin',`<section class="connection ky-unattended-row">
    <label><input type="checkbox" id="ky-unattended" aria-describedby="ky-unattended-hint"> <span data-ky="unattended.label"></span></label>
    <span id="ky-unattended-hint" data-ky="unattended.hint"></span>
  </section>
  <section class="connection ky-resume-row">
    <label><input type="checkbox" id="ky-resume" aria-describedby="ky-resume-hint"> <span data-ky="resume.label"></span></label>
    <label><span data-ky="resume.delay"></span><select id="ky-delay">${KY_RESUME_DELAYS.map(n=>'<option value="'+n+'">'+n+'</option>').join('')}</select></label>
    <label><span data-ky="resume.max"></span><select id="ky-tries"><option>1</option><option>2</option><option>3</option></select></label>
    <span id="ky-resume-hint" data-ky="resume.hint"></span>
  </section>
  <section class="connection ky-wake-row">
    <label><input type="checkbox" id="ky-wake" aria-describedby="ky-wake-status ky-wake-hint"> <span data-ky="wake.label"></span></label>
    <span id="ky-wake-status" role="status"></span>
    <span id="ky-wake-hint" data-ky="wake.hint"></span>
  </section>
  <details id="ky-order" hidden>
    <summary><strong id="ky-order-label"></strong><span id="ky-order-first"></span></summary>
    <div data-ky="plan.hint"></div><ol id="ky-order-list"></ol>
  </details>`);
  $('run-log').insertAdjacentHTML('afterend','<details id="outcomes"><summary></summary><ul></ul></details>');
  $('run-log').insertAdjacentHTML('afterend','<details id="ky-trace"><summary data-ky="traceTitle"></summary><pre></pre></details>');
  $('ky-trace').ontoggle=kyRenderTrace;
  kyPanel.insertAdjacentHTML('afterend',`<section id="ky-open-prompt" hidden>
    <strong id="ky-prompt-heading"></strong><div id="ky-prompt-note" role="status"></div>
    <button type="button" class="primary" id="ky-hold" data-ky="resume.hold" hidden></button>
    <button type="button" class="primary" id="ky-retry-open" data-ky="retryOpen"></button>
  </section>`);
  $('ky-retry-open').onclick=()=>{
    if(!kyRetryOpen())$('ky-prompt-note').textContent=kyT('retryChanged');
  };
  $('round-confirm').onchange=e=>{
    const r=kyLoad().run;
    // A preference change is not a platform confirmation.
    const nativeConfirm=globalThis.__kyDialogGuard?.original||window.confirm;
    const yes=e.target.checked&&nativeConfirm.call(unsafeWindow,kyT('warning'));
    e.target.checked=yes;
    if(r?.status==='running')GM_setValue(KY_CONFIRM,yes?r.token:'');else kyOptIn=yes;
    kyRender();
  };
  $('translate').onclick=()=>{
    const prefs=kyPrefs(),on=!prefs.translate||kyTitleRetry();
    GM_setValue('kyungnam-queue-settings',{...prefs,translate:on});
    kyTranslate(Object.values(kyLoad().catalog),true);kyRender();
  };
  const note=text=>{$('message').textContent=kyLoc(text);};
  const safe=fn=>()=>{try{fn();}catch(e){note(e.message);}};
  const updatePrefs=extra=>{const p={...kyPrefs(),...extra};GM_setValue('kyungnam-queue-settings',p);if(extra.lang)kySetLang(extra.lang);kyRender();};
  $('ky-launch').onclick=()=>kyPanelOpen(kyPanel.hidden);$('ky-close').onclick=()=>kyPanelOpen(false);
  kyGuideMount($);
  $('nav-queue').onclick=()=>kyShowView('queue');$('nav-help').onclick=()=>kyShowView('help');
  for(const [id,lang] of [['lang-zh','zh'],['lang-en','en'],['lang-ko','ko']])$(id).onclick=()=>updatePrefs({lang});
  const systemTheme=globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const applyTheme=value=>{
    $('ky-theme').value=kyThemeChoice(value);
    host.dataset.theme=kyResolvedTheme(value,systemTheme?.matches);
  };
  systemTheme?.addEventListener('change',()=>applyTheme(kyPrefs().theme));
  $('ky-theme').onchange=e=>updatePrefs({theme:kyThemeChoice(e.target.value)});
  $('ky-wake').onchange=e=>{updatePrefs({wakeLock:e.target.checked});kySyncWake();};
  for(const [id,key] of [['ky-resume','autoResume'],['ky-delay','resumeDelay'],['ky-tries','resumeAttempts']]){
    $(id).onchange=e=>{
      if(!kyActive(kyLoad().run))updatePrefs({[key]:id==='ky-resume'?e.target.checked:Number(e.target.value)});
    };
  }
  $('ky-unattended').onchange=e=>{
    const live=kyLoad().run;
    if(kyActive(live)){e.target.checked=live.unattended===true;return;}
    updatePrefs({unattended:e.target.checked});
  };
  $('current').onclick=()=>updatePrefs({mode:'current'});$('global').onclick=()=>updatePrefs({mode:'global'});
  $('rate').oninput=e=>updatePrefs({rate:parseRate(e.target.value)});
  $('scan').onclick=safe(kyScan);$('start').onclick=safe(()=>kyStart('play'));$('stop').onclick=safe(kyStop);$('reset').onclick=safe(kyForceReset);
  let kyRenderSig='',outcomeSig='',outcomeRun,expandedOnce=false;
  let titlePrefix='',countdown;
  function indicatePrompt(label){
    // Remove only the prefix we added. The platform may update its own title.
    const current=document.title||'';
    const base=titlePrefix&&current.startsWith(titlePrefix)?current.slice(titlePrefix.length):current;
    titlePrefix=label?'['+kyT(label)+'] ':'';
    if(titlePrefix+base!==current)document.title=titlePrefix+base;
  }
  kyRender=()=>{
    const s=kyLoad(),r=s.run,p=kyPrefs(),running=['running','stopping'].includes(r?.status);
    kySetLang(p.lang);
    applyTheme(p.theme);
    // 播放期间 MEDIA_TICK 每 2 秒触发一次保存和渲染；状态没变时跳过整页重建，
    // 避免抢焦点、丢文本选择。
    const lastLog=r?.logs?.[r.logs.length-1];
    const catalogSig=Object.values(s.catalog||{}).map(c=>[c.key,c.title,c.section,(c.lessons||[]).map(l=>[l.id,l.title,l.position,l.week,l.duration,l.deadline,l.videoCompletion,l.available?1:0,l.expired?1:0].join('')).join(','),c.lessons?c.lessons.length:'-'].join(':')).join('|');
    const courses=p.mode==='global'&&r?.plan&&r.courseKeys.length?
      r.courseKeys.map(k=>s.catalog[k]).filter(Boolean):Object.values(s.catalog||{});
    if(!kyOwn(r))kyTranslate(courses);
    const consent=running&&r.task==='play'?kyEnabled(r):kyOptIn;
    const unattended=running?r.unattended===true:p.unattended!==false;
    const sig=[p.autoResume,p.resumeDelay,p.resumeAttempts,r?.recovery&&kyHeld(r),JSON.stringify(r?.recovery),r?.plan?.stage,r?.courseIndex,r?.lessonId,r?.waitingAt,unattended,r?.openPrompt?.kind,r?.openPrompt?.loadingUntil,r?.openPrompt?.retryAt,r?.openPrompt?.deferAt,!!kyOwn(r),p.wakeLock,kyWakeStatus,kyTabNotice,r?.paused,r?.mediaInfo?.mediaState,r?.interrupted,consent,kyTitleRev,p.translate,KY_VERSION,kyLang,p.mode,p.rate,kySelected,r?.status,r?.phase,r?.message,r?.actualRate,Math.floor((Number(r?.mediaTime)||0)/5),r?.mediaDuration,r?.lastMediaTick?1:0,r?.logs?.length,lastLog?.at,lastLog?.text,r?.courseKey,catalogSig].join('§');
    const nextOutcomes=JSON.stringify([r?.token,!!r?.openPrompt,r?.issues,r?.results]);
    if(sig===kyRenderSig&&nextOutcomes===outcomeSig)return;
    outcomeSig=nextOutcomes;
    kyRenderSig=sig;
    kyApplyLabels();
    if(kyView==='help')kyGuideRender();
    for(const [id,lang] of [['lang-zh','zh'],['lang-en','en'],['lang-ko','ko']]){const on=kyLang===lang;$(id).classList.toggle('selected',on);$(id).setAttribute('aria-pressed',String(on));}
    const notice=r?.interrupted?'checkWorker':(kyTabNotice||'notice');
    if(kyNoticeLang!==kyLang||$('message').textContent!==kyT(notice)){
      kyNoticeLang=kyLang;$('message').textContent=kyT(notice);$('ky-close').textContent=kyT('close');
    }
    $('source').textContent='Tampermonkey · v'+KY_VERSION;
    for(const n of ['current','global']){$(n).classList.toggle('selected',p.mode===n);$(n).setAttribute('aria-pressed',String(p.mode===n));}
    $('rate').value=p.rate;$('rate-label').textContent=p.rate+'×';
    $('scope-note').textContent=kyT(p.mode==='global'?'scope.note.global':'scope.note.current');
    const footer=kyShadow.getElementById('sidebar-footer-text');if(footer)footer.textContent=kyT('sidebar.normal');
    for(const n of ['current','global','rate','scan','start'])$(n).disabled=running;$('stop').disabled=!running;
    $('start').disabled=running||!!r?.interrupted;
    $('reset').disabled=!r||!['running','stopping','error'].includes(r.status);
    $('actual-rate').textContent=r?.actualRate?r.actualRate+'×':kyT('stats.unknown');
    const statusLabel=r?(kyT('status.'+r.status)==='status.'+r.status?r.status:kyT('status.'+r.status)):'';
    const mediaClock=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'--:--';
    let runMessage=r?.message;
    if(r?.status==='running'&&r.phase==='playing'&&r.lastMediaTick){
      const time=mediaClock(r.mediaTime),duration=mediaClock(r.mediaDuration);
      const label=kyPausedError(r)?'resume.source':r.recovery?kyResumeStatus(r):r.paused?'mediaPaused':r.mediaInfo?.mediaState==='buffering'?'mediaBuffering':null;
      runMessage=label?kyT(label)+' · '+time+' / '+duration:kyT('status.playing',{time,duration});
    }
    const pendingOpen=!!(r?.openPrompt&&r.status==='running'&&r.phase==='opening');
    const isWorker=!!kyOwn(r);
    const showPrompt=pendingOpen&&(isWorker||r.token===kyChildToken||r.token===kyTab.kyManagerToken);
    const retryAt=pendingOpen&&r.openPrompt.retryAt;
    const scheduledAt=retryAt||(pendingOpen&&r.openPrompt.deferAt);
    const loading=pendingOpen&&!!r.openPrompt.loadingUntil;
    const label=loading?'prompt.loading':scheduledAt?(retryAt?'waitingRetry':'waitingDefer'):'pendingLabel';
    indicatePrompt(isWorker&&(showPrompt?label:r?.recovery?.stage==='manual'&&kyResumeStatus(r)!=='resume.held'?'float.pending':''));
    $('ky-retry-open').hidden=!showPrompt||!isWorker||loading;
    if(loading){
      runMessage=kyT('openingLoading');
      $('ky-prompt-heading').textContent=[kyT(label),r.before?.title].filter(Boolean).join(' · ');
      $('ky-prompt-note').textContent=runMessage;
    }else if(pendingOpen){
      const category=kyT('prompt.'+r.openPrompt.kind);
      const time=scheduledAt&&new Date(scheduledAt).toLocaleTimeString(kyLangTag(),{
        hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
      });
      const schedule=time?kyT(retryAt?'promptRetryAt':'promptDeferAt',{time}):'';
      runMessage=category+' · '+(schedule||kyT('promptPending'));
      $('ky-prompt-heading').textContent=[category,r.before?.title].filter(Boolean).join(' · ');
      const action=scheduledAt?(isWorker?'promptEarlyWorker':'promptEarlyManager'):(isWorker?'promptWorker':'promptManager');
      $('ky-prompt-note').textContent=[schedule,kyT(action),r.openPrompt.kind==='device'&&kyT('promptDeviceNote')].filter(Boolean).join(' ');
    }
    const counting=r?.phase==='playing'&&r.status==='running'&&r.recovery&&kyResumeStatus(r)==='resume.wait';
    const canHold=counting&&kyCanHold(r)&&!pendingOpen;
    $('ky-open-prompt').hidden=!(showPrompt||canHold);
    $('ky-hold').hidden=!canHold;
    $('ky-hold').onclick=canHold?()=>kyHoldPause(r.recovery.id):null;
    if(canHold)$('ky-prompt-note').textContent=r.before?.title||'';
    const updateClock=()=>{
      const view=kyFloatStatus(r,showPrompt&&label);
      $('ky-launch').textContent=!r||showPrompt||counting?view.text:kyT('launch')+' · '+view.text;
      $('ky-launch').dataset.state=view.tone;
      if(canHold)$('ky-prompt-heading').textContent=view.text;
      const detail=counting?view.text:kyLoc(runMessage||'');
      $('run-status').textContent=r?(pendingOpen?kyT(label):statusLabel)+' · '+detail:kyT('run.idle.detail');
    };
    clearInterval(countdown);
    updateClock();
    // Countdown ticks only touch labels. No GM writes or list reconstruction.
    if(counting)countdown=setInterval(updateClock,1000);
    const policy=running&&r.task==='play'?(r.resumePolicy||{...kyResumePolicy(p),enabled:false}):kyResumePolicy(p);
    $('ky-resume').checked=policy.enabled;$('ky-resume').disabled=running;
    $('ky-delay').value=String(policy.delay);$('ky-tries').value=String(policy.max);
    for(const option of $('ky-delay').options)option.textContent=kyT('resume.seconds',{n:option.value});
    for(const id of ['ky-delay','ky-tries'])$(id).disabled=running||!policy.enabled;
    $('run-log').replaceChildren(...(r?.logs||[]).slice(-8).reverse().map(l=>{const li=document.createElement('li');li.textContent=new Date(l.at).toLocaleTimeString(kyLangTag(),{timeZone:'Asia/Shanghai'})+' '+kyLoc(l.text);return li;}));
    $('round-confirm').checked=consent;$('round-confirm').disabled=r?.status==='stopping'||(running&&r.task==='scan');
    $('ky-unattended').checked=unattended;$('ky-unattended').disabled=running;
    $('ky-wake').checked=p.wakeLock!==false;
    $('ky-wake-status').dataset.state=kyWakeStatus;
    $('ky-wake-status').textContent=kyT('wake.'+kyWakeStatus);
    $('translate').disabled=kyLang==='ko'||!!kyOwn(r);
    $('translate').textContent=kyT(p.translate&&kyLang!=='ko'&&!kyTitleRetry()?'original':'translate');
    kyGuideUpdate();
    $('translation-status').textContent=kyTitleStatus?kyT(kyTitleStatus):'';
    $('translation-info').hidden=!kyTitleDetail;
    $('translation-info').querySelector('code').textContent=kyTitleDetail;
    const results=Object.values(r?.results||{}).map(x=>x.status==='retrying'?{...x,status:'pending'}:x).concat((r?.issues||[]).map(x=>({...x,status:'skipped'})));
    const report=$('outcomes');report.hidden=!results.length;
    if(outcomeRun!==r?.token){
      outcomeRun=r?.token;expandedOnce=false;report.open=false;
    }
    // Surface skipped items once per run, then respect a manual collapse.
    if(!expandedOnce&&results.length&&(r.openPrompt||r.status==='error'||r.status==='partial')){
      report.open=true;expandedOnce=true;
    }
    const outcomeTypes=['done','incomplete','unknown','skipped','pending'];
    if(results.some(x=>x.status==='deferred'))outcomeTypes.push('deferred');
    report.querySelector('summary').textContent=outcomeTypes.map(k=>kyT(k)+' '+results.filter(x=>x.status===k).length).join(' · ');
    report.querySelector('ul').replaceChildren(...results.map(x=>{
      const li=document.createElement('li');
      const course=s.catalog[x.courseKey];
      const lesson=x.lessonId&&course?.lessons?.find(l=>String(l.id)===String(x.lessonId));
      const unit=x.title&&x.title!==lesson?.title?kyDisplayTitle(x):'';
      const reason=x.message?kyLoc(x.message):x.expired?kyT('badge.expired'):'';
      li.textContent=[kyT(x.status),course?.title?kyDisplayTitle(course):x.courseKey,
        lesson?.title?kyDisplayTitle(lesson):x.lessonId,unit,x.unitId,reason].filter(Boolean).join(' · ');
      return li;
    }));
    $('catalog').replaceChildren(...courses.map(c=>{const b=document.createElement('button');b.className='catalog-item';b.disabled=!c.lessons;const name=document.createElement('span'),status=document.createElement('small');name.textContent=kyDisplayTitle(c);status.textContent=c.lessons?kyT('catalog.unfinished',{n:c.lessons.filter(l=>l.videoCompletion!=='complete').length}):kyT('catalog.unscanned');b.append(name,status);b.onclick=()=>{kySelected=c.key;kyRender();};return b;}));
    const first=kyShowOrder($,s,p);
    const visible=courses.filter(x=>x.lessons);
    const c=visible.find(x=>x.key===kySelected)||visible.find(x=>x.key===first)||visible.find(x=>x.key===r?.courseKey)||visible[0];
    if(!c){$('lessons').replaceChildren();for(const n of ['total','completed','pending'])$(n).textContent='—';$('course-title').textContent=kyT('course.waiting');$('course-badge').textContent='';$('queue-count').textContent='';return;}
    const {queue,expired,unavailable,displayed}=kyLessonGroups(c.lessons);
    $('course-title').textContent=kyDisplayTitle(c);$('course-badge').textContent=c.section||c.key;
    $('total').textContent=c.total??c.lessons.length;$('completed').textContent=c.completed??c.lessons.filter(l=>l.videoCompletion==='complete').length;$('pending').textContent=displayed.length;
    $('queue-count').textContent=kyT('queue.count',{n:queue.length})+(expired.length?kyT('queue.expired',{n:expired.length}):'')+(unavailable.length?kyT('queue.unavailable',{n:unavailable.length}):'');$('empty').hidden=displayed.length!==0;
    $('lessons').replaceChildren(...displayed.map((l,i)=>{const row=document.createElement('div');row.className='lesson';const n=document.createElement('span'),wrap=document.createElement('div'),name=document.createElement('h3'),meta=document.createElement('small'),duration=document.createElement('span'),deadline=document.createElement('span');n.className='ordinal';n.textContent=i>=queue.length?'—':String(i+1).padStart(2,'0');const labels=kyLessonMeta(l);name.textContent=kyDisplayTitle(l)||l.title||'';meta.textContent=labels.position;if(l.videoCompletion==='unknown'||l.expired||!l.available||l.attendance==='attended'){const b=document.createElement('span');b.className='badge';b.textContent=l.videoCompletion==='unknown'?kyT('unknown'):l.expired?kyT('badge.expired'):!l.available?kyT('badge.unavailable'):kyT('badge.attended');meta.append(b);}wrap.append(name,meta);duration.className='duration';duration.textContent=l.duration||'—';deadline.className=l.expired?'deadline expired':'deadline';deadline.textContent=labels.deadline;row.append(n,wrap,duration,deadline);return row;}));
  };
  kyRender();kyShowView(kyView);
}


kyBoot();
})();
