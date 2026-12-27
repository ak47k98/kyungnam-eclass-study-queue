import {assertCourseScope,makeQueue} from './model.mjs';
export function chooseLesson(page,run){
  assertCourseScope(page.courseKey,{mode:run.mode,currentCourseKey:run.currentCourseKey});
  if(page.courseKey!==run.courseKey)throw new Error('共享登录会话切换到了其他课程，已停止。');
  const ignored=new Set(run.ignored||[]);
  return makeQueue(page.lessons,{criterion:'video',courseKey:run.courseKey,currentCourseKey:run.currentCourseKey,mode:run.mode}).find(l=>!ignored.has(l.id)&&(!run.skipExpired||!l.expired))||null;
}
// 完成导向：只要求能确认“这是哪个单元、进度是多少”。出勤时间徽章缺失
// 不再阻塞整个课时；无法解析的单元跳过，其余单元照常播放。
export const kyReadableUnit=u=>/^\d+$/.test(u.id||'')&&Number.isFinite(u.percent)&&u.percent>=0&&u.percent<=100;
export function chooseUnit(units){
  if(!units.length)throw new Error('视频单元列表尚未加载。');
  return units.find(u=>kyReadableUnit(u)&&u.percent<100)||null;
}
// 缺少保存前快照或保存后徽章时不猜测“完成”；把缺失字段当作“无法核实”，
// 而不是当作 0 参与比较（旧逻辑会误报“进度倒退”）。
export function verifyUnit(before,after,noProgress=0){
  if(!before)throw new Error('缺少保存前的单元快照。');
  if(!after||before.id!==after.id||!Number.isFinite(after.percent))throw new Error('无法核实平台保存结果。');
  const beforePercent=Number.isFinite(before.percent)?before.percent:0;
  const hasStudied=Number.isFinite(after.studiedSeconds)&&Number.isFinite(before.studiedSeconds);
  if(after.percent<beforePercent||(hasStudied&&after.studiedSeconds<before.studiedSeconds-2))throw new Error('平台返回的学习进度倒退。');
  const increased=after.percent>beforePercent||(hasStudied&&after.studiedSeconds>before.studiedSeconds);
  const count=increased?0:noProgress+1;
  return {complete:after.percent>=100,noProgress:count,stalled:count>=3};
}
