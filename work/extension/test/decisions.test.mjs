import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseLesson,chooseUnit,verifyUnit} from '../src/decisions.mjs';
const run={courseKey:'N0000B00000',currentCourseKey:'N0000B00000',mode:'current',ignored:[]};
const unit=(id,percent=0,studiedSeconds=0)=>({id,percent,studiedSeconds,requiredSeconds:100});
test('units already at 100% are not replayed; unreadable units are skipped, not fatal',()=>{
  assert.equal(chooseUnit([unit('101',100,100),unit('102',5,5)]).id,'102');
  assert.equal(chooseUnit([unit('101',100,100)]),null);
  assert.equal(chooseUnit([{id:'101',percent:null},unit('102',5,5)]).id,'102');
  assert.equal(chooseUnit([{id:'101',percent:null}]),null);
});
test('missing save-side fields are unverifiable, not a false progress regression',()=>{
  assert.throws(()=>verifyUnit(unit('101'),{id:'101',percent:null}),/无法核实/);
  const result=verifyUnit({id:'101',percent:50,studiedSeconds:300},{id:'101',percent:60,studiedSeconds:null});
  assert.equal(result.complete,false);assert.equal(result.noProgress,0);
});
test('end of media is never evidence of platform completion',()=>{
  assert.equal(verifyUnit(unit('101'),unit('101',5,5)).complete,false);
  assert.equal(verifyUnit(unit('101',95,95),unit('101',100,100)).complete,true);
  assert.throws(()=>verifyUnit(unit('101',10,10),unit('101',5,5)));
  assert.throws(()=>verifyUnit(unit('101'),unit('102',100,100)));
  assert.throws(()=>verifyUnit(unit('101'),undefined));
});
test('three saved attempts with no added progress stop repetition',()=>{
  let count=0;for(let i=0;i<3;i++){const result=verifyUnit(unit('101'),unit('101'),count);count=result.noProgress;assert.equal(result.stalled,i===2);}
  assert.equal(verifyUnit(unit('101'),unit('101',1,1),2).noProgress,0);
});
test('queue rejects shared-session course switches before choosing a lesson',()=>{
  assert.throws(()=>chooseLesson({courseKey:'another-course',lessons:[]},run));
  const rows=[{id:'1',courseKey:run.courseKey,available:true,videoCompletion:'complete'},{id:'2',courseKey:run.courseKey,available:true,videoCompletion:'incomplete'},{id:'3',courseKey:run.courseKey,available:false,videoCompletion:'incomplete'}];
  assert.equal(chooseLesson({courseKey:run.courseKey,lessons:rows},run).id,'2');
  assert.equal(chooseLesson({courseKey:run.courseKey,lessons:rows},{...run,ignored:['2']}),null);
});
