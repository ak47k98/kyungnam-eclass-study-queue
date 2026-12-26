// Only new playback runs opt into this policy. Old runs keep their original behavior.
const KY_DEVICE_DELAYS=[60000,180000,300000];
const KY_OPEN_GRACE=30000;
const kyUnattended=r=>r?.unattended===true&&r.task==='play'&&r.status==='running';
const kyRetryable=x=>!!x&&!x.retried&&(x.status==='incomplete'||x.status==='deferred');
function kyOpeningGuard(r){
  const {token,ownerId,courseKey,lessonId,unitId,changedAt,openPrompt}=r;
  return live=>!!ownerId&&kyOwn(live)&&live.token===token&&live.ownerId===ownerId&&
    live.status==='running'&&live.phase==='opening'&&!live.waitingAt&&!kyStopRequested(live)&&
    live.courseKey===courseKey&&live.lessonId===lessonId&&live.unitId===unitId&&
    live.changedAt===changedAt&&live.openPrompt?.at===openPrompt?.at&&
    live.openPrompt?.kind===openPrompt?.kind;
}
function kyOpeningUnit(r){
  if(!kySameDetail(r)||r.lessonExpired)return null;
  try{
    const page=readLmsPage();
    assertCourseScope(page.courseKey,r);
    if(page.kind!=='detail'||page.courseKey!==r.courseKey||page.lessonId!==r.lessonId)return null;
    const matches=page.units.filter(u=>u.id===r.unitId);
    return matches.length===1?matches[0]:null;
  }catch{return null;}
}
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
  r.openPrompt={at:Date.now(),kind:r.openPrompt?.kind||'unknown'};
  r.lastAlive=Date.now();
  kyLog(r,kyT('retryChanged'));kySave(s,{guard});
}
function kyDeferOpen(s,reason,reload=false){
  const r=s.run;
  if(!kyUnattended(r)||r.phase!=='opening'||!kyOwn(r)||kyStopRequested(r)||r.waitingAt)return;
  const guard=kyOpeningGuard(r),unit=kyOpeningUnit(r);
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
  if(!guard(kyLoad().run))return;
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
  const due=p.kind==='device'&&p.retryAt&&now>=p.retryAt;
  const ordinary=p.kind==='routine'&&p.deferAt;
  if(due||(ordinary&&kyEnabled(r))){
    if(!kyRetryOpen(true)){
      if(kyOpeningUnit(r)?.percent===100)kyDeferOpen(s,'deferTimeout');
      else kyHoldOpening(s);
    }
    return true;
  }
  if(ordinary&&now>=p.deferAt){kyDeferOpen(s,'deferPrompt');return true;}
  return false;
}
function kyFinishDeferred(r,courseKey){
  for(const x of Object.values(r.results||{})){
    if(x.status==='deferred'&&(!courseKey||x.courseKey===courseKey)){
      x.status='skipped';x.message=kyT('openNotRetried');
    }
  }
}
