// [[key]] uses the live UI vocabulary in all three languages. Only targets
// in the explicit table below are locators. A locator never calls .click().
const KY_GUIDE_TARGETS={
  'scope.current':'current','scope.global':'global','action.scan':'scan','action.start':'start',
  'action.stop':'stop','action.reset':'reset','rate.label':'rate','stats.actual':'actual-rate',
  'run.title':'run-status','unattended.label':'ky-unattended','wake.label':'ky-wake',
  consent:'round-confirm','resume.label':'ky-resume','resume.delay':'ky-delay',
  'resume.max':'ky-tries','theme.label':'ky-theme',translate:'translate',traceTitle:'ky-trace'
};
const KY_GUIDE_TEXT={
  eyebrow:['E-CLASS  /  学习队列','E-CLASS  /  LEARNING QUEUE','E-CLASS  /  학습 대기열'],
  title:['使用说明','How to use','사용 안내'],
  subtitle:[
    '点带 ↗ 的名称，面板会标出它的位置。再点面板上的按钮才会执行。',
    'Select a name marked ↗ to find it on the panel. Use the highlighted control to perform the action.',
    '↗ 표시가 있는 이름을 누르면 패널에서 위치를 보여 줍니다. 강조된 실제 버튼을 눌러야 실행됩니다.'
  ],
  back:['返回课程与队列','Back to Courses & Queue','강좌와 대기열로 돌아가기'],
  return:['返回刚才的说明','Back to this step','보던 안내로 돌아가기'],
  locate:['定位“{name}”','Find “{name}” on the panel','‘{name}’ 위치 보기'],
  found:['已标出“{name}”。','Highlighted “{name}”.','‘{name}’ 위치를 표시했습니다.'],
  disabled:['已标出“{name}”，当前不可用。','“{name}” is highlighted but currently unavailable.','‘{name}’ 위치입니다. 지금은 사용할 수 없습니다.'],
  one:['只播一门课','One course','강좌 하나만 재생'],
  whereOne:[
    '从能看到各周课时列表的课程首页开始。还在门户时，点右上角 [[close]]，选课程，再点右下角 [[launch]]。',
    'Start on the course page with the weekly lessons. On the portal, select [[close]], open the course, then select [[launch]] at the bottom right.',
    '먼저 주차별 차시 목록이 보이는 강좌 홈으로 가세요. 포털에 있다면 [[close]]를 누르고 강좌를 연 뒤 오른쪽 아래 [[launch]]을 누르세요.'
  ],
  choose:[
    '在 [[scope.label]] 里选 [[scope.current]]。点下方课程卡片只会切换预览。',
    'Under [[scope.label]], select [[scope.current]]. Course cards only change the preview.',
    '[[scope.label]]에서 [[scope.current]]을 선택하세요. 강좌 카드를 눌러도 미리 보기만 바뀝니다.'
  ],
  start:[
    '点 [[action.start]]。工作页会按列表顺序打开未完成的视频。',
    'Select [[action.start]]. A new tab plays unfinished videos in list order.',
    '[[action.start]]을 누르세요. 새 작업 탭에서 목록 순서대로 미완료 영상을 재생합니다.'
  ],
  all:['跨课程按截止时间播放','All courses by deadline','전체 강좌 마감순 재생'],
  whereAll:[
    '从显示多门课程卡片的 e-Class 门户首页开始。也可以在课程首页切换范围。',
    'Start on the e-Class portal with the course cards. You can also switch scope on a course home page.',
    '강좌 카드가 보이는 e-Class 포털 홈에서 시작하세요. 강좌 홈에서도 범위를 바꿀 수 있습니다.'
  ],
  portal:[
    '点 [[scope.global]]，再点 [[action.start]]。工作页先扫描门户里的全部正规课程。',
    'Select [[scope.global]], then [[action.start]]. The worker tab scans all regular courses first.',
    '[[scope.global]] 선택 후 [[action.start]]을 누르세요. 작업 탭에서 정규 강좌를 모두 읽습니다.'
  ],
  order:[
    '扫描完自动播放最早到期的课时。在原面板展开“全局播放顺序”查看接下来的课时。',
    'Playback starts with the earliest deadline. Expand “Global order” on the original tab to see what comes next.',
    '마감이 가장 빠른 차시부터 자동 재생합니다. 원래 탭에서 ‘전체 재생 순서’를 펼치면 다음 차시를 볼 수 있습니다.'
  ],
  preview:['只想先看队列？','Want a preview first?','순서만 먼저 확인하려면'],
  scan:[
    '选好范围后点 [[action.scan]]，只读列表。全局读取结束后展开“全局预览”。想播放时点 [[action.start]]，会重新读取。',
    'Choose a scope and select [[action.scan]] to list lessons without playing them. For all courses, expand “Preview” when scanning ends. Select [[action.start]] when ready. This reads the lists again.',
    '범위를 정하고 [[action.scan]]를 누르면 목록만 표시됩니다. 전체 강좌를 읽은 뒤 ‘전체 미리 보기’를 펼치세요. 재생할 때 [[action.start]]을 누르면 목록을 다시 읽습니다.'
  ],
  during:['播放、暂停与结束','While the queue runs','재생 중 조작'],
  watch:['看进度','Track progress','진도 확인'],
  watchBody:[
    '新标签页播放视频，原标签页的 [[run.title]] 显示进度。保留这两页，避免在别的标签页切换 e-Class 课程。右上角 [[close]] 只收起面板。',
    'Keep the player tab and the original tab open. Check [[run.title]] on the original tab. Avoid switching e-Class courses elsewhere. [[close]] hides the panel only.',
    '새 탭에서 재생하고 원래 탭의 [[run.title]]에서 진행 상황을 봅니다. 두 탭을 열어 두고 다른 탭에서 강좌를 바꾸지 마세요. [[close]]는 패널만 닫습니다.'
  ],
  resume:['保持暂停','Stay paused','일시 정지 유지'],
  resumeBody:[
    '在播放器点暂停，默认 60 秒后尝试续播。要保持暂停，倒计时期间在原面板或工作页点 [[resume.hold]]。要继续时回播放器点 ▶ 播放。',
    'Pause in the player. The default countdown is 60 seconds. Select [[resume.hold]] in either tab during the countdown to cancel this retry. Press ▶ Play in the player to continue.',
    '플레이어에서 일시 정지하면 기본 60초 후 재개를 시도합니다. 계속 멈추려면 카운트다운 중 원래 탭이나 작업 탭에서 [[resume.hold]]를 누르세요. 다시 보려면 플레이어의 ▶ 재생을 누르세요.'
  ],
  stop:['提前结束','Finish early','일찍 끝내기'],
  stopBody:[
    '回原面板点一次 [[action.stop]]，等待 [[run.title]] 显示结果。若保存未确认或时长未增加，回平台刷新原课时核对。整节课以视频列表的完成勾为准。',
    'Select [[action.stop]] once on the original tab. Wait for the result in [[run.title]]. If saving is unconfirmed or time did not increase, refresh the lesson on e-Class. Check the video list for the completion mark.',
    '원래 탭에서 [[action.stop]]을 한 번 누르고 [[run.title]]에 결과가 뜰 때까지 기다리세요. 저장 여부가 불분명하거나 시간이 늘지 않았다면 원래 차시를 새로고침하세요. 영상 목록의 완료 표시가 최종 기준입니다.'
  ],
  options:['开始前的选项、翻译和外观','Playback settings, translation and appearance','재생 설정, 번역 및 테마'],
  rate:['播放速度','Speed','재생 속도'],
  rateBody:[
    '拖动 [[rate.label]] 滑块选择 1–16×，第一次建议用 1×。启动后看 [[stats.actual]]。倍速不保证缩短平台认可的学习时长。',
    'Move the [[rate.label]] slider from 1× to 16×. Try 1× first. Check [[stats.actual]] after starting. Faster playback may not reduce the time e-Class requires.',
    '[[rate.label]] 슬라이더에서 1~16배를 선택합니다. 처음에는 1배를 권장합니다. 시작 후 [[stats.actual]]를 확인하세요. 배속을 높여도 출석 인정 시간이 줄어들지 않을 수 있습니다.'
  ],
  dialogs:['普通确认框','Routine prompts','일반 확인창'],
  dialogsBody:[
    '默认关闭。需要时勾选 [[consent]]，阅读提示后确认。每轮单独选择。登录、身份验证、其他设备和未知提示由你处理。',
    'Off by default. To enable it, check [[consent]], read the prompt and confirm. Choose again for each run. Handle sign-in, identity checks, other-device alerts and unknown prompts yourself.',
    '기본값은 꺼짐입니다. 필요하면 [[consent]]을 선택하고 안내를 읽은 뒤 확인하세요. 실행할 때마다 선택합니다. 로그인, 본인 인증, 다른 기기 및 알 수 없는 안내는 직접 처리하세요.'
  ],
  auto:['调整自动续播','Adjust auto-resume','자동 재개 조정'],
  autoBody:[
    '开始前可取消 [[resume.label]]。开启时用 [[resume.delay]] 和 [[resume.max]] 选择 15、30、60、120 或 300 秒，最多 1–3 次。默认等 60 秒，最多 3 次。主动暂停也会倒计时。',
    'Before starting, clear [[resume.label]] to disable it. Use [[resume.delay]] and [[resume.max]] to choose 15, 30, 60, 120 or 300 seconds and 1–3 tries. Defaults are 60 seconds and 3 tries. Intentional pauses also start the countdown.',
    '시작 전 [[resume.label]]를 끌 수 있습니다. [[resume.delay]]은 15, 30, 60, 120, 300초, [[resume.max]]는 1~3회 중 선택하세요. 기본값은 60초와 3회입니다. 직접 멈춰도 카운트다운이 시작됩니다.'
  ],
  unattended:['列表慢或弹窗没人处理','Slow lists and unattended prompts','목록과 확인창 대기'],
  unattendedBody:[
    '[[unattended.label]] 默认勾选。列表暂时为空时等 20 秒。未授权的普通打开提示等 30 秒，再处理其他视频。仍可学习且未完成的视频最多补试一次。',
    '[[unattended.label]] is on by default. The queue allows 20 seconds for empty lists and 30 seconds for unanswered routine prompts before moving on. Eligible unfinished videos can get one more attempt.',
    '[[unattended.label]]은 기본으로 켜져 있습니다. 빈 목록은 20초, 미응답 일반 재생 확인창은 30초 기다린 뒤 다른 영상을 진행합니다. 재생 가능한 미완료 영상은 한 번 더 시도할 수 있습니다.'
  ],
  wake:['减少自动休眠','Keep the screen awake','화면 꺼짐 방지'],
  wakeBody:[
    '勾选 [[wake.label]]，让原面板或工作页至少有一页可见。查看旁边的唤醒锁状态。系统可能拒绝或撤销请求，休眠会延迟重试。',
    'Enable [[wake.label]]. Keep the original tab or player visible and check the status beside the switch. The system can refuse or release a wake lock. Sleep may delay retries.',
    '[[wake.label]]를 선택하고 원래 탭이나 작업 탭 중 하나를 화면에 띄우세요. 옆에 표시되는 상태를 확인하세요. 시스템이 요청을 거부하거나 해제할 수 있고 절전 중에는 재시도가 늦어질 수 있습니다.'
  ],
  translate:['切换语言、翻译和外观','Language, titles and theme','언어, 제목 번역 및 테마'],
  translateBody:[
    '在原面板顶部选中文、English 或 한국어。读取后，在中文或英文界面点 [[translate]]，点 [[original]] 恢复韩文。翻译不可用时保留原名。用 [[theme.label]] 切换跟随系统、浅色或深色。',
    'Choose 中文, English or 한국어 at the top of the original panel. After scanning, use [[translate]] in Chinese or English, then [[original]] to revert. If unavailable, titles stay in Korean. Choose System, Light or Dark under [[theme.label]].',
    '원래 패널 상단에서 中文, English 또는 한국어를 선택하세요. 목록을 읽은 뒤 중국어나 영어 화면에서 제목 번역 버튼을 누르세요. 원문 표시 버튼으로 되돌릴 수 있습니다. 번역할 수 없는 제목은 한국어로 유지됩니다. [[theme.label]]에서 시스템 설정, 라이트 또는 다크를 고르세요.'
  ],
  results:['看懂顺序、课时和核验结果','Lesson order and results','재생 순서 및 결과 확인'],
  counts:['未完成 6 节，为什么只排了 5 节？','Why are only 5 of 6 unfinished lessons queued?','미완료가 6개인데 5개만 재생되는 이유'],
  countsBody:[
    '点课程卡片看明细。例如 1 节已经过期，另外 5 节已开放，就只排这 5 节。暂未开放、完成状态不明的课时也会单独标出。',
    'Select a course card to inspect the lessons. If one expired and the other five are open, only five are queued. Unavailable lessons and unknown completion states are also marked separately.',
    '강좌 카드를 눌러 차시별 상태를 확인하세요. 1개가 만료되고 5개가 열려 있으면 5개만 재생합니다. 아직 열리지 않았거나 완료 여부를 알 수 없는 차시도 따로 표시됩니다.'
  ],
  dates:['全局顺序怎么排？','How are deadlines sorted?','마감순 정렬 기준'],
  datesBody:[
    '按韩国时间逐节比较。A 课的两节分别在周一和周五截止，B 课的一节周三截止，就按 A → B → A 播放。同时截止按门户和课时列表顺序，时间未知排最后。',
    'Deadlines use Korean time. If course A has lessons due Monday and Friday and B has one due Wednesday, the order is A → B → A. Ties follow portal and lesson order. Unknown dates come last.',
    '한국 시간 기준으로 차시별로 비교합니다. A 강좌 마감이 월·금요일이고 B 강좌가 수요일이면 A → B → A 순서입니다. 마감이 같으면 포털과 차시 목록 순서를 따르고 마감 미상은 마지막에 재생합니다.'
  ],
  pending:['为什么显示待核验？','Why is a video pending?','확인 대기란?'],
  pendingBody:[
    '在 [[run.title]] 下方展开结果。[[pending]] 表示平台记录还需复查，通常在下一视频结束后或切课前核对。视频播完后，平台要求的时长仍可能不足。',
    'Expand the results below [[run.title]]. [[pending]] means the platform record will be checked again, usually after the next video ends or before changing courses. A finished video may still fall short of the required time.',
    '[[run.title]] 아래 결과를 펼치세요. [[pending]] 상태는 보통 다음 영상 종료 후나 강좌 전환 전에 다시 확인합니다. 끝까지 재생해도 인정 시간이 부족할 수 있습니다.'
  ],
  partial:['部分未完成怎么办？','What if the queue is partly done?','일부 미완료가 남았을 때'],
  partialBody:[
    '查看 [[incomplete]]、[[unknown]] 和 [[skipped]] 旁的原因。队列结束后回课程首页刷新，选 [[scope.current]] → [[action.scan]] 核对。需要继续时再点 [[action.start]]。',
    'Read the reasons next to [[incomplete]], [[unknown]] and [[skipped]]. After the run, refresh the course home page and select [[scope.current]] → [[action.scan]]. Select [[action.start]] to continue if needed.',
    '[[incomplete]], [[unknown]], [[skipped]] 옆의 사유를 읽으세요. 종료 후 강좌 홈을 새로고침하고 [[scope.current]] → [[action.scan]] 순으로 확인하세요. 필요하면 [[action.start]]을 누르세요.'
  ],
  trouble:['按钮不可用、弹窗和卡住时怎么办','Disabled controls, prompts and stalled playback','버튼 비활성화, 확인창 및 멈춤 해결'],
  empty:['读不到列表或按钮变灰','Missing list or disabled button','목록이 없거나 버튼이 회색일 때'],
  emptyBody:[
    '回原面板看 [[run.title]]。正在读取或播放时，范围和开始按钮会锁定。单门课要先进入有周次列表的课程首页，全局模式只扫描门户里的正规课程。遇到登录提示请先登录。',
    'Check [[run.title]] on the original tab. Scope and start controls are locked during a scan or run. For one course, open its weekly lesson list. The all-courses scan includes only regular courses on the portal. Sign in again if prompted.',
    '원래 탭의 [[run.title]]을 확인하세요. 읽기 또는 재생 중에는 범위와 시작 버튼이 잠깁니다. 단일 강좌는 주차 목록이 있는 강좌 홈에서 시작합니다. 전체 강좌는 포털의 정규 강좌만 포함합니다. 필요하면 다시 로그인하세요.'
  ],
  device:['需要处理或等待确认','Needs attention or awaiting confirmation','확인 필요 또는 확인 대기 중'],
  deviceBody:[
    '切回原工作页。若有 [[retryOpen]]，点它并阅读平台提示。其他设备正在观看时会依次等 1、3、5 分钟重试，是否切换设备由你决定。浏览器拦截播放时点播放器的 ▶。',
    'Return to the original worker tab. Select [[retryOpen]] if shown and read the prompt. For device conflicts the queue waits 1, then 3, then 5 minutes between attempts. You decide whether to switch devices. Press ▶ in the player if autoplay is blocked.',
    '기존 작업 탭으로 돌아가 [[retryOpen]] 버튼이 보이면 누르고 안내를 확인하세요. 기기가 충돌하면 1분, 3분, 5분씩 기다린 뒤 다시 시도합니다. 기기 전환은 직접 결정하세요. 자동 재생이 차단되면 플레이어의 ▶를 누르세요.'
  ],
  stuck:['翻页后一直没有动静','Page change appears stuck','페이지 전환 후 멈췄을 때'],
  stuckBody:[
    '保留原工作页，展开 [[traceTitle]]。出现 tab-recovered 表示已重新识别工作页。仍卡住时先检查工作页的提示和视频。若页面提示需手动结束，点平台的 출석(종료)，回课时列表核对进度。',
    'Keep the worker tab open. Expand [[traceTitle]]. The entry tab-recovered means the worker was recognized again. If the queue still stalls, check the prompt and player. If asked to finish manually, use 출석(종료) on e-Class and verify the lesson record.',
    '작업 탭을 열어 두고 [[traceTitle]] 항목을 펼치세요. tab-recovered는 작업 탭을 다시 인식했다는 뜻입니다. 계속 멈춰 있으면 안내와 영상을 확인하세요. 수동 종료 요청이 있으면 플랫폼의 출석(종료)을 누르고 차시 목록에서 진도를 확인하세요.'
  ],
  reset:['最后才用强制重置','Force reset is a last resort','강제 초기화는 마지막 수단'],
  resetBody:[
    '先点 [[action.stop]]，处理工作页提示，等待约一分钟。仍卡住时先核对平台进度。[[action.reset]] 会放弃尚未完成的保存。确认旧工作页已关闭，再重新读取。',
    'Try [[action.stop]] first, handle any prompt and wait about a minute. If stuck, check e-Class progress. [[action.reset]] abandons any pending save. Make sure the old worker tab is closed before scanning again.',
    '먼저 [[action.stop]]을 누르고 안내를 처리한 뒤 약 1분 기다리세요. 계속 멈춰 있다면 플랫폼 진도를 확인하세요. [[action.reset]]를 누르면 진행 중인 저장을 포기합니다. 기존 작업 탭이 닫혔는지 확인한 뒤 다시 읽으세요.'
  ]
};

