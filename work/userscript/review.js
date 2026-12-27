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
