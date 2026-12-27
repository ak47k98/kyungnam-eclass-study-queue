import test from 'node:test';
import assert from 'node:assert/strict';
import {installPlaybackController,saveAndExit,clickVideoUnit} from '../src/actions.mjs';

test('playback controller reports observed rate and real ended event, without declaring platform completion',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  const calls=[];let tick;
  class Media extends EventTarget{constructor(){super();Object.assign(this,{isConnected:true,readyState:4,playbackRate:1,currentTime:0,duration:10,ended:false,paused:true});}async play(){this.paused=false;}pause(){this.paused=true;}}
  const v=new Media();
  globalThis.document={querySelectorAll:s=>s==='video'?[v]:[],querySelector:()=>null};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};
  globalThis.setInterval=f=>{tick=f;return 123;};globalThis.clearInterval=()=>{};
  try{
    installPlaybackController({token:'playback-test',unitId:'101',rate:1,startedAt:Date.now()});
    await new Promise(resolve=>setImmediate(resolve));assert.equal(v.paused,false);assert.equal(calls.at(-1).type,'MEDIA_TICK');assert.equal(calls.at(-1).actualRate,1);
    v.currentTime=3;await tick();assert.equal(calls.at(-1).mediaTime,3);
    v.ended=true;v.dispatchEvent(new Event('ended'));assert.equal(calls.at(-1).type,'MEDIA_ENDED');assert.equal(v.paused,true);
    const count=calls.length;await tick();assert.equal(calls.length,count);assert.equal(calls.some(x=>x.type.includes('COMPLETE')),false);
  }finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

test('missing media triggers an error instead of time-based completion',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  const calls=[];globalThis.document={querySelectorAll:()=>[],querySelector:()=>null};globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};
  globalThis.setInterval=()=>123;globalThis.clearInterval=()=>{};
  try{installPlaybackController({token:'missing-media',unitId:'101',rate:1,startedAt:Date.now()-46000});await new Promise(resolve=>setImmediate(resolve));assert.equal(calls.length,1);assert.equal(calls[0].type,'MEDIA_ERROR');}
  finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

for(const preload of ['none','auto']) test('preload='+preload+' receives the requested rate before play loads its metadata',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:0,preload,playbackRate:16,currentTime:0,duration:NaN,ended:false,paused:true,plays:0});}
    play(){this.plays++;assert.equal(this.playbackRate,1);assert.equal(this.muted,true);this.readyState=1;this.duration=10;this.paused=false;this.dispatchEvent(new Event('loadedmetadata'));return Promise.resolve();}
    pause(){this.paused=true;}
  }
  const v=new Media();globalThis.document={querySelectorAll:s=>s==='video'?[v]:[],querySelector:()=>null};globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};
  globalThis.setInterval=()=>123;globalThis.clearInterval=()=>{};
  try{installPlaybackController({token:'preload-'+preload,unitId:'101',rate:1,startedAt:Date.now()});await new Promise(resolve=>setImmediate(resolve));assert.equal(v.plays,1);assert.equal(v.paused,false);assert.equal(calls.at(-1).actualRate,1);}
  finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

test('Video.js placeholder is ignored until initialized and a replaced media element is rebound',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  let tick,initialized=false;const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:4,preload:'auto',playbackRate:16,currentTime:0,duration:10,ended:false,paused:true,plays:0});}
    play(){this.plays++;this.paused=false;return Promise.resolve();}pause(){this.paused=true;}
  }
  const placeholder=new Media(),first=new Media(),replacement=new Media();let current=first;
  const player={classList:{contains:name=>name==='vjs-controls-enabled'&&initialized},querySelector:()=>initialized?current:null};
  globalThis.document={querySelectorAll:()=>initialized?[current]:[placeholder],querySelector:s=>s==='#test_player'?player:null};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};globalThis.setInterval=f=>{tick=f;return 123;};globalThis.clearInterval=()=>{};
  try{
    installPlaybackController({token:'videojs-init',unitId:'101',rate:1,startedAt:Date.now()});
    assert.equal(placeholder.plays,0);assert.equal(calls.length,0);
    initialized=true;await tick();assert.equal(first.plays,1);assert.equal(first.playbackRate,1);
    first.isConnected=false;current=replacement;await tick();assert.equal(replacement.plays,1);assert.equal(first.paused,true);
    const count=calls.length;first.dispatchEvent(new Event('ended'));assert.equal(calls.length,count);
    replacement.currentTime=2;await tick();assert.equal(calls.at(-1).mediaTime,2);
  }finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