const KY_GUIDE_REF=/\[\[([\w.]+)\]\]/g;
for(const [key,values] of Object.entries(KY_GUIDE_TEXT)){
  KY_LANGS.forEach((lang,index)=>{
    const table=KY_UI[lang];
    table['help.'+key]=values[index].replace(KY_GUIDE_REF,(_,ref)=>table[ref]);
  });
}

let kyGuideActive=null;
function kyGuideRender(){
  const help=kyShadow.getElementById('view-help');
  if(!help||help.dataset.guideLang===kyLang)return;
  for(const el of help.querySelectorAll('[data-guide]')){
    const line=KY_GUIDE_TEXT[el.dataset.guide][KY_LANGS.indexOf(kyLang)];
    const parts=line.split(KY_GUIDE_REF).map((key,index)=>{
      if(index%2===0)return key;
      const interactive=Object.hasOwn(KY_GUIDE_TARGETS,key);
      const node=document.createElement(interactive?'button':'strong');
      node.textContent=kyT(key);
      if(interactive){
        node.type='button';node.className='ky-guide-link';node.dataset.guideTarget=key;
        node.title=kyT('help.locate',{name:node.textContent});
        node.setAttribute('aria-label',node.title);
        node.onclick=()=>kyGuideLocate(key,node);
      }
      return node;
    });
    el.replaceChildren(...parts);
  }
  help.dataset.guideLang=kyLang;
}

