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