test('dialog automation accepts only the exact save and authorized expired-lesson messages',()=>{
  const original={document:globalThis.document,window:globalThis.window};let otherCalls=0;
  const savePrompt='학습시간이 출석인정시간보다 적습니다.\n나가시겠습니까? (현재까지 학습한 시간은 저장됩니다.)';
  const expirePrompt='출석인정기간이 지나 출석시간으로 인정되지 않습니다.\n그래도 학습 하겠습니까?';
  const originalConfirm=()=>{otherCalls++;return false;};globalThis.window={confirm:originalConfirm};
  try{
    globalThis.document={querySelectorAll:()=>[{getAttribute:()=> 'exitLearning();',click(){assert.equal(window.confirm(savePrompt),true);assert.equal(window.confirm('other device / authentication'),false);}}]};
    saveAndExit();
    // 确认框可能异步弹出：包装保留在页面里（策略 30 秒后过期），未知提示仍交还原 confirm。
    assert.notEqual(window.confirm,originalConfirm);
    globalThis.document={querySelectorAll:()=>[{getAttribute:()=>"learningGo('101');",click(){assert.equal(window.confirm(expirePrompt),true);assert.equal(window.confirm('different warning'),false);}}]};
    clickVideoUnit('101',true);
    assert.notEqual(window.confirm,originalConfirm);assert.equal(otherCalls,2);
  }finally{Object.assign(globalThis,original);}
});


test('Video.js load errors reload the media frame twice, then stop on persistent failure',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval};
  let tick,reloads=0,broken=true;const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:4,preload:'auto',playbackRate:16,currentTime:0,duration:10,ended:false,paused:true});}
    play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}
  }
  const media=new Media();const player={classList:{contains:name=>name==='vjs-error'?broken:name==='vjs-controls-enabled'},querySelector:()=>media};
  const inner={querySelector:s=>s==='#test_player'?player:null};
  const frame={contentDocument:inner,contentWindow:{location:{reload(){reloads++;}}}};
  globalThis.document={querySelector:s=>s==='#contentViewer'?frame:null,querySelectorAll:()=>[]};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};globalThis.setInterval=f=>{tick=f;return 123;};globalThis.clearInterval=()=>{};
  try{
    installPlaybackController({token:'media-retry',unitId:'101',rate:1,startedAt:Date.now()});
    assert.equal(reloads,1);assert.equal(calls.at(-1).type,'MEDIA_RETRY');assert.equal(media.paused,true);
    await tick();assert.equal(calls.at(-1).type,'MEDIA_RETRY');assert.equal(reloads,1);
    broken=false;frame.contentDocument={querySelector:inner.querySelector};
    await tick();assert.equal(media.paused,false);assert.equal(media.playbackRate,1);assert.equal(calls.at(-1).type,'MEDIA_TICK');
    media.dispatchEvent(new Event('error'));assert.equal(reloads,2);assert.equal(calls.at(-1).type,'MEDIA_RETRY');assert.equal(media.paused,true);
    frame.contentDocument={querySelector:inner.querySelector};await tick();
    media.dispatchEvent(new Event('error'));assert.equal(reloads,2);assert.equal(calls.at(-1).type,'MEDIA_ERROR');assert.equal(media.paused,true);
    assert.equal(calls.some(x=>x.type==='MEDIA_ENDED'),false);
  }finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});


test('metadata timeout retries the same media frame twice before stopping',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,Date:globalThis.Date};
  let tick,reloads=0,now=original.Date.now();const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:0,preload:'auto',playbackRate:1,currentTime:0,duration:10,ended:false,paused:true});}
    play(){this.paused=false;return Promise.resolve();}pause(){this.paused=true;}
  }
  const media=new Media(),makeDoc=()=>({querySelector:()=>null,querySelectorAll:s=>s==='video'?[media]:[]});
  const frame={contentDocument:makeDoc(),contentWindow:{location:{reload(){reloads++;}}}};
  globalThis.document={querySelector:s=>s==='#contentViewer'?frame:null,querySelectorAll:()=>[]};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};globalThis.Date=class extends original.Date{static now(){return now;}};
  globalThis.setInterval=f=>{tick=f;return 123;};globalThis.clearInterval=()=>{};
  try{
    installPlaybackController({token:'timeout-metadata',unitId:'101',rate:1,startedAt:now});
    now+=46000;await tick();assert.equal(reloads,1);assert.equal(calls.at(-1).type,'MEDIA_RETRY');
    await tick();assert.equal(calls.at(-1).type,'MEDIA_RETRY');
    frame.contentDocument=makeDoc();await tick();now+=46000;await tick();
    assert.equal(reloads,2);assert.equal(calls.at(-1).type,'MEDIA_RETRY');
    frame.contentDocument=makeDoc();await tick();now+=46000;await tick();
    assert.equal(reloads,2);assert.equal(calls.at(-1).type,'MEDIA_ERROR');
    assert.equal(calls.some(x=>x.type==='MEDIA_ENDED'),false);
  }finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

