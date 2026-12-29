function kyThemeChoice(value){
  return value==='light'||value==='dark'?value:'system';
}
function kyResolvedTheme(choice,dark){
  return kyThemeChoice(choice)==='system'?(dark?'dark':'light'):choice;
}
function kyLessonGroups(lessons){
  const unfinished=lessons.filter(l=>l.videoCompletion==='incomplete');
  const queue=unfinished.filter(l=>!l.expired&&l.available===true);
  const expired=unfinished.filter(l=>l.expired);
  const unavailable=lessons.filter(l=>l.videoCompletion==='unknown'||(l.videoCompletion==='incomplete'&&!l.expired&&l.available!==true));
  return {queue,expired,unavailable,displayed:[...queue,...expired,...unavailable]};
}
let kyShadow,kyPanel,kySelected=null,kyNoticeLang=null,kyView='queue';
function kyPanelOpen(open){
  if(!open)kyGuideClear();
  kyPanel.hidden=!open;
  const prompt=kyShadow.getElementById('ky-open-prompt');
  if(open){kyShadow.getElementById('message').after(prompt);kyRender();}
  else kyShadow.append(prompt);
}
function kyShowView(next){
  kyView=next;if(!kyShadow)return;
  kyGuideClear();
  if(next==='help')kyGuideRender();
  const q=kyShadow.getElementById('view-queue'),h=kyShadow.getElementById('view-help');
  if(!q||!h)return;
  q.hidden=next!=='queue';h.hidden=next!=='help';
  for(const [id,v] of [['nav-queue','queue'],['nav-help','help']]){const b=kyShadow.getElementById(id);if(!b)continue;b.classList.toggle('nav-active',v===next);b.setAttribute('aria-pressed',String(v===next));}
  if(kyPanel)kyPanel.scrollTop=0;
}
function kyApplyLabels(){
  if(kyPanel.lang===kyLangTag())return;
  kyPanel.lang=kyLangTag();
  for(const el of kyShadow.querySelectorAll('[data-ky]'))el.textContent=kyT(el.getAttribute('data-ky'));
  for(const [selector,key] of [
    ['#ky-close','close'],['.lang-switch','aria.lang'],['.controls','aria.settings'],
    ['.segments','scope.label'],['#rate-label','rate.aria'],['.stats','aria.stats'],['#catalog','aria.catalog']
  ])kyShadow.querySelector(selector).setAttribute('aria-label',kyT(key));
}
const kyPausedError=r=>r.paused&&r.mediaInfo?.mediaState==='error'&&r.recovery?.stage!=='waiting';
function kyFloatStatus(r,prompt,now=Date.now()){
  const status=(key,tone='active',vars)=>({text:kyT(key,vars),tone});
  if(!r)return status('launch','idle');
  if(r.status==='stopping')return status('float.save');
  if(r.status==='complete'&&r.task==='scan')return status('float.scanned','idle');
  if(r.status!=='running')return status('status.'+r.status,['partial','error'].includes(r.status)?'attention':'idle');
  if(prompt)return status(prompt,'attention');
  if(r.waitingAt||r.openPrompt)return status('float.pending','attention');
  if(r.plan?.stage==='scan'&&r.courseKeys.length)return status('plan.scan','active',{n:r.courseIndex+1,total:r.courseKeys.length});
  if(r.phase==='attendance-wait')return status('float.wait');
  if(r.phase==='verify'||r.phase==='confirm-lesson')return status('float.verify');
  if(r.phase==='blocked-save')return status('float.save');
  if(r.phase!=='playing')return status('float.load');
  if(kyPausedError(r))return status('float.pending','attention');
  if(r.recovery){
    const label=kyResumeStatus(r),n=Math.max(0,Math.ceil((r.recovery.due-now)/1000));
    if(label==='resume.wait')return status(n?'resume.wait':'resume.due','paused',{n});
    if(label==='resume.checking')return status('float.check');
    if(label!=='resume.held')return status('float.pending','attention');
    return status('float.pause','paused');
  }
  if(r.paused)return status('float.pause','paused');
  if(r.mediaInfo?.mediaState==='buffering')return status('mediaBuffering','buffer');
  return status(r.mediaInfo?.mediaState==='playing'?'float.play':'float.load');
}
let kyOrderSignature='';
function kyShowOrder($,s,p){
  const r=s.run,box=$('ky-order');
  box.hidden=p.mode!=='global'||!r?.plan||r.plan.stage==='scan'&&r.status!=='running';
  if(box.hidden)return null;
  const scanning=r.plan.stage==='scan',items=kyRank(s);
  const first=items[0];
  const active=r.status==='running'&&first&&r.courseKey===first.courseKey&&r.lessonId===first.id&&
    ['detail','opening','playing','verify','attendance-wait'].includes(r.phase);
  const title=l=>[kyDisplayTitle(s.catalog[l.courseKey]),kyDisplayTitle(l),kyLessonMeta(l).deadline].filter(Boolean).join(' · ');
  $('ky-order-label').textContent=scanning&&r.courseKeys.length?kyT('plan.scan',{n:r.courseIndex+1,total:r.courseKeys.length}):
    kyT(r.task==='scan'?'plan.preview':'plan.queue',{n:items.length});
  $('ky-order-first').textContent=scanning?kyT('plan.hint'):first?kyT(active?'plan.now':'plan.next')+' · '+title(first):kyT('plan.empty');
  $('ky-order-list').hidden=scanning||!items.length;
  const signature=JSON.stringify([r.token,kyLang,kyTitleRev,p.translate,scanning,items.map(l=>[l.courseKey,l.id,l.title,l.deadline,s.catalog[l.courseKey]?.title])]);
  if(signature!==kyOrderSignature){
    kyOrderSignature=signature;
    $('ky-order-list').replaceChildren(...(scanning?[]:items).map(l=>{
      const li=document.createElement('li');li.textContent=title(l);return li;
    }));
  }
  return !scanning&&first?.courseKey;
}
function kyMountPanel(){
  if(document.getElementById('kyungnam-queue-root'))return;
  const host=document.createElement('div');host.id='kyungnam-queue-root';document.documentElement.append(host);kyShadow=host.attachShadow({mode:'open'});
  kyShadow.innerHTML=`<style>${KY_CSS}</style><button class="ky-float" id="ky-launch">学习队列</button><div class="ky-panel" hidden><button class="ky-close" id="ky-close" aria-label="关闭队列页面">关闭 ×</button><div class="ky-layout">${KY_HTML}</div></div>`;
  kyPanel=kyShadow.querySelector('.ky-panel');const $=id=>kyShadow.getElementById(id);
  $('view-queue').insertAdjacentHTML('afterbegin','<button type="button" id="ky-help-mobile" class="secondary" data-ky="nav.help"></button>');
  $('ky-help-mobile').onclick=()=>kyShowView('help');
  $('catalog').insertAdjacentHTML('beforebegin','<section class="connection" style="flex-wrap:wrap;gap:12px"><label><input type="checkbox" id="round-confirm"> <span data-ky="consent"></span></label><button class="secondary" id="translate"></button><small role="status" id="translation-status"></small><details id="translation-info"><summary data-ky="diagnostic"></summary><code></code></details></section>');
  $('catalog').insertAdjacentHTML('beforebegin',`<section class="connection ky-unattended-row">
    <label><input type="checkbox" id="ky-unattended" aria-describedby="ky-unattended-hint"> <span data-ky="unattended.label"></span></label>
    <span id="ky-unattended-hint" data-ky="unattended.hint"></span>
  </section>
  <section class="connection ky-resume-row">
    <label><input type="checkbox" id="ky-resume" aria-describedby="ky-resume-hint"> <span data-ky="resume.label"></span></label>
    <label><span data-ky="resume.delay"></span><select id="ky-delay">${KY_RESUME_DELAYS.map(n=>'<option value="'+n+'">'+n+'</option>').join('')}</select></label>
    <label><span data-ky="resume.max"></span><select id="ky-tries"><option>1</option><option>2</option><option>3</option></select></label>
    <span id="ky-resume-hint" data-ky="resume.hint"></span>
  </section>
  <section class="connection ky-wake-row">
    <label><input type="checkbox" id="ky-wake" aria-describedby="ky-wake-status ky-wake-hint"> <span data-ky="wake.label"></span></label>
    <span id="ky-wake-status" role="status"></span>
    <span id="ky-wake-hint" data-ky="wake.hint"></span>
  </section>
  <details id="ky-order" hidden>
    <summary><strong id="ky-order-label"></strong><span id="ky-order-first"></span></summary>
    <div data-ky="plan.hint"></div><ol id="ky-order-list"></ol>
  </details>`);
  $('run-log').insertAdjacentHTML('afterend','<details id="outcomes"><summary></summary><ul></ul></details>');
  $('run-log').insertAdjacentHTML('afterend','<details id="ky-trace"><summary data-ky="traceTitle"></summary><pre></pre></details>');
  $('ky-trace').ontoggle=kyRenderTrace;
  kyPanel.insertAdjacentHTML('afterend',`<section id="ky-open-prompt" hidden>
    <strong id="ky-prompt-heading"></strong><div id="ky-prompt-note" role="status"></div>
    <button type="button" class="primary" id="ky-hold" data-ky="resume.hold" hidden></button>
    <button type="button" class="primary" id="ky-retry-open" data-ky="retryOpen"></button>
  </section>`);
  $('ky-retry-open').onclick=()=>{
    if(!kyRetryOpen())$('ky-prompt-note').textContent=kyT('retryChanged');
  };
  $('round-confirm').onchange=e=>{
    const r=kyLoad().run;
    // A preference change is not a platform confirmation.
    const nativeConfirm=globalThis.__kyDialogGuard?.original||window.confirm;
    const yes=e.target.checked&&nativeConfirm.call(unsafeWindow,kyT('warning'));
    e.target.checked=yes;
    if(r?.status==='running')GM_setValue(KY_CONFIRM,yes?r.token:'');else kyOptIn=yes;
    kyRender();
  };
  $('translate').onclick=()=>{
    const prefs=kyPrefs(),on=!prefs.translate||kyTitleRetry();
    GM_setValue('kyungnam-queue-settings',{...prefs,translate:on});
    kyTranslate(Object.values(kyLoad().catalog),true);kyRender();
  };
  const note=text=>{$('message').textContent=kyLoc(text);};
  const safe=fn=>()=>{try{fn();}catch(e){note(e.message);}};
  const updatePrefs=extra=>{const p={...kyPrefs(),...extra};GM_setValue('kyungnam-queue-settings',p);if(extra.lang)kySetLang(extra.lang);kyRender();};
  $('ky-launch').onclick=()=>kyPanelOpen(kyPanel.hidden);$('ky-close').onclick=()=>kyPanelOpen(false);
  kyGuideMount($);
  $('nav-queue').onclick=()=>kyShowView('queue');$('nav-help').onclick=()=>kyShowView('help');
  for(const [id,lang] of [['lang-zh','zh'],['lang-en','en'],['lang-ko','ko']])$(id).onclick=()=>updatePrefs({lang});
  const systemTheme=globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const applyTheme=value=>{
    $('ky-theme').value=kyThemeChoice(value);
    host.dataset.theme=kyResolvedTheme(value,systemTheme?.matches);
  };
  systemTheme?.addEventListener('change',()=>applyTheme(kyPrefs().theme));
  $('ky-theme').onchange=e=>updatePrefs({theme:kyThemeChoice(e.target.value)});
  $('ky-wake').onchange=e=>{updatePrefs({wakeLock:e.target.checked});kySyncWake();};
  for(const [id,key] of [['ky-resume','autoResume'],['ky-delay','resumeDelay'],['ky-tries','resumeAttempts']]){
    $(id).onchange=e=>{
      if(!kyActive(kyLoad().run))updatePrefs({[key]:id==='ky-resume'?e.target.checked:Number(e.target.value)});
    };
  }
  $('ky-unattended').onchange=e=>{
    const live=kyLoad().run;
    if(kyActive(live)){e.target.checked=live.unattended===true;return;}
    updatePrefs({unattended:e.target.checked});
  };
  $('current').onclick=()=>updatePrefs({mode:'current'});$('global').onclick=()=>updatePrefs({mode:'global'});
  $('rate').oninput=e=>updatePrefs({rate:parseRate(e.target.value)});
  $('scan').onclick=safe(kyScan);$('start').onclick=safe(()=>kyStart('play'));$('stop').onclick=safe(kyStop);$('reset').onclick=safe(kyForceReset);
  let kyRenderSig='',outcomeSig='',outcomeRun,expandedOnce=false;
  let titlePrefix='',countdown;
  function indicatePrompt(label){
    // Remove only the prefix we added. The platform may update its own title.
    const current=document.title||'';
    const base=titlePrefix&&current.startsWith(titlePrefix)?current.slice(titlePrefix.length):current;
    titlePrefix=label?'['+kyT(label)+'] ':'';
    if(titlePrefix+base!==current)document.title=titlePrefix+base;
  }
  kyRender=()=>{
    const s=kyLoad(),r=s.run,p=kyPrefs(),running=['running','stopping'].includes(r?.status);
    kySetLang(p.lang);
    applyTheme(p.theme);
    // 播放期间 MEDIA_TICK 每 2 秒触发一次保存和渲染；状态没变时跳过整页重建，
    // 避免抢焦点、丢文本选择。
    const lastLog=r?.logs?.[r.logs.length-1];
    const catalogSig=Object.values(s.catalog||{}).map(c=>[c.key,c.title,c.section,(c.lessons||[]).map(l=>[l.id,l.title,l.position,l.week,l.duration,l.deadline,l.videoCompletion,l.available?1:0,l.expired?1:0].join('')).join(','),c.lessons?c.lessons.length:'-'].join(':')).join('|');
    const courses=p.mode==='global'&&r?.plan&&r.courseKeys.length?
      r.courseKeys.map(k=>s.catalog[k]).filter(Boolean):Object.values(s.catalog||{});
    if(!kyOwn(r))kyTranslate(courses);
    const consent=running&&r.task==='play'?kyEnabled(r):kyOptIn;
    const unattended=running?r.unattended===true:p.unattended!==false;
    const sig=[p.autoResume,p.resumeDelay,p.resumeAttempts,r?.recovery&&kyHeld(r),JSON.stringify(r?.recovery),r?.plan?.stage,r?.courseIndex,r?.lessonId,r?.waitingAt,unattended,r?.openPrompt?.kind,r?.openPrompt?.loadingUntil,r?.openPrompt?.retryAt,r?.openPrompt?.deferAt,!!kyOwn(r),p.wakeLock,kyWakeStatus,kyTabNotice,r?.paused,r?.mediaInfo?.mediaState,r?.interrupted,consent,kyTitleRev,p.translate,KY_VERSION,kyLang,p.mode,p.rate,kySelected,r?.status,r?.phase,r?.message,r?.actualRate,Math.floor((Number(r?.mediaTime)||0)/5),r?.mediaDuration,r?.lastMediaTick?1:0,r?.logs?.length,lastLog?.at,lastLog?.text,r?.courseKey,catalogSig].join('§');
    const nextOutcomes=JSON.stringify([r?.token,!!r?.openPrompt,r?.issues,r?.results]);
    if(sig===kyRenderSig&&nextOutcomes===outcomeSig)return;
    outcomeSig=nextOutcomes;
    kyRenderSig=sig;
    kyApplyLabels();
    if(kyView==='help')kyGuideRender();
    for(const [id,lang] of [['lang-zh','zh'],['lang-en','en'],['lang-ko','ko']]){const on=kyLang===lang;$(id).classList.toggle('selected',on);$(id).setAttribute('aria-pressed',String(on));}
    const notice=r?.interrupted?'checkWorker':(kyTabNotice||'notice');
    if(kyNoticeLang!==kyLang||$('message').textContent!==kyT(notice)){
      kyNoticeLang=kyLang;$('message').textContent=kyT(notice);$('ky-close').textContent=kyT('close');
    }
    $('source').textContent='Tampermonkey · v'+KY_VERSION;
    for(const n of ['current','global']){$(n).classList.toggle('selected',p.mode===n);$(n).setAttribute('aria-pressed',String(p.mode===n));}
    $('rate').value=p.rate;$('rate-label').textContent=p.rate+'×';
    $('scope-note').textContent=kyT(p.mode==='global'?'scope.note.global':'scope.note.current');
    const footer=kyShadow.getElementById('sidebar-footer-text');if(footer)footer.textContent=kyT('sidebar.normal');
    for(const n of ['current','global','rate','scan','start'])$(n).disabled=running;$('stop').disabled=!running;
    $('start').disabled=running||!!r?.interrupted;
    $('reset').disabled=!r||!['running','stopping','error'].includes(r.status);
    $('actual-rate').textContent=r?.actualRate?r.actualRate+'×':kyT('stats.unknown');
    const statusLabel=r?(kyT('status.'+r.status)==='status.'+r.status?r.status:kyT('status.'+r.status)):'';
    const mediaClock=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'--:--';
    let runMessage=r?.message;
    if(r?.status==='running'&&r.phase==='playing'&&r.lastMediaTick){
      const time=mediaClock(r.mediaTime),duration=mediaClock(r.mediaDuration);
      const label=kyPausedError(r)?'resume.source':r.recovery?kyResumeStatus(r):r.paused?'mediaPaused':r.mediaInfo?.mediaState==='buffering'?'mediaBuffering':null;
      runMessage=label?kyT(label)+' · '+time+' / '+duration:kyT('status.playing',{time,duration});
    }
    const pendingOpen=!!(r?.openPrompt&&r.status==='running'&&r.phase==='opening');
    const isWorker=!!kyOwn(r);
    const showPrompt=pendingOpen&&(isWorker||r.token===kyChildToken||r.token===kyTab.kyManagerToken);
    const retryAt=pendingOpen&&r.openPrompt.retryAt;
    const scheduledAt=retryAt||(pendingOpen&&r.openPrompt.deferAt);
    const loading=pendingOpen&&!!r.openPrompt.loadingUntil;
    const label=loading?'prompt.loading':scheduledAt?(retryAt?'waitingRetry':'waitingDefer'):'pendingLabel';
    indicatePrompt(isWorker&&(showPrompt?label:r?.recovery?.stage==='manual'&&kyResumeStatus(r)!=='resume.held'?'float.pending':''));
    $('ky-retry-open').hidden=!showPrompt||!isWorker||loading;
    if(loading){
      runMessage=kyT('openingLoading');
      $('ky-prompt-heading').textContent=[kyT(label),r.before?.title].filter(Boolean).join(' · ');
      $('ky-prompt-note').textContent=runMessage;
    }else if(pendingOpen){
      const category=kyT('prompt.'+r.openPrompt.kind);
      const time=scheduledAt&&new Date(scheduledAt).toLocaleTimeString(kyLangTag(),{
        hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
      });
      const schedule=time?kyT(retryAt?'promptRetryAt':'promptDeferAt',{time}):'';
      runMessage=category+' · '+(schedule||kyT('promptPending'));
      $('ky-prompt-heading').textContent=[category,r.before?.title].filter(Boolean).join(' · ');
      const action=scheduledAt?(isWorker?'promptEarlyWorker':'promptEarlyManager'):(isWorker?'promptWorker':'promptManager');
      $('ky-prompt-note').textContent=[schedule,kyT(action),r.openPrompt.kind==='device'&&kyT('promptDeviceNote')].filter(Boolean).join(' ');
    }
    const counting=r?.phase==='playing'&&r.status==='running'&&r.recovery&&kyResumeStatus(r)==='resume.wait';
    const canHold=counting&&kyCanHold(r)&&!pendingOpen;
    $('ky-open-prompt').hidden=!(showPrompt||canHold);
    $('ky-hold').hidden=!canHold;
    $('ky-hold').onclick=canHold?()=>kyHoldPause(r.recovery.id):null;
    if(canHold)$('ky-prompt-note').textContent=r.before?.title||'';
    const updateClock=()=>{
      const view=kyFloatStatus(r,showPrompt&&label);
      $('ky-launch').textContent=!r||showPrompt||counting?view.text:kyT('launch')+' · '+view.text;
      $('ky-launch').dataset.state=view.tone;
      if(canHold)$('ky-prompt-heading').textContent=view.text;
      const detail=counting?view.text:kyLoc(runMessage||'');
      $('run-status').textContent=r?(pendingOpen?kyT(label):statusLabel)+' · '+detail:kyT('run.idle.detail');
    };
    clearInterval(countdown);
    updateClock();
    // Countdown ticks only touch labels. No GM writes or list reconstruction.
    if(counting)countdown=setInterval(updateClock,1000);
    const policy=running&&r.task==='play'?(r.resumePolicy||{...kyResumePolicy(p),enabled:false}):kyResumePolicy(p);
    $('ky-resume').checked=policy.enabled;$('ky-resume').disabled=running;
    $('ky-delay').value=String(policy.delay);$('ky-tries').value=String(policy.max);
    for(const option of $('ky-delay').options)option.textContent=kyT('resume.seconds',{n:option.value});
    for(const id of ['ky-delay','ky-tries'])$(id).disabled=running||!policy.enabled;
    $('run-log').replaceChildren(...(r?.logs||[]).slice(-8).reverse().map(l=>{const li=document.createElement('li');li.textContent=new Date(l.at).toLocaleTimeString(kyLangTag(),{timeZone:'Asia/Shanghai'})+' '+kyLoc(l.text);return li;}));
    $('round-confirm').checked=consent;$('round-confirm').disabled=r?.status==='stopping'||(running&&r.task==='scan');
    $('ky-unattended').checked=unattended;$('ky-unattended').disabled=running;
    $('ky-wake').checked=p.wakeLock!==false;
    $('ky-wake-status').dataset.state=kyWakeStatus;
    $('ky-wake-status').textContent=kyT('wake.'+kyWakeStatus);
    $('translate').disabled=kyLang==='ko'||!!kyOwn(r);
    $('translate').textContent=kyT(p.translate&&kyLang!=='ko'&&!kyTitleRetry()?'original':'translate');
    kyGuideUpdate();
    $('translation-status').textContent=kyTitleStatus?kyT(kyTitleStatus):'';
    $('translation-info').hidden=!kyTitleDetail;
    $('translation-info').querySelector('code').textContent=kyTitleDetail;
    const results=Object.values(r?.results||{}).map(x=>x.status==='retrying'?{...x,status:'pending'}:x).concat((r?.issues||[]).map(x=>({...x,status:'skipped'})));
    const report=$('outcomes');report.hidden=!results.length;
    if(outcomeRun!==r?.token){
      outcomeRun=r?.token;expandedOnce=false;report.open=false;
    }
    // Surface skipped items once per run, then respect a manual collapse.
    if(!expandedOnce&&results.length&&(r.openPrompt||r.status==='error'||r.status==='partial')){
      report.open=true;expandedOnce=true;
    }
    const outcomeTypes=['done','incomplete','unknown','skipped','pending'];
    if(results.some(x=>x.status==='deferred'))outcomeTypes.push('deferred');
    report.querySelector('summary').textContent=outcomeTypes.map(k=>kyT(k)+' '+results.filter(x=>x.status===k).length).join(' · ');
    report.querySelector('ul').replaceChildren(...results.map(x=>{
      const li=document.createElement('li');
      const course=s.catalog[x.courseKey];
      const lesson=x.lessonId&&course?.lessons?.find(l=>String(l.id)===String(x.lessonId));
      const unit=x.title&&x.title!==lesson?.title?kyDisplayTitle(x):'';
      const reason=x.message?kyLoc(x.message):x.expired?kyT('badge.expired'):'';
      li.textContent=[kyT(x.status),course?.title?kyDisplayTitle(course):x.courseKey,
        lesson?.title?kyDisplayTitle(lesson):x.lessonId,unit,x.unitId,reason].filter(Boolean).join(' · ');
      return li;
    }));
    $('catalog').replaceChildren(...courses.map(c=>{const b=document.createElement('button');b.className='catalog-item';b.disabled=!c.lessons;const name=document.createElement('span'),status=document.createElement('small');name.textContent=kyDisplayTitle(c);status.textContent=c.lessons?kyT('catalog.unfinished',{n:c.lessons.filter(l=>l.videoCompletion!=='complete').length}):kyT('catalog.unscanned');b.append(name,status);b.onclick=()=>{kySelected=c.key;kyRender();};return b;}));
    const first=kyShowOrder($,s,p);
    const visible=courses.filter(x=>x.lessons);
    const c=visible.find(x=>x.key===kySelected)||visible.find(x=>x.key===first)||visible.find(x=>x.key===r?.courseKey)||visible[0];
    if(!c){$('lessons').replaceChildren();for(const n of ['total','completed','pending'])$(n).textContent='—';$('course-title').textContent=kyT('course.waiting');$('course-badge').textContent='';$('queue-count').textContent='';return;}
    const {queue,expired,unavailable,displayed}=kyLessonGroups(c.lessons);
    $('course-title').textContent=kyDisplayTitle(c);$('course-badge').textContent=c.section||c.key;
    $('total').textContent=c.total??c.lessons.length;$('completed').textContent=c.completed??c.lessons.filter(l=>l.videoCompletion==='complete').length;$('pending').textContent=displayed.length;
    $('queue-count').textContent=kyT('queue.count',{n:queue.length})+(expired.length?kyT('queue.expired',{n:expired.length}):'')+(unavailable.length?kyT('queue.unavailable',{n:unavailable.length}):'');$('empty').hidden=displayed.length!==0;
    $('lessons').replaceChildren(...displayed.map((l,i)=>{const row=document.createElement('div');row.className='lesson';const n=document.createElement('span'),wrap=document.createElement('div'),name=document.createElement('h3'),meta=document.createElement('small'),duration=document.createElement('span'),deadline=document.createElement('span');n.className='ordinal';n.textContent=i>=queue.length?'—':String(i+1).padStart(2,'0');const labels=kyLessonMeta(l);name.textContent=kyDisplayTitle(l)||l.title||'';meta.textContent=labels.position;if(l.videoCompletion==='unknown'||l.expired||!l.available||l.attendance==='attended'){const b=document.createElement('span');b.className='badge';b.textContent=l.videoCompletion==='unknown'?kyT('unknown'):l.expired?kyT('badge.expired'):!l.available?kyT('badge.unavailable'):kyT('badge.attended');meta.append(b);}wrap.append(name,meta);duration.className='duration';duration.textContent=l.duration||'—';deadline.className=l.expired?'deadline expired':'deadline';deadline.textContent=labels.deadline;row.append(n,wrap,duration,deadline);return row;}));
  };
  kyRender();kyShowView(kyView);
}
