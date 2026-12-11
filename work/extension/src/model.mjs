// Pure queue logic. Browser extraction and playback are separate adapters.
export function assertCourseScope(courseKey, { mode, currentCourseKey }) {
  if (!courseKey || !['current', 'global'].includes(mode)) {
    throw new Error('课程身份或运行范围无法确认，已停止。');
  }
  if (mode === 'current' && courseKey !== currentCourseKey) {
    throw new Error('课程已切换，已停止当前队列。');
  }
  return true;
}

export function makeQueue(lessons, { criterion, courseKey, ...scope }) {
  assertCourseScope(courseKey, scope);
  if (!['attendance', 'video'].includes(criterion)) {
    throw new Error('请先选择完成标准。');
  }
  const seen = new Set();
  return lessons.filter(lesson => {
    if (lesson.courseKey !== courseKey) throw new Error('课时所属课程不一致。');
    if (!lesson.id) throw new Error('课时身份缺失。');
    if (seen.has(lesson.id)) return false;
    seen.add(lesson.id);
    // An unread badge, deadline or elapsed time is not proof of incompletion.
    // Unknown and unavailable items must remain visible but cannot run.
    if (lesson.available !== true) return false;
    return criterion === 'attendance'
      ? lesson.attendance === 'absent' || lesson.attendance === 'partial'
      : lesson.videoCompletion === 'incomplete';
  });
}

export function parseRate(input) {
  const rate = Number(input);
  if (!Number.isFinite(rate) || rate < 1 || rate > 16) {
    throw new Error('倍速必须在 1–16 之间。');
  }
  return rate;
}

export function rateStatus({ requested, observed = null, credit = 'unknown' }) {
  const rate = parseRate(requested);
  if (!['unknown', 'supported', 'unsupported'].includes(credit)) {
    throw new Error('无效的平台进度验证状态。');
  }
  return {
    requested: rate,
    observed,
    playbackApplied: observed === rate,
    credit,
    // Setting playbackRate proves only the media speed, not server credit.
    verified: observed === rate && credit === 'supported',
  };
}
