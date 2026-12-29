import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';

const root=new URL('../../',import.meta.url);
const readme=readFileSync(new URL('README.md',root),'utf8');
const parts=readme.split(/^## (?:中文|English|한국어|Development)$/m);
const script=readFileSync(new URL('outputs/kyungnam-study-queue.user.js',root),'utf8');
const build=script.replace(/kyBoot\(\);\s*\}\)\(\);\s*$/, 'globalThis.labels=KY_UI;})();');
assert.notEqual(build,script);
const ctx={};
vm.runInNewContext(build,ctx);
const source='https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js';
const controls=[
  'launch','nav.help','scope.current','scope.global','action.scan','action.start','action.stop','action.reset',
  'rate.label','stats.actual','run.title','resume.hold','resume.label','resume.delay','resume.max','wake.label',
  'wake.held','unattended.label','consent','theme.label','traceTitle','retryOpen','help.return','menu.open'
];

for(const [index,locale] of ['zh','en','ko'].entries()){
  test('README walks through installation, live control names and updating / '+locale,()=>{
    const section=parts[index+1],table=ctx.labels[locale];
    assert.ok(section);
    const grant=section.indexOf('Allow User Scripts');
    const install=section.indexOf(']('+source+')');
    const portal=section.indexOf('](https://cyber.kyungnam.ac.kr/ilos/main/main_form.acl)');
    assert.ok(grant>=0&&grant<install&&install<portal);
    assert.ok(section.includes('edge://extensions')&&section.includes('chrome://extensions'));
    assert.ok(section.includes(ctx.labels.zh.launch),'first launch defaults to Chinese');
    for(const key of controls)assert.ok(section.includes(table[key]),key+' / '+table[key]);
    assert.ok(section.includes('\n'+source+'\n'),'update URL must also be copyable as plain text');
  });
}
test('README navigation and all relative links resolve in the public checkout',()=>{
  const headings=Array.from(readme.matchAll(/^#{2,3} (.+)$/gm),m=>m[1].toLowerCase().replaceAll(' ','-'));
  for(const [,href] of readme.matchAll(/\]\(([^)]+)\)/g)){
    if(href.startsWith('#'))assert.ok(headings.includes(href.slice(1)),href);
    else if(!href.startsWith('https://'))assert.ok(existsSync(new URL(href,root)),href);
  }
});
