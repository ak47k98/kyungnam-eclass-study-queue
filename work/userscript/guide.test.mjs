import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const bundle=readFileSync(new URL('../../outputs/kyungnam-study-queue.user.js',import.meta.url),'utf8');
const program=bundle.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/, `
  globalThis.api={html:KY_HTML,langs:KY_LANGS,tables:KY_UI,lines:KY_GUIDE_TEXT,targets:KY_GUIDE_TARGETS,
    boot(shadow,panel){kyShadow=shadow;kyPanel=panel;kyGuideMount(id=>shadow.getElementById(id));},
    view:()=>kyView,show:kyShowView,render:kyGuideRender,set:kySetLang,update:kyGuideUpdate};
})();`);
assert.notEqual(program,bundle);
const refs=/\[\[([\w.]+)\]\]/g;
function harness(){
  const trap=()=>assert.fail('A help link must not operate the queue or change preferences');
  const sandbox={GM_setValue:trap,GM_openInTab:trap,GM_saveTab:trap};
  vm.runInNewContext(program,sandbox);
  return sandbox.api;
}
const api=harness();
const markup=api.html.slice(api.html.indexOf('<div id="view-help"'));
const mixed=[...markup.matchAll(/data-guide="([^"]+)"/g)].map(m=>m[1]);
const labels=[...markup.matchAll(/data-ky="([^"]+)"/g)].map(m=>m[1]);

test('the built dashboard contains one guide and both return paths',()=>{
  assert.equal((api.html.match(/id="view-help"/g)||[]).length,1);
  for(const id of ['help-back','help-back-bottom','ky-guide-marker','ky-guide-return']){
    assert.equal(markup.split('id="'+id+'"').length,2,id);
  }
  assert.equal(new Set(mixed).size,mixed.length);
  assert.ok(mixed.length>=18);
  for(const key of mixed)assert.ok(api.lines[key],key);
  assert.ok(mixed.indexOf('whereOne')<mixed.indexOf('choose'));
  assert.ok(mixed.indexOf('start')<mixed.indexOf('scan'));
  assert.ok(mixed.indexOf('stopBody')<mixed.indexOf('resetBody'));
});

