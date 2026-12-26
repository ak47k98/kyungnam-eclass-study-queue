import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const adapter=readFileSync(new URL('../src/adapter.mjs',import.meta.url),'utf8').replace('export function','function');
function readPlayer({display='block',visibility='visible',hidden=false,rects=1,parentDisplay='block',checkUrl,frameUrl}={}){
  const parent={parentElement:null,style:{display:parentDisplay,visibility:'visible'}};
  const cover={hidden,parentElement:parent,style:{display,visibility},getClientRects:()=>Array(rects).fill({}),childNodes:[{nodeType:3,textContent:'학습 기간이 아닙니다.'}]};
  const elements={
    '#online_content_viewer_cover':cover,
    'iframe#accessone_iframe':{getAttribute:()=>checkUrl},
    '#contentViewer':{contentWindow:{location:{href:frameUrl}}}
  };
  const context={URL,location:{origin:'https://cyber.kyungnam.ac.kr',pathname:'/ilos/cls/st/online/online_learning_form.acl'},
    document:{scripts:[],querySelectorAll:selector=>selector==='input[id="KJ_KEY"]'?[{value:'N0000B00000'}]:[],querySelector:selector=>elements[selector]||null},getComputedStyle:node=>node.style};
  vm.createContext(context);vm.runInContext(adapter+';result=readLmsPage();',context);return context.result;
}

test('the LMS hidden period message does not suppress a playable video',()=>{
  for(const options of [{display:'none'},{visibility:'hidden'},{hidden:true},{rects:0},{parentDisplay:'none'}]){
    assert.equal(readPlayer(options).blockedReason,null);
  }
  assert.match(readPlayer().blockedReason,/不在学习期间/);
});


test('same-origin player identifiers come from both frames without copying their URLs',()=>{
  const checkUrl='/ilos/cls/st/online/online_view_check.acl?LECTURE_WEEKS=123&LINK_SEQ=101';
  const frameUrl='https://cyber.kyungnam.ac.kr/ilos/cls/st/online/online_learning.acl?link_seq=101&lecture_weeks=123&path=PRIVATE';
  for(const setup of [{checkUrl},{frameUrl},{checkUrl,frameUrl}]){
    const found=readPlayer(setup);
    assert.equal(found.unitId,'101');assert.equal(found.lessonId,'123');
    assert.equal(found.identityConflict,false);assert.ok(!JSON.stringify(found).includes('PRIVATE'));
  }
  assert.equal(readPlayer({checkUrl,frameUrl:frameUrl.replace('=101','=102')}).identityConflict,true);
  assert.equal(readPlayer({checkUrl,frameUrl:frameUrl.replace('=123','=456')}).identityConflict,true);
  assert.equal(readPlayer({frameUrl:frameUrl.replace('cyber.kyungnam.ac.kr','example.org')}).unitId,undefined);
  assert.equal(readPlayer({frameUrl:'about:blank'}).identityConflict,false);
});
