import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const adapter=readFileSync(new URL('../src/adapter.mjs',import.meta.url),'utf8').replace('export function','function');
function readPlayer({display='block',visibility='visible',hidden=false,rects=1,parentDisplay='block'}={}){
  const parent={parentElement:null,style:{display:parentDisplay,visibility:'visible'}};
  const cover={hidden,parentElement:parent,style:{display,visibility},getClientRects:()=>Array(rects).fill({}),childNodes:[{nodeType:3,textContent:'학습 기간이 아닙니다.'}]};
  const context={URL,location:{origin:'https://cyber.kyungnam.ac.kr',pathname:'/ilos/cls/st/online/online_learning_form.acl'},
    document:{scripts:[],querySelectorAll:selector=>selector==='input[id="KJ_KEY"]'?[{value:'N0000B00000'}]:[],querySelector:selector=>selector==='#online_content_viewer_cover'?cover:null},getComputedStyle:node=>node.style};
  vm.createContext(context);vm.runInContext(adapter+';result=readLmsPage();',context);return context.result;
}

test('the LMS hidden period message does not suppress a playable video',()=>{
  for(const options of [{display:'none'},{visibility:'hidden'},{hidden:true},{rects:0},{parentDisplay:'none'}]){
    assert.equal(readPlayer(options).blockedReason,null);
  }
  assert.match(readPlayer().blockedReason,/不在学习期间/);
});