test('media stall retries play once, reloads once, then stops',async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,Date:globalThis.Date};
  let tick,reloads=0,now=original.Date.now();const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:4,preload:'auto',playbackRate:1,currentTime:0,duration:10,ended:false,paused:true,plays:0});}
    play(){this.plays++;this.paused=false;return Promise.resolve();}pause(){this.paused=true;}
  }
  const media=new Media(),makeDoc=()=>({querySelector:()=>null,querySelectorAll:s=>s==='video'?[media]:[]});
  const frame={contentDocument:makeDoc(),contentWindow:{location:{reload(){reloads++;}}}};
  globalThis.document={querySelector:s=>s==='#contentViewer'?frame:null,querySelectorAll:()=>[]};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};globalThis.Date=class extends original.Date{static now(){return now;}};
  globalThis.setInterval=f=>{tick=f;return 123;};globalThis.clearInterval=()=>{};
  try{
    installPlaybackController({token:'timeout-stall',unitId:'101',rate:1,startedAt:now});
    now+=46000;await tick();assert.equal(reloads,0);assert.equal(calls.at(-1).type,'MEDIA_RETRY');
    now+=46000;await tick();assert.equal(reloads,1);assert.equal(calls.at(-1).type,'MEDIA_RETRY');
    await tick();assert.equal(calls.at(-1).type,'MEDIA_RETRY');
    frame.contentDocument=makeDoc();await tick();now+=46000;await tick();
    assert.equal(reloads,1);assert.equal(calls.at(-1).type,'MEDIA_ERROR');
    assert.equal(calls.some(x=>x.type==='MEDIA_ENDED'),false);
  }finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

for(const paused of [true,false])test('AbortError retries only when the media is not paused, paused='+paused,async()=>{
  const original={document:globalThis.document,chrome:globalThis.chrome};
  const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:4,currentTime:0,duration:10,ended:false,paused:true,plays:0});}
    async play(){this.paused=paused;if(++this.plays===1)throw Object.assign(Error('interrupted'),{name:'AbortError'});}
    pause(){this.paused=true;}
  }
  const v=new Media();
  globalThis.document={querySelectorAll:()=>[v],querySelector:()=>null};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};
  try{
    installPlaybackController({token:'background',unitId:'101',rate:1,startedAt:Date.now()});
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(v.plays,paused?1:2);assert.equal(v.paused,paused);
    assert.equal(calls.filter(x=>x.type==='MEDIA_RETRY').length,paused?0:1);
    if(paused)assert.equal(calls.at(-1).mediaState,'paused');
    assert.equal(calls.some(x=>x.type==='MEDIA_ERROR'),false);
  }finally{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);}
});

function simulatePlayer(t,visibility='visible'){
  const original={document:globalThis.document,chrome:globalThis.chrome,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,Date:globalThis.Date};
  let tick,now=original.Date.now(),reloads=0;
  const calls=[];
  class Media extends EventTarget{
    constructor(){super();Object.assign(this,{isConnected:true,readyState:4,playbackRate:1,currentTime:12,duration:150,ended:false,paused:true,plays:0});}
    play(){this.plays++;this.paused=false;return Promise.resolve();}
    pause(){this.paused=true;}
  }
  const makeDoc=()=>{
    const doc={media:new Media(),querySelector:()=>null,querySelectorAll:s=>s==='video'?[doc.media]:[]};
    doc.media.ownerDocument=doc;
    return doc;
  };
  const frame={contentDocument:makeDoc(),contentWindow:{location:{reload(){reloads++;}}}};
  globalThis.document={visibilityState:visibility,querySelector:s=>s==='#contentViewer'?frame:null,querySelectorAll:()=>[]};
  globalThis.chrome={runtime:{sendMessage:async m=>calls.push(m)}};
  globalThis.Date=class extends original.Date{static now(){return now;}};
  globalThis.setInterval=f=>{tick=f;return 123;};globalThis.clearInterval=()=>{};
  t.after(()=>{globalThis.__kyQueueController?.stop();delete globalThis.__kyQueueController;Object.assign(globalThis,original);});
  installPlaybackController({token:'simulation',unitId:'101',rate:1,startedAt:now});
  return {media:frame.contentDocument.media,calls,get reloads(){return reloads;},advance(seconds){now+=seconds*1000;return tick();},
    replace(){const doc=frame.contentDocument;doc.media.isConnected=false;doc.media=new Media();doc.media.ownerDocument=doc;return doc.media;},
    replaceDocument(){frame.contentDocument=makeDoc();return frame.contentDocument.media;}};
}

