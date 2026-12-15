const kyWords={
  'theme.label':['外观','Appearance','테마'],
  'theme.system':['跟随系统','System','시스템 설정'],
  'theme.light':['浅色','Light','라이트'],
  'theme.dark':['深色','Dark','다크'],
  noCheck:['课时完成勾尚未确认','Lesson checkmark not confirmed','차시 완료 표시 미확인'],
  consent:['自动确认工作页弹窗（仅本轮）','Auto-confirm worker dialogs this run','이번 작업 창에서만 자동 확인'],
  warning:['本轮工作页的普通课程确认框会自动选择确定。请确认你接受这些操作。安全验证和浏览器权限仍需手动处理。','Confirm ordinary course actions in this worker for this run? Security and permission prompts remain manual.','이번 작업 창의 일반 강의 확인을 자동 승인할까요? 보안 및 권한 요청은 직접 처리하세요.'],
  accepted:['已自动确认','Automatically confirmed','자동 확인됨'],
  manual:['等待人工确认','Waiting for your confirmation','사용자 확인 대기'],
  cancelled:['已取消，队列已停止','Cancelled. Queue stopped.','취소되어 대기열 중지'],
  resume:['已处理提示，正在检查页面','Checking page after dialog','확인 후 페이지 확인 중'],
  leaving:['已发起结束，等待离开播放页','Exit requested. Waiting to leave the player.','종료 요청 후 이동 대기'],
  stuck:['未离开播放页，已停止重试，保存未确认','Still in player. Retries stopped. Save unconfirmed.','재생 화면 종료 실패. 재시도 중단, 저장 미확인'],
  pending:['待核验','Pending verification','확인 대기'],
  done:['平台确认完成','Confirmed complete','완료 확인'],
  incomplete:['平台仍显示未完成','Still incomplete','미완료'],
  unknown:['未核验／读不到','Unverified or unreadable','확인 불가'],
  skipped:['已跳过','Skipped','건너뜀'],
  retryList:['切课前重新读取完成勾','Refreshing lesson checkmarks before leaving','강좌 전환 전 완료 표시 다시 확인'],
  retryOnce:['仍未完成，补播一次','Still incomplete, retrying once','미완료 영상 한 번 더 재생'],
  expiredOnly:['可学课时已处理，已跳过 {n} 节过期课时。','Available lessons processed. Skipped {n} expired lessons.','수강 가능한 차시 처리 완료. 만료된 차시 {n}개 건너뜀.'],
  readLost:['连续无法读取进度，尝试正常保存后核验。','Progress unavailable. Saving normally before verification.','진도 조회 실패. 정상 종료 후 다시 확인합니다.'],
  translate:['翻译课程与小节','Translate courses and lessons','강좌 및 차시 번역'],
  original:['显示原名','Show originals','원문 표시'],
  download:['正在下载翻译模型','Downloading translation model','번역 모델 다운로드 중'],
  working:['正在翻译课程与小节','Translating course names','강좌명 번역 중'],
  click:['点击翻译课程与小节以启用此语言','Click to enable this language','클릭하여 언어 활성화'],
  glossary:['已使用内置课程术语表','Translated with the built-in glossary','내장 강좌 용어집으로 번역됨'],
  missing:['当前环境没有可用的 Translator 接口','No Translator API in this context','현재 환경에서 Translator API 사용 불가'],
  pair:['浏览器报告此语言对不可用','Language pair unavailable','언어 쌍 사용 불가'],
  probeError:['无法查询语言对','Availability check failed','지원 여부 확인 실패'],
  creating:['正在创建本地翻译器','Creating local translator','로컬 번역기 생성 중'],
  createError:['本地翻译器创建失败，保留原名','Local translator creation failed. Originals retained.','로컬 번역기 생성 실패. 원문 유지'],
  modelError:['模型尚未就绪，创建失败。请检查浏览器语言包下载','Model not ready. Check browser language pack downloads.','모델 준비 실패. 브라우저 언어 팩 다운로드 확인'],
  itemError:['部分标题翻译失败，保留原名','Some titles failed. Originals retained.','일부 번역 실패. 원문 유지'],
  cacheError:['译名本地缓存写入失败','Local cache write failed','로컬 캐시 저장 실패'],
  diagnostic:['翻译诊断','Translation details','번역 진단'],
  success:['标题已翻译','Course names translated','강좌명 번역 완료'],
  footer:['倍速不保证缩短认可时长。按平台时长正常退出，下一视频结束后或切课前复查单元。整节课以平台完成勾为准。','Speed may not shorten required time. Video results are checked after the next video or before leaving a course. Lesson checkmarks are separate.','배속은 인정 시간을 줄이지 않을 수 있습니다. 다음 영상 종료 후 또는 강좌 전환 전에 개별 영상을 확인합니다. 차시 완료 표시는 별도입니다.']
};
for(const [key,values] of Object.entries(kyWords))KY_LANGS.forEach((lang,i)=>KY_UI[lang][key]=values[i]);
// Longest term first. Only use a glossary result if the whole title is covered.
const kyTerms=`듣기|听力|Listening
쓰기|写作|Writing
읽기|阅读|Reading
말하기|口语|Speaking
본문|课文|Text
총복습|总复习|General Review
복습|复习|Review
어휘|词汇|Vocabulary
문형|句型|Sentence Patterns
문법|语法|Grammar
종합연습|综合练习|Comprehensive Practice
연습|练习|Practice
점프페이지|跳转页|Jump Page
발음|发音|Pronunciation
대화|对话|Conversation
표현|表达|Expressions
듣고말하기|听说|Listening and Speaking
관광|旅游|Tourism
소비자행동|消费者行为|Consumer Behavior
상품|产品|Product
기획|策划|Planning
관광상품|旅游产品|Tourism Product
론|论|Theory
여행|旅行|Travel
항공|航空|Aviation
여행항공|旅行与航空|Travel and Aviation
실무|实务|Practice
외식|餐饮|Food Service
외식상품|餐饮产品|Food Service Product
과|与|and
와|与|and
구매관리|采购管理|Purchasing Management
카지노산업론|博彩业概论|Introduction to the Casino Industry
카지노산업|博彩业|Casino Industry
카지노|赌场|Casino
산업|产业|Industry
호텔|酒店|Hotel
컨벤션|会展|Convention
경영|管理|Management
프로젝트|项目|Project
국제처|国际处|Office of International Affairs
한국어교육센터|韩语教育中心|Korean Language Education Center
학위과정|学位课程|Degree Program
보강반|补习班|Supplementary Class
중급|中级|Intermediate
초급|初级|Beginner
고급|高级|Advanced
대학생활문화원|大学生活文化院|University Life and Culture Center
유학생학교적응프로그램|留学生校园适应项目|Campus Adjustment Program for International Students
유학생|留学生|International Students
학교적응프로그램|校园适应项目|Campus Adjustment Program
선배특강|学长学姐专题讲座|Senior Student Lecture
앵커사업단|锚点项目组|Anchor Project Team
창업|创业|Entrepreneurship
컨소시엄|联盟|Consortium
외국인유학생대상온라인강의|（面向外国留学生的在线讲座）|Online Lecture for International Students
외국인유학생대상|面向外国留学生的|for International Students
온라인강의|在线讲座|Online Lecture
컴퓨터|计算机|Computer
네트워크|网络|Networks
자료구조|数据结构|Data Structures
운영체제|操作系统|Operating Systems
인공지능|人工智能|Artificial Intelligence
미래사회|未来社会|Future Society
데이터베이스|数据库|Databases
알고리즘|算法|Algorithms
소프트웨어|软件|Software
공학|工程|Engineering
경제학|经济学|Economics
개론|概论|Introduction
마케팅|营销|Marketing
서비스|服务|Service
문화|文化|Culture
한국어|韩语|Korean
실습|实习|Practicum
관리|管理|Management
이론|理论|Theory`.split('\n').map(row=>row.split('|')).sort((a,b)=>b[0].length-a[0].length);
function kyTitleParts(text){
  const suffix=text.match(/\s*[(（]\s*\d+\s*-\s*\d+\s*[)）]\s*$/)?.[0]||'';
  return [text.slice(0,text.length-suffix.length).trim(),suffix];
}
function kyGlossary(title,lang){
  if(lang==='ko')return '';
  const [body,suffix]=kyTitleParts(title);
  let s=body.replace(/([가-힣])\s+(?=[가-힣])/g,'$1'),semester='';
  const en=lang==='en',out=[];
  while(s){
    const term=s.match(/^(\d{4})(?:학년도|년도?)\s*(?:(\d+)학기)?/);
    if(term){
      if(!term[2]&&semester.startsWith(term[1])){s=s.slice(term[0].length).trimStart();continue;}
      const label=en?term[1]+(term[2]?' Semester '+term[2]:' Academic Year'):term[1]+'学年'+(term[2]?'第'+term[2]+'学期':'');
      if(label!==semester)out.push(label);
      semester=label;s=s.slice(term[0].length).trimStart();continue;
    }
    const token=s.match(/^[A-Za-z0-9Ⅰ-Ⅻ]+(?:-[A-Za-z0-9]+)*|^[\[\]().·:/&+\-]/);
    const word=token?null:kyTerms.find(row=>s.startsWith(row[0]));
    if(!word&&!token)return '';
    out.push(word?word[en?2:1]:token[0]);
    s=s.slice((word||token)[0].length).trimStart();
  }
  if(!out.length)return '';
  return (en?out.join(' ').replace(/\[ | \]/g,x=>x.trim()):out.join('').replaceAll('/','／').replace(/(学期|\]|中心|补习班)(?=.)/g,'$1 ').replace(/([A-Za-z])(?=[一-鿿])/g,'$1 '))+suffix;
}
const kyModels=new Map(),kyTranslations=new Map();
let kyTitleJob=0,kyTitleSig='',kyTitleStatus='',kyTitleRev=0;
const kyCacheKey=(lang,title)=>'ky-title-v2:'+lang+':'+title;
function kyDisplayTitle(c){
  const title=c.title||c.key;
  if(kyLang==='ko'||!kyPrefs().translate)return title;
  const key=kyCacheKey(kyLang,title),t=kyGlossary(title,kyLang)||kyTranslations.get(key)||GM_getValue(key,'');
  return t&&t!==title?t+'（'+title+'）':title;
}
let kyTitleDetail='';
const kyTitleRetry=()=>['click','itemError','createError','modelError','probeError','cacheError'].includes(kyTitleStatus);
function kyTranslatorSource(){
  let script,page;
  try{if(typeof globalThis.Translator?.create==='function')script=globalThis.Translator;}catch{}
  try{if(typeof unsafeWindow.Translator?.create==='function')page=unsafeWindow.Translator;}catch{}
  return {api:script||page,detail:'globalThis.Translator=' + !!script + ' · unsafeWindow.Translator=' + !!page};
}
function kyErrorName(e){
  return /^[A-Za-z]{1,40}Error$/.test(e?.name||'')?e.name:'Error';
}
async function kyTranslate(courses,click=false){
  const lang=kyLang,enabled=kyPrefs().translate;
  const names=[...new Set(courses.flatMap(c=>[c.title,...(c.lessons||[]).filter(l=>l.videoCompletion==='incomplete').map(l=>l.title)]).filter(t=>t&&/[가-힣]/.test(t)))];
  const sig=JSON.stringify([lang,!!enabled,names]);
  if(!click&&kyTitleSig===sig)return;
  kyTitleSig=sig;
  const job=++kyTitleJob;
  const active=()=>job===kyTitleJob&&kyLang===lang;
  kyTitleStatus='';kyTitleDetail='';
  if(!enabled||lang==='ko')return;
  const todo=names.filter(t=>!kyGlossary(t,lang)&&!GM_getValue(kyCacheKey(lang,t),''));
  if(!todo.length){
    kyTitleStatus=names.length?(names.every(t=>kyGlossary(t,lang))?'glossary':'success'):'';
    return;
  }
  const {api,detail}=kyTranslatorSource();
  const opts={sourceLanguage:'ko',targetLanguage:lang};
  let availability='unknown',stage='availability',failure='';
  const show=(key,error='')=>{
    if(!active())return;
    kyTitleStatus=key;
    kyTitleDetail=[detail,'ko → '+lang,'availability='+availability,stage+(error?' · '+error:'')].join(' · ');
    kyTitleRev++;kyRender();
  };
  if(!api){stage='API';show('missing');return;}
  try{
    if(!kyModels.has(lang)){
      // Start both calls in the click task. Awaiting availability first can lose activation.
      const check=(async()=>{
        if(typeof api.availability!=='function')return;
        try{availability=await api.availability(opts);}
        catch(e){availability=kyErrorName(e);}
      })();
      if(!click){
        await check;
        if(!active())return;
        if(availability==='unavailable'){show('pair');return;}
        if(availability.endsWith('Error')){show('probeError');return;}
        if(availability!=='available'){show('click');return;}
      }
      if(!kyModels.has(lang)){
        stage='create()';
        const promise=Promise.resolve(api.create({...opts,monitor:m=>m.addEventListener('downloadprogress',()=>show('download'))}));
        kyModels.set(lang,promise);
        promise.catch(()=>{if(kyModels.get(lang)===promise)kyModels.delete(lang);});
        show('creating');
        check.then(()=>{if(active()&&stage==='create()'&&kyTitleStatus==='createError')show(availability==='unavailable'?'pair':['downloadable','downloading'].includes(availability)?'modelError':'createError',failure);});
      }
    }else availability='session';
    stage='create()';
    const model=await kyModels.get(lang);
    if(!active())return;
    stage='translate()';show('working');
    let failed=0,cacheFailed=false;
    for(const title of todo){
      if(!active())return;
      try{
        const [base,suffix]=kyTitleParts(title);
        const translated=(await model.translate(base)).trim();
        if(!translated||translated===base||String(base.match(/\d+/g))!==String(translated.match(/\d+/g)))throw Error();
        const value=translated+suffix;
        if(!active())return;
        if(!value)throw Error();
        const key=kyCacheKey(lang,title);kyTranslations.set(key,value);
        try{GM_setValue(key,value);}catch(e){cacheFailed=true;failure=kyErrorName(e);}
      }catch(e){failed++;failure=kyErrorName(e);}
    }
    if(failed){if(failed===todo.length)kyModels.delete(lang);show('itemError',failure+' · '+failed+'/'+todo.length);}
    else if(cacheFailed){stage='cache';show('cacheError',failure);}
    else show(todo.length?'success':'');
  }catch(e){
    failure=kyErrorName(e);
    show(availability==='unavailable'?'pair':['downloadable','downloading'].includes(availability)?'modelError':'createError',failure);
  }
}
function kyLessonMeta(l){
  const position=l.position||(l.week?kyT('week',{n:l.week}):kyT('week.unknown'));
  const deadline=l.deadline||kyT('deadline.unknown');
  if(kyLang==='ko'||!kyPrefs().translate)return {position,deadline};
  const en=kyLang==='en';
  const dayNames=en?['Sun','Mon','Tue','Wed','Thu','Fri','Sat']:[...'日一二三四五六'];
  const date=deadline.replace(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월\s*(\d{1,2})\s*일(?:\s*\(([일월화수목금토])\))?/g,
    (_,year,month,day,dow)=>{
      const weekday=dayNames['일월화수목금토'.indexOf(dow)];
      if(en)return (weekday?weekday+', ':'')+['','Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+month]+' '+day+(year?', '+year:'');
      return (year?year+'年':'')+month+'月'+day+'日'+(weekday?'（周'+weekday+'）':'');
    }).replace(/(오전|오후)\s*(\d{1,2}):(\d{2})/g,(_,ampm,h,m)=>{
      const pm=ampm==='오후';
      return en?h+':'+m+(pm?' PM':' AM'):String(+h%12+(pm?12:0)).padStart(2,'0')+':'+m;
    }).replace(/만료됨/g,en?'Expired':'已过期');
  return {position:position.replace(/(\d+)\s*주(?:차)?\s*(\d+)\s*차시/g,
    (_,w,n)=>en?'Week '+w+' · Lesson '+n:'第 '+w+' 周 · 第 '+n+' 节'),deadline:date};
}
