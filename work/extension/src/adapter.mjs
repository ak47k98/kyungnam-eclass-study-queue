// This function is serialized by scripting.executeScript. Keep it self contained.
// It reads DOM only: no fetch, navigation, playback or progress writes.
export function readLmsPage() {
  const text = node => {
    if (!node) return '';
    const walk = el => Array.from(el.childNodes).map(child => {
      if (child.nodeType === 3) return child.textContent;
      if (child.nodeType !== 1 || child.matches('.immersive-translate-target-wrapper, [data-immersive-translate-translation-element-mark]')) return '';
      return walk(child);
    }).join(' ');
    return walk(node).replace(/\s+/g, ' ').trim();
  };
  if (location.origin !== 'https://cyber.kyungnam.ac.kr') throw new Error('仅支持庆南 e-Class。');
  if (location.pathname === '/ilos/main/main_form.acl') {
    return { kind: 'home', courses: Array.from(document.querySelectorAll('a.sub_open[kj]')).map(a => ({
      key: a.getAttribute('kj'), title: text(a.querySelector('.card_title')),
      section: text(a.querySelector('.card_info')), allowed: true,
    })) };
  }
  // The browser's read-only inspection API masks hidden input values. The page
  // also embeds its current course key in request definitions. Cross-check all
  // available DOM evidence; conflicting keys stop extraction.
  const inputKeys = Array.from(document.querySelectorAll('input[id="KJ_KEY"]')).map(e => e.value).filter(v => v && v !== '<redacted>');
  const embeddedKeys = Array.from(document.scripts).filter(s => !s.src).flatMap(s => [...s.textContent.matchAll(/(?:ky|kj)\s*:\s*["']([AN]\d{4}[A-Z0-9]+)["']/g)].map(m => m[1]));
  const keys = [...new Set([...inputKeys, ...embeddedKeys])];
  if (keys.length !== 1) throw new Error('无法唯一确认当前课程身份，请回到课程首页。');
  const courseKey = keys[0];
  if (location.pathname.endsWith('/online_learning_form.acl')) {
    const cover = document.querySelector('#online_content_viewer_cover');
    const visible = node => {
      if (!node || !node.getClientRects().length) return false;
      for (let el = node; el; el = el.parentElement) {
        const style = getComputedStyle(el);
        if (el.hidden || style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility)) return false;
      }
      return true;
    };
    // This message remains in the DOM even when a playable video is shown.
    // Only a visible restriction cover can block playback.
    const blockedReason = visible(cover) && text(cover).includes('학습 기간이 아닙니다.') ? '平台提示不在学习期间，无法播放此课时。' : null;
    // The frame can still be blank during initialization. Compare only
    // concrete same-origin lesson and unit numbers, never retain a frame URL.
    const lessons=new Set(),units=new Set();
    const identify=raw=>{
      if(!raw)return;
      let url;
      try{url=new URL(raw,location.origin);}catch{return;}
      if(url.origin!==location.origin||!/^\/ilos\/cls\/st\/online\/online_(?:learning|view_check)\.acl$/.test(url.pathname))return;
      for(const [name,value] of url.searchParams){
        if(!/^\d+$/.test(value))continue;
        if(name.toLowerCase()==='lecture_weeks')lessons.add(value);
        if(name.toLowerCase()==='link_seq')units.add(value);
      }
    };
    identify(document.querySelector('iframe#accessone_iframe')?.getAttribute?.('src'));
    try{identify(document.querySelector('#contentViewer')?.contentWindow?.location?.href);}catch{}
    return {kind:'player',courseKey,blockedReason,lessonId:[...lessons][0],unitId:[...units][0],
      identityConflict:lessons.size>1||units.size>1};
  }
  if (location.pathname.endsWith('/activity_form.acl') && new URL(location.href).searchParams.get('m') === 'lecture_weeks') {
    const seconds = str => { const p = str.match(/\d+(?::\d+){1,2}/)?.[0].split(':').map(Number); return p ? p.reduce((s,n)=>s*60+n,0) : null; };
    const units = Array.from(document.querySelectorAll('button.online_contents_wrap')).map(button => {
      const badges = Array.from(button.querySelectorAll('.online_contents_badge')).map(text);
      const percentText = text(button.querySelector('.percent'));
      return {id:button.getAttribute('onclick')?.match(/learningGo\(\s*'?([0-9]+)'?\s*\)/)?.[1], title:text(button.querySelector('.video_title')), percent:/^\d+(?:\.\d+)?%$/.test(percentText)?Number(percentText.slice(0,-1)):null,
        studiedSeconds:seconds(badges.find(x=>x.startsWith('학습시간'))||''), requiredSeconds:seconds(badges.find(x=>x.startsWith('출석인정'))||'')};
    });
    return {kind:'detail',courseKey,lessonId:new URL(location.href).searchParams.get('n'),units,notice:Array.from(document.querySelectorAll('article li')).slice(0,3).map(text)};
  }
  const links = Array.from(document.querySelectorAll('a.week_activity_lecture_weeks'));
  if (!links.length) return { kind: 'course-detail', courseKey, lessons: [], message: '请停留在课程首页的完整课时列表，随后重新读取。' };
  const ids = new Set();
  const lessons = links.map(a => {
    const u = new URL(a.href, location.href);
    const id = u.searchParams.get('n');
    if (u.origin !== location.origin || u.pathname !== '/ilos/cls/st/activity/activity_form.acl' || u.searchParams.get('m') !== 'lecture_weeks' || !/^\d+$/.test(id || '')) throw new Error('课时链接格式发生变化，停止读取。');
    if (ids.has(id)) throw new Error('课时列表出现重复标识，停止读取。');
    ids.add(id);
    const info = Array.from(a.querySelectorAll('.activity_info')).map(row => ({ label: text(row.querySelector('.activity_info_title')), value: text(row.querySelector('.activity_info_text')) }));
    const value = label => info.find(x => x.label === label)?.value || '';
    const start = value('시작');
    const hasTitle = !!a.querySelector('.activity_title');
    return {
      id, courseKey, title: text(a.querySelector('.activity_title')), url: u.href,
      week: Number(a.closest('.week_list_container')?.id.match(/_(\d+)$/)?.[1]) || null,
      position: value('출석'), duration: value('학습시간'), deadline: value('마감'),
      expired: value('마감').includes('만료됨'),
      available: !a.matches('.disabled, [aria-disabled="true"]') && (!start || start === '시작됨'),
      videoCompletion: a.querySelector('.submit_check') ? 'complete' : hasTitle && a.querySelector('.activity_info') ? 'incomplete' : 'unknown',
      attendance: 'unknown',
    };
  });
  return { kind: 'course-list', courseKey, title: text(document.querySelector('a.lecture_name')), lessons, scannedAt: new Date().toISOString() };
}
