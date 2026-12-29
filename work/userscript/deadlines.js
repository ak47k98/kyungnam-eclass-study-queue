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
