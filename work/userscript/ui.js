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
function kyPanelOpen(open){kyPanel.hidden=!open;if(open)kyRender();}
function kyShowView(next){
  kyView=next;if(!kyShadow)return;
  const q=kyShadow.getElementById('view-queue'),h=kyShadow.getElementById('view-help');
  if(!q||!h)return;
  q.hidden=next!=='queue';h.hidden=next!=='help';
  for(const [id,v] of [['nav-queue','queue'],['nav-help','help']]){const b=kyShadow.getElementById(id);if(!b)continue;b.classList.toggle('nav-active',v===next);b.setAttribute('aria-pressed',String(v===next));}
  if(kyPanel)kyPanel.scrollTop=0;
}
function kyApplyLabels(){for(const el of kyShadow.querySelectorAll('[data-ky]'))el.textContent=kyT(el.getAttribute('data-ky'));}
function kyMountPanel(){
  if(document.getElementById('kyungnam-queue-root'))return;
  const host=document.createElement('div');host.id='kyungnam-queue-root';document.documentElement.append(host);kyShadow=host.attachShadow({mode:'open'});
  kyShadow.innerHTML=`<style>${KY_CSS}</style><button class="ky-float" id="ky-launch">学习队列</button><div class="ky-panel" hidden><button class="ky-close" id="ky-close" aria-label="关闭队列页面">关闭 ×</button><div class="ky-layout">${KY_HTML}</div></div>`;
  kyPanel=kyShadow.querySelector('.ky-panel');const $=id=>kyShadow.getElementById(id);
  $('catalog').insertAdjacentHTML('beforebegin','<section class="connection" style="flex-wrap:wrap;gap:12px"><label><input type="checkbox" id="round-confirm"> <span data-ky="consent"></span></label><button class="secondary" id="translate"></button><small role="status" id="translation-status"></small><details id="translation-info"><summary data-ky="diagnostic"></summary><code></code></details></section>');
  $('run-log').insertAdjacentHTML('afterend','<details id="outcomes"><summary></summary><ul></ul></details>');
  $('round-confirm').onchange=e=>{
    const r=kyLoad().run;
    const yes=e.target.checked&&window.confirm(kyT('warning'));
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
  $('help-back').onclick=()=>kyShowView('queue');
  $('nav-queue').onclick=()=>kyShowView('queue');$('nav-help').onclick=()=>kyShowView('help');
  for(const [id,lang] of [['lang-zh','zh'],['lang-en','en'],['lang-ko','ko']])$(id).onclick=()=>updatePrefs({lang});
  const systemTheme=globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const applyTheme=value=>{
    $('ky-theme').value=kyThemeChoice(value);
    host.dataset.theme=kyResolvedTheme(value,systemTheme?.matches);
  };
  systemTheme?.addEventListener('change',()=>applyTheme(kyPrefs().theme));
  $('ky-theme').onchange=e=>updatePrefs({theme:kyThemeChoice(e.target.value)});
  $('current').onclick=()=>updatePrefs({mode:'current'});$('global').onclick=()=>updatePrefs({mode:'global'});
  $('rate').oninput=e=>updatePrefs({rate:parseRate(e.target.value)});
  $('scan').onclick=safe(kyScan);$('start').onclick=safe(()=>kyStart('play'));$('stop').onclick=safe(kyStop);$('reset').onclick=safe(kyForceReset);
  let kyRenderSig='';
  kyRender=()=>{
    const s=kyLoad(),r=s.run,p=kyPrefs(),running=['running','stopping'].includes(r?.status);
    kySetLang(p.lang);
    applyTheme(p.theme);
    // 播放期间 MEDIA_TICK 每 2 秒触发一次保存和渲染；状态没变时跳过整页重建，
    // 避免抢焦点、丢文本选择。
    const lastLog=r?.logs?.[r.logs.length-1];
    const catalogSig=Object.values(s.catalog||{}).map(c=>[c.key,c.title,c.section,(c.lessons||[]).map(l=>[l.id,l.title,l.position,l.week,l.duration,l.deadline,l.videoCompletion,l.available?1:0,l.expired?1:0].join('')).join(','),c.lessons?c.lessons.length:'-'].join(':')).join('|');
    const courses=Object.values(s.catalog||{});
    if(!kyOwn(r))kyTranslate(courses);
    const consent=running&&r.task==='play'?kyEnabled(r):kyOptIn;
    const sig=[consent,kyTitleRev,p.translate,KY_VERSION,kyLang,p.mode,p.rate,kySelected,r?.status,r?.phase,r?.message,r?.actualRate,Math.floor((Number(r?.mediaTime)||0)/5),r?.mediaDuration,r?.lastMediaTick?1:0,r?.logs?.length,lastLog?.at,lastLog?.text,r?.courseKey,catalogSig].join('§');
    if(sig===kyRenderSig)return;
    kyRenderSig=sig;
    kyApplyLabels();
    for(const [id,lang] of [['lang-zh','zh'],['lang-en','en'],['lang-ko','ko']]){const on=kyLang===lang;$(id).classList.toggle('selected',on);$(id).setAttribute('aria-pressed',String(on));}
    if(kyNoticeLang!==kyLang){kyNoticeLang=kyLang;$('message').textContent=kyT('notice');$('ky-close').textContent=kyT('close');}
    $('source').textContent='Tampermonkey · v'+KY_VERSION;
    for(const n of ['current','global']){$(n).classList.toggle('selected',p.mode===n);$(n).setAttribute('aria-pressed',String(p.mode===n));}
    $('rate').value=p.rate;$('rate-label').textContent=p.rate+'×';
    $('scope-note').textContent=kyT(p.mode==='global'?'scope.note.global':'scope.note.current');
    const footer=kyShadow.getElementById('sidebar-footer-text');if(footer)footer.textContent=kyT('sidebar.normal');
    for(const n of ['current','global','rate','scan','start'])$(n).disabled=running;$('stop').disabled=!running;
    $('reset').disabled=!r||!['running','stopping','error'].includes(r.status);
    $('actual-rate').textContent=r?.actualRate?r.actualRate+'×':kyT('stats.unknown');
    const statusLabel=r?(kyT('status.'+r.status)==='status.'+r.status?r.status:kyT('status.'+r.status)):'';
    const mediaClock=n=>Number.isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'--:--';
    const runMessage=r?.status==='running'&&r.phase==='playing'&&r.lastMediaTick?kyT('status.playing',{time:mediaClock(r.mediaTime),duration:mediaClock(r.mediaDuration)}):r?.message;
    $('run-status').textContent=r?statusLabel+' · '+kyLoc(runMessage||''):kyT('run.idle.detail');
    $('ky-launch').textContent=kyT(running?'launch.running':'launch');
    $('run-log').replaceChildren(...(r?.logs||[]).slice(-8).reverse().map(l=>{const li=document.createElement('li');li.textContent=new Date(l.at).toLocaleTimeString(kyLangTag(),{timeZone:'Asia/Shanghai'})+' '+kyLoc(l.text);return li;}));
    $('round-confirm').checked=consent;$('round-confirm').disabled=r?.status==='stopping'||(running&&r.task==='scan');
    $('translate').disabled=kyLang==='ko'||!!kyOwn(r);
    $('translate').textContent=kyT(p.translate&&kyLang!=='ko'&&!kyTitleRetry()?'original':'translate');
    $('translation-status').textContent=kyTitleStatus?kyT(kyTitleStatus):'';
    $('translation-info').hidden=!kyTitleDetail;
    $('translation-info').querySelector('code').textContent=kyTitleDetail;
    const results=Object.values(r?.results||{}).map(x=>x.status==='retrying'?{...x,status:'pending'}:x).concat((r?.issues||[]).map(x=>({...x,status:'skipped'})));
    const report=$('outcomes');report.hidden=!results.length;
    report.querySelector('summary').textContent=['done','incomplete','unknown','skipped','pending'].map(k=>kyT(k)+' '+results.filter(x=>x.status===k).length).join(' · ');
    report.querySelector('ul').replaceChildren(...results.map(x=>{
      const li=document.createElement('li');
      li.textContent=[kyT(x.status),kyDisplayTitle(s.catalog[x.courseKey]||{key:x.courseKey}),x.lessonId,x.title?kyDisplayTitle(x):kyLoc(x.message||''),x.unitId].filter(Boolean).join(' · ');
      return li;
    }));
    $('catalog').replaceChildren(...courses.map(c=>{const b=document.createElement('button');b.className='catalog-item';b.disabled=!c.lessons;const name=document.createElement('span'),status=document.createElement('small');name.textContent=kyDisplayTitle(c);status.textContent=c.lessons?kyT('catalog.unfinished',{n:c.lessons.filter(l=>l.videoCompletion!=='complete').length}):kyT('catalog.unscanned');b.append(name,status);b.onclick=()=>{kySelected=c.key;kyRender();};return b;}));
    const visible=courses.filter(x=>x.lessons);
    const c=visible.find(x=>x.key===kySelected)||visible.find(x=>x.key===r?.courseKey)||visible[0];
    if(!c){$('lessons').replaceChildren();for(const n of ['total','completed','pending'])$(n).textContent='—';$('course-title').textContent=kyT('course.waiting');$('course-badge').textContent='';$('queue-count').textContent='';return;}
    const {queue,expired,unavailable,displayed}=kyLessonGroups(c.lessons);
    $('course-title').textContent=kyDisplayTitle(c);$('course-badge').textContent=c.section||c.key;
    $('total').textContent=c.total??c.lessons.length;$('completed').textContent=c.completed??c.lessons.filter(l=>l.videoCompletion==='complete').length;$('pending').textContent=displayed.length;
    $('queue-count').textContent=kyT('queue.count',{n:queue.length})+(expired.length?kyT('queue.expired',{n:expired.length}):'')+(unavailable.length?kyT('queue.unavailable',{n:unavailable.length}):'');$('empty').hidden=displayed.length!==0;
    $('lessons').replaceChildren(...displayed.map((l,i)=>{const row=document.createElement('div');row.className='lesson';const n=document.createElement('span'),wrap=document.createElement('div'),name=document.createElement('h3'),meta=document.createElement('small'),duration=document.createElement('span'),deadline=document.createElement('span');n.className='ordinal';n.textContent=i>=queue.length?'—':String(i+1).padStart(2,'0');const labels=kyLessonMeta(l);name.textContent=kyDisplayTitle(l)||l.title||'';meta.textContent=labels.position;if(l.videoCompletion==='unknown'||l.expired||!l.available||l.attendance==='attended'){const b=document.createElement('span');b.className='badge';b.textContent=l.videoCompletion==='unknown'?kyT('unknown'):l.expired?kyT('badge.expired'):!l.available?kyT('badge.unavailable'):kyT('badge.attended');meta.append(b);}wrap.append(name,meta);duration.className='duration';duration.textContent=l.duration||'—';deadline.className=l.expired?'deadline expired':'deadline';deadline.textContent=labels.deadline;row.append(n,wrap,duration,deadline);return row;}));
  };
  kyRender();kyShowView(kyView);
}
