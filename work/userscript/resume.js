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
