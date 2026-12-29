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
