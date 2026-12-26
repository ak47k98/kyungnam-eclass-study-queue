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
