// Use site controls and real HTML media only; never write progress endpoints.
const normalizeConfirm=message=>String(message).replace(/\u00a0/g,' ').replace(/[\r\n\t]+/g,' ').replace(/\s+/g,' ').trim();
const pageWindowRef=()=>typeof unsafeWindow!=='undefined'?unsafeWindow:window;
// 平台的确认框可能在异步请求之后才弹；补丁必须在点击后继续存活一小段时间。
// 只自动接受已知的提示，其余（认证、其他设备）原样交给页面自己的 confirm。
const kyConfirmPolicies=[];
let kyConfirmInstalled=false;
function kyArmConfirm(match,ttl=30000){
  if(!kyConfirmInstalled){
    const base=pageWindowRef().confirm;
    const wrap=function(message){
      const text=normalizeConfirm(message),now=Date.now();
      for(let i=kyConfirmPolicies.length-1;i>=0;i--){
        const p=kyConfirmPolicies[i];
        if(p.until<now){kyConfirmPolicies.splice(i,1);continue;}
        if(p.match(text))return true;
      }
      return base.call(pageWindowRef(),message);
    };
    pageWindowRef().confirm=wrap;
    kyConfirmInstalled=true;
  }
  kyConfirmPolicies.push({until:Date.now()+ttl,match});
}
export function clickCourseCard(key) {
  const a=Array.from(document.querySelectorAll('a.sub_open[kj]')).find(e=>e.getAttribute('kj')===key);
  if(!a)throw new Error('首页没有找到课程入口。');a.click();return true;
}
export function clickVideoUnit(id,allowExpired=false) {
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
export function saveAndExit() {
  const candidates=Array.from(document.querySelectorAll('button,a,input[type="button"]')).filter(e=>/exitLearning\s*\(\s*\)/.test(e.getAttribute('onclick')||''));
  const target=candidates.find(e=>e.getClientRects&&e.getClientRects().length)||candidates[0];
  kyArmConfirm(text=>text.includes('학습시간이 출석인정시간보다 적습니다')&&text.includes('나가시겠습니까'));
  if(target){target.click();return true;}
  // 选择器失效时退回调用平台自己的退出函数，避免整个队列停在这一步。
  const page=pageWindowRef();
  if(typeof page.exitLearning==='function'){page.exitLearning();return true;}
  throw new Error('未找到平台出勤／结束按钮。');
}
export function installPlaybackController(config) {
  if(globalThis.__kyQueueController?.token===config.token)return {installed:true};
  globalThis.__kyQueueController?.stop();
  let timer,video,stopped=false,lastTime=-1,lastMove=Date.now(),lastSentAt=0,rateWrites=0,ready=false,busy=false,loadRetries=0,stallNudges=0,stallRetries=0,loadStarted=config.startedAt,reloadingDocument=null;
  const idleLimit=()=>(typeof document!=='undefined'&&document.visibilityState==='hidden')?90000:45000;
  const send=(type,extra={})=>chrome.runtime.sendMessage({type,token:config.token,unitId:config.unitId,...extra}).catch(()=>{});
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