function kyGuideLocate(key,source){
  const control=kyShadow.getElementById(KY_GUIDE_TARGETS[key]);
  if(!control)return;
  // Highlight the label too, so that small checkboxes can be found at a glance.
  const highlight=control.closest('label')||control.querySelector('summary')||control;
  const top=kyPanel.scrollTop;
  kyShowView('queue');
  kyGuideActive={key,control,highlight,source,top};
  highlight.classList.add('ky-guide-found');
  kyGuideUpdate();
  // Scroll the panel only. Leave already visible controls in place so the
  // fixed close button cannot cover the version badge after a small jump.
  const bounds=highlight.getBoundingClientRect();
  const first=kyShadow.getElementById('ky-close').getBoundingClientRect().bottom+12;
  const last=kyShadow.getElementById('ky-guide-marker').getBoundingClientRect().top-12;
  if(bounds.top<first||bounds.bottom>last){
    kyPanel.scrollTop+=Math.round((bounds.top+bounds.bottom-first-last)/2);
  }
  kyShadow.getElementById('ky-guide-return').focus({preventScroll:true});
}
function kyGuideUpdate(){
  if(!kyGuideActive)return;
  const {key,control}=kyGuideActive;
  const name=key==='translate'?control.textContent:kyT(key);
  const text=kyT(control.disabled?'help.disabled':'help.found',{name});
  const status=kyShadow.getElementById('ky-guide-status');
  if(status.textContent!==text)status.textContent=text;
  kyShadow.getElementById('ky-guide-marker').hidden=false;
}
function kyGuideClear(){
  if(!kyGuideActive)return;
  kyGuideActive.highlight.classList.remove('ky-guide-found');
  kyShadow.getElementById('ky-guide-marker').hidden=true;
  kyGuideActive=null;
}
function kyGuideMount($){
  $('help-back').onclick=$('help-back-bottom').onclick=()=>kyShowView('queue');
  $('ky-guide-return').onclick=()=>{
    if(!kyGuideActive)return;
    const {top,source}=kyGuideActive;
    kyShowView('help');
    kyPanel.scrollTop=top;
    if(source.isConnected)source.focus({preventScroll:true});
  };
  for(const event of ['click','input'])$('view-queue').addEventListener(event,kyGuideClear);
}