for(const [visibility,duration,threshold] of [['visible',60,45],['hidden',100,90]]){
  test(visibility+' pause for '+duration+'s holds position and resets the clock on playing',async t=>{
    const p=simulatePlayer(t,visibility),v=p.media;
    v.pause();v.dispatchEvent(new Event('pause'));
    assert.equal(p.calls.at(-1).mediaState,'paused');assert.equal(p.calls.at(-1).lastEvent,'pause');
    for(let sec=0;sec<duration;sec+=2)await p.advance(2);
    assert.equal(v.plays,1);assert.equal(p.reloads,0);assert.equal(v.currentTime,12);
    assert.ok(p.calls.every(m=>m.type==='MEDIA_TICK'));
    assert.ok(p.calls.slice(1).every(m=>m.paused&&m.mediaState==='paused'&&m.mediaTime===12&&m.stalledSeconds===0&&m.visibility===visibility&&m.thresholdSeconds===threshold));
    v.paused=false;v.dispatchEvent(new Event('playing'));
    assert.equal(p.calls.at(-1).mediaState,'playing');assert.equal(p.calls.at(-1).lastEvent,'playing');
    await p.advance(threshold-1);v.currentTime=14;await p.advance(2);
    assert.equal(p.calls.at(-1).mediaTime,14);assert.equal(p.calls.at(-1).stalledSeconds,0);
    assert.equal(v.plays,1);assert.equal(p.reloads,0);
    assert.ok(p.calls.every(m=>m.type==='MEDIA_TICK'));
  });
  test(visibility+' unpaused stall preserves actual time and threshold in diagnostics',async t=>{
    const p=simulatePlayer(t,visibility);
    await p.advance(threshold-1);assert.equal(p.media.plays,1);
    await p.advance(3);const retry=p.calls.at(-1);
    assert.equal(p.media.plays,2);assert.equal(retry.type,'MEDIA_RETRY');
    assert.equal(retry.paused,false);assert.equal(retry.ended,false);assert.equal(retry.errorCode,null);
    assert.equal(retry.visibility,visibility);assert.equal(retry.thresholdSeconds,threshold);assert.equal(retry.stalledSeconds,threshold+2);
    assert.ok(retry.message.includes(String(threshold+2)));
    await p.advance(threshold+3);assert.equal(p.reloads,1);
    assert.equal(p.calls.at(-1).stalledSeconds,threshold+3);
  });
}
test('missed pause event and a paused media replacement do not cause playback or reload',async t=>{
  const p=simulatePlayer(t);p.media.pause();await p.advance(61);
  assert.equal(p.calls.at(-1).mediaState,'paused');assert.equal(p.media.plays,1);
  const next=p.replace();await p.advance(61);assert.equal(next.plays,0);assert.equal(p.reloads,0);
  next.paused=false;await p.advance(61);assert.equal(p.calls.at(-1).mediaState,'playing');assert.equal(next.plays,0);
});
test('a replacement receives its own metadata timeout even after a long session',async t=>{
  const p=simulatePlayer(t);const next=p.replace();next.readyState=0;
  await p.advance(47);assert.equal(next.plays,1);assert.equal(p.reloads,0);
  next.readyState=4;next.currentTime=13;await p.advance(2);
  assert.equal(p.calls.at(-1).mediaTime,13);assert.equal(p.calls.at(-1).mediaState,'playing');
});
test('waiting, paused and playing are distinct and natural end is handled once',async t=>{
  const p=simulatePlayer(t),v=p.media;v.readyState=2;v.dispatchEvent(new Event('waiting'));
  assert.equal(p.calls.at(-1).mediaState,'buffering');assert.equal(p.calls.at(-1).readyState,2);
  v.pause();v.dispatchEvent(new Event('pause'));await p.advance(61);
  assert.equal(p.calls.at(-1).mediaState,'paused');
  v.readyState=4;v.paused=false;v.dispatchEvent(new Event('playing'));
  assert.equal(p.calls.at(-1).mediaState,'playing');
  v.currentTime=150;v.ended=true;v.paused=true;
  v.dispatchEvent(new Event('pause'));v.dispatchEvent(new Event('ended'));await p.advance(61);
  assert.equal(p.calls.at(-1).mediaState,'ended');assert.equal(p.calls.at(-1).ended,true);
  assert.equal(p.calls.filter(m=>m.type==='MEDIA_ENDED').length,1);assert.equal(p.reloads,0);
});
test('media error diagnostics keep the original code across a frame reload',t=>{
  const p=simulatePlayer(t);
  p.media.error={code:3};p.media.dispatchEvent(new Event('error'));
  const m=p.calls.at(-1);assert.equal(m.type,'MEDIA_RETRY');assert.equal(m.mediaState,'error');
  assert.equal(m.errorCode,3);assert.equal(m.ended,false);assert.equal(m.lastEvent,'error');assert.equal(m.mediaTime,12);
});

