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
