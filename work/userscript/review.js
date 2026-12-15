// A result belongs to one course, lesson and video, even when titles repeat.
const kyResultKey=(r,id=r.unitId)=>JSON.stringify([r.courseKey,r.lessonId,id]);
function kyPending(r){
  r.results??={};
  const key=kyResultKey(r);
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
    let status='unknown',timer;
    try{
      if(item.courseKey!==r.courseKey||readLmsPage().courseKey!==item.courseKey)throw Error();
      const u=await Promise.race([kyReadAttendance(item),new Promise((_,reject)=>{timer=setTimeout(reject,11000);})]);
      if(readLmsPage().courseKey===item.courseKey&&u?.id===item.unitId&&Number.isFinite(u.percent)&&u.percent>=0&&u.percent<=100)
        status=u.percent===100?'done':'incomplete';
    }catch{}finally{clearTimeout(timer);kyChecking=false;}
    const s=kyLoad(),live=s.run;
    if(!kyOwn(live)||live.token!==r.token||live.status!=='running'||kyStopRequested(live)||live.results?.[key]?.status!=='pending')return;
    live.results[key].status=status;
    kyLog(live,kyT(status)+' · '+(item.title||item.unitId));kySave(s);
    if(finishCourse)kyNextCourse(s);else kyAdvance();
  })();
  return true;
}
const KY_CONFIRM='kyungnam-round-confirm';
const kyEnabled=r=>!!r&&r.status==='running'&&GM_getValue(KY_CONFIRM,'')===r.token;
let kyOptIn=false;
const kySensitive=/로그인|인증|비밀번호|기기|브라우저|보안|권한|결제|삭제|제출|탈퇴|초기화|계정|다른 장치|로그아웃|접속|login|sign.?in|sign.?out|auth|verif|device|password|permission|delete|reset|payment|submit|captcha|account|security|otp|登录|退出登录|验证|密码|删除|安全|授权|设备|提交|支付|账号|重置/i;
function kyInstallDialogGuard(){
  if(globalThis.__kyDialogGuard)return;
  const original=unsafeWindow.confirm;
  const guard=function(message){
    const state=kyLoad(),r=state.run;
    const manual=()=>original.call(unsafeWindow,message);
    if(!kyOwn(r)||!r.ownerId||Date.now()-r.lastAlive>300000||!['running','stopping'].includes(r.status))return manual();
    let page;
    try{page=readLmsPage();}catch{return manual();}
    if(page.courseKey!==r.courseKey)return manual();
    const text=normalizeConfirm(message);
    const exiting=page.kind==='player'&&['verify','blocked-save','stopping-save'].includes(r.phase);
    const opening=page.kind==='detail'&&page.lessonId===r.lessonId&&r.phase==='opening';
    const known=kyConfirmPolicies.some(p=>p.until>=Date.now()&&p.match(text));
    const safe=(opening||exiting)&&Date.now()-(exiting?r.exitClickAt:r.changedAt)<30000&&text.length>0&&text.length<300&&!kySensitive.test(text)&&!/(https?:|www\.)/i.test(text);
    const routine=exiting
      ? /^(?:end this (?:video|lesson)|结束(?:本节)?(?:视频|学习)|(?:학습|수강)을 종료하시겠습니까)[?？]$/i.test(text)
      : /^(?:play this (?:video|lesson)|播放(?:本节)?视频|(?:학습|수강)을 시작하시겠습니까)[?？]$/i.test(text);
    if(safe&&(known||(kyEnabled(r)&&routine&&!kyStopRequested(r)))){
      kyLog(r,kyT('accepted')+' · '+r.phase);kySave(state);return true;
    }
    r.waitingAt=Date.now();kyLog(r,kyT('manual')+' · '+r.phase);kySave(state);
    let answer=false;
    try{answer=manual();return answer;}
    finally{
      const s=kyLoad(),live=s.run;
      if(kyOwn(live)&&live.token===r.token&&['running','stopping'].includes(live.status)){
        const now=Date.now(),elapsed=now-r.waitingAt;
        live.waitingAt=0;live.lastAlive=now;live.changedAt=now;
        for(const k of ['stopAt','attendanceWaitStartedAt','attendanceLastProgressAt','lastMediaTick','courseClickAt'])if(live[k])live[k]+=Math.min(elapsed,Math.max(0,now-live[k]));
        if(exiting)live.exitClickAt=now;
        if(!answer||/다른 기기|other device|其他设备/i.test(text)){live.status='error';kyLog(live,kyT('cancelled'));globalThis.__kyQueueController?.stop();}
        else kyLog(live,kyT('resume'));
        kySave(s);
      }
    }
  };
  globalThis.__kyDialogGuard={original,guard};
  unsafeWindow.confirm=guard;
}