test('the queue can detect a missed pause before the first media timer on wake',t=>{
  const p=simulatePlayer(t),controller=globalThis.__kyQueueController;
  assert.equal(controller.syncPaused(),false);
  p.media.pause();
  assert.equal(controller.syncPaused(),true);
  assert.equal(p.calls.at(-1).mediaState,'paused');assert.equal(p.calls.at(-1).mediaTime,12);
  assert.equal(p.media.plays,1);assert.equal(p.reloads,0);
  p.media.ended=true;assert.equal(controller.syncPaused(),false);
});

test('frame navigation ignores old media callbacks before the next timer and plays its replacement once',async t=>{
  const p=simulatePlayer(t),controller=globalThis.__kyQueueController,old=p.media;
  const next=p.replaceDocument(),count=p.calls.length;
  assert.equal(old.isConnected,true);
  assert.notEqual(old.ownerDocument,next.ownerDocument);
  old.pause();old.dispatchEvent(new Event('pause'));old.dispatchEvent(new Event('timeupdate'));
  assert.equal(controller.syncPaused(),false);
  old.dispatchEvent(new Event('ended'));old.dispatchEvent(new Event('error'));
  assert.equal(p.calls.length,count);
  next.currentTime=42;
  controller.refreshMedia();
  assert.equal(next.plays,1);assert.equal(p.calls.at(-1).mediaTime,42);
  await p.advance(2);
  assert.equal(next.plays,1);assert.equal(p.reloads,0);
  assert.ok(p.calls.every(m=>m.type==='MEDIA_TICK'));
});

test('frame navigation preserves a pause already observed in the previous document',async t=>{
  const p=simulatePlayer(t);
  p.media.pause();p.media.dispatchEvent(new Event('pause'));
  const next=p.replaceDocument();
  next.paused=false; // The host player auto-started while loading.
  await p.advance(351);
  assert.equal(next.paused,true);assert.equal(next.plays,0);
  assert.equal(p.calls.at(-1).mediaState,'paused');
  await next.play();next.dispatchEvent(new Event('playing'));
  assert.equal(p.calls.at(-1).mediaState,'playing');
  await p.advance(2);assert.equal(next.plays,1);assert.equal(p.reloads,0);
});

test('an old frame play rejection cannot reload or stop the new player',async t=>{
  const p=simulatePlayer(t);
  let reject;
  p.media.play=()=>new Promise((_,fail)=>{reject=fail;});
  await p.advance(46); // The controller has an outstanding play retry.
  const next=p.replaceDocument(),count=p.calls.length;
  reject(Object.assign(new Error('old document'),{name:'NotSupportedError'}));
  await Promise.resolve();
  assert.equal(p.reloads,0);assert.equal(p.calls.length,count);
  await p.advance(2);assert.equal(next.plays,1);
});

test('an explicit media refresh and the next timer keep one play, pause and end sequence',async t=>{
  const p=simulatePlayer(t),controller=globalThis.__kyQueueController;
  p.media.currentTime=35;controller.refreshMedia();
  assert.equal(p.calls.at(-1).mediaTime,35);assert.equal(p.media.plays,1);
  p.media.pause();controller.refreshMedia();
  assert.equal(p.calls.at(-1).mediaState,'paused');
  await p.advance(351);assert.equal(p.media.plays,1);assert.equal(p.reloads,0);
  p.media.ended=true;controller.refreshMedia();await p.advance(2);
  assert.equal(p.calls.filter(m=>m.type==='MEDIA_ENDED').length,1);
});