for(const [i,lang] of api.langs.entries()){
  test('guide references live labels and shows both routes before optional scanning / '+lang,()=>{
    const table=api.tables[lang];
    for(const key of labels)assert.ok(table[key],key);
    for(const [key,values] of Object.entries(api.lines)){
      const line=values[i];
      assert.ok(line,key);
      for(const [,ref] of line.matchAll(refs))assert.ok(table[ref],key+' / '+ref);
      assert.equal(table['help.'+key],line.replace(refs,(_,ref)=>table[ref]));
      assert.doesNotMatch(table['help.'+key],/undefined|\[\[|Tampermonkey|安装油猴|install the script|설치/i);
    }
    for(const [name,keys] of Object.entries({
      choose:['scope.current'],start:['action.start'],portal:['scope.global','action.start'],
      scan:['action.scan','action.start'],resumeBody:['resume.hold'],stopBody:['action.stop','run.title'],
      resetBody:['action.stop','action.reset'],stuckBody:['traceTitle']
    })){
      const line=table['help.'+name];
      let at=-1;
      for(const key of keys){
        const next=line.indexOf(table[key],at+1);
        assert.ok(next>at,name+' / '+key);at=next;
      }
    }
    for(const key of ['action.scan','action.start'])assert.ok(table.notice.includes(table[key]),key);
    for(const key of ['start','portal'])assert.ok(!table['help.'+key].includes(table['action.scan']));
  });
}

// Exercise actual event handlers. In particular, highlighting a disabled
// stop/reset, a setting or an active start button is never an implicit click.
function panelHarness(){
  const trap=()=>assert.fail('Target was clicked');
  const ids=new Map();
  let focus;
  function element(tagName='div'){
    const classes=new Set();
    return {tagName,hidden:false,isConnected:true,dataset:{},attrs:{},children:[],click:trap,
      classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(){}},
      setAttribute(k,v){this.attrs[k]=v;},focus(){focus=this;},replaceChildren(...nodes){this.children=nodes;},
      addEventListener(event,fn){this['on'+event]=fn;},
      getBoundingClientRect(){return this.rect||{top:250,bottom:290};},closest(){},querySelector(){}};
  }
  const document={createElement:element};
  const sandbox={document,GM_setValue:trap,GM_openInTab:trap,GM_saveTab:trap};
  vm.runInNewContext(program,sandbox);
  const a=sandbox.api;
  const available=api.html+bundle.slice(bundle.indexOf('function kyMountPanel()'));
  for(const [,id] of available.matchAll(/\bid="([\w-]+)"/g))ids.set(id,element());
  const $=id=>ids.get(id);
  const items=mixed.map(k=>Object.assign(element(),{dataset:{guide:k}}));
  $('view-help').querySelectorAll=()=>items;
  $('ky-close').rect={top:8,bottom:41};
  $('ky-guide-marker').rect={top:615,bottom:704};
  $('stop').disabled=$('reset').disabled=true;
  const panel={scrollTop:0};
  a.boot({getElementById:$},panel);
  return {a,$,items,panel,focus:()=>focus};
}
test('locators highlight only, track disabled states and return to the same step',()=>{
  const {a,$,items,panel,focus}=panelHarness();
  const visited=new Set();
  for(const lang of a.langs){
    a.set(lang);a.show('help');
    for(const row of items){
      const line=row.children.map(x=>typeof x==='string'?x:x.textContent).join('');
      assert.equal(line,a.tables[lang]['help.'+row.dataset.guide]);
      for(const button of row.children.filter(x=>x.tagName==='button')){
        const key=button.dataset.guideTarget,id=a.targets[key],target=$(id);
        visited.add(key);assert.ok(target,id);assert.ok(button.attrs['aria-label'].includes(button.textContent));
        panel.scrollTop=840;
        button.onclick();
        assert.equal(a.view(),'queue');assert.equal(focus(),$('ky-guide-return'));
        assert.equal($('ky-guide-marker').hidden,false);
        assert.ok(target.classList.contains('ky-guide-found'),id);
        assert.equal(panel.scrollTop,0,'a visible control should not cause a jump');
        if(id==='stop'||id==='reset'){
          assert.equal($('ky-guide-status').textContent,a.tables[lang]['help.disabled'].replace('{name}',button.textContent));
          target.disabled=false;a.update();
          assert.equal($('ky-guide-status').textContent,a.tables[lang]['help.found'].replace('{name}',button.textContent));
          target.disabled=true;
        }
        $('ky-guide-return').onclick();
        assert.equal(a.view(),'help');assert.equal(panel.scrollTop,840);assert.equal(focus(),button);
        assert.equal($('ky-guide-marker').hidden,true);assert.ok(!target.classList.contains('ky-guide-found'));
      }
    }
  }
  assert.deepEqual([...visited].sort(),Object.keys(a.targets).sort());
});
test('manual interaction clears the locator and both back buttons show the queue',()=>{
  const {a,$,items}=panelHarness();
  for(const event of ['click','input']){
    a.show('help');
    const button=items.flatMap(el=>el.children).find(n=>n.dataset?.guideTarget==='action.start');
    button.onclick();$('view-queue')['on'+event]();
    assert.equal($('ky-guide-marker').hidden,true);assert.equal(a.view(),'queue');
    assert.ok(!$('start').classList.contains('ky-guide-found'));
  }
  for(const id of ['help-back','help-back-bottom']){
    a.show('help');$(id).onclick();assert.equal(a.view(),'queue');
  }
});

test('a control beneath the return prompt scrolls into the unobstructed panel area',()=>{
  const {a,$,items,panel}=panelHarness();
  a.show('help');
  const button=items.flatMap(el=>el.children).find(n=>n.dataset?.guideTarget==='action.reset');
  $('reset').rect={top:625,bottom:675};
  button.onclick();
  assert.ok(625-panel.scrollTop>41&&675-panel.scrollTop<615);
});
