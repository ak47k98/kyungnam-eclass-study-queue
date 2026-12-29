const kyWords={
  'resume.label':['暂停后自动续播','Auto-resume after a pause','일시 정지 후 자동 재개'],
  'resume.delay':['等待','Wait','대기 시간'],
  'resume.seconds':['{n} 秒','{n} s','{n}초'],
  'resume.max':['最多尝试','Max attempts','최대 시도 횟수'],
  'resume.hint':['主动暂停也会倒计时。想停留在原处，点“保持暂停”。','The countdown also starts after an intentional pause. Select “Stay paused” to cancel it.','직접 일시 정지해도 카운트다운이 시작됩니다. 취소하려면 ‘일시 정지 유지’를 누르세요.'],
  'resume.hold':['保持暂停','Stay paused','일시 정지 유지'],
  'resume.wait':['已暂停 · {n} 秒后尝试续播','Paused · Retrying in {n}s','일시 정지 · {n}초 후 재시도'],
  'resume.due':['已暂停 · 等待播放器响应','Paused · Waiting for player','일시 정지 · 플레이어 응답 대기 중'],
  'resume.scheduled':['视频已暂停。{seconds} 秒后尝试续播（{n}/{max}）。','Paused. Retry in {seconds}s ({n}/{max}).','일시 정지됨. {seconds}초 후 재시도합니다 ({n}/{max}).'],
  'resume.try':['尝试续播（{n}/{max}），正在核对播放进度。','Resume attempt {n}/{max}. Checking playback progress.','재개 시도 {n}/{max}. 재생 위치를 확인합니다.'],
  'resume.checking':['正在确认视频是否继续播放','Checking playback progress','영상 재생 확인 중'],
  'resume.recheck':['已重新连接，正在核对暂停状态。','Reconnected. Checking pause status.','다시 연결했습니다. 일시 정지 상태를 확인합니다.'],
  'resume.held':['已保持暂停。请在播放器中手动继续。','Staying paused. Press Play in the player to continue.','일시 정지를 유지합니다. 플레이어에서 직접 재생하세요.'],
  'resume.source':['暂停期间视频源加载失败。请检查原播放器，或点“停止并保存”。','The media failed to load while paused. Check the original player or select Stop & save.','일시 정지 중 영상을 불러오지 못했습니다. 원래 플레이어를 확인하거나 중지 및 저장을 누르세요.'],
  'resume.expired':['已过截止时间，不再自动续播。','The deadline has passed. Auto-resume is off for this lesson.','마감이 지나 이 차시는 자동 재개하지 않습니다.'],
  'resume.denied':['浏览器拒绝续播，请在原播放器中点播放。','Auto-resume was blocked. Press Play in the original player.','자동 재개가 차단되었습니다. 원래 플레이어에서 재생을 누르세요.'],
  'resume.limit':['多次尝试后视频仍未推进，请检查播放器。','Playback has not advanced. Check the player.','재시도 후에도 재생이 진행되지 않습니다. 플레이어를 확인하세요.'],
  'plan.missing':['重新读取时找不到该课时，未打开缓存链接。','Lesson missing on recheck. The cached link was not opened.','다시 읽을 때 차시가 없어 저장된 링크를 열지 않았습니다.'],
  'plan.changing':['课程截止时间反复变化，无法确认顺序。请重新读取。','The deadlines keep changing. Scan the courses again.','마감 시간이 계속 바뀝니다. 강좌를 다시 읽어 주세요.'],
  'plan.scan':['正在扫描课程 {n}/{total}','Scanning course {n}/{total}','강좌 읽는 중 {n}/{total}'],
  'plan.ready':['扫描结束，按截止时间排列了 {n} 节。','Scan complete. Ordered {n} lessons by deadline.','읽기 완료. {n}개 차시를 마감순으로 정렬했습니다.'],
  'plan.next':['截止优先','Earliest deadline','마감 우선'],
  'plan.queue':['全局播放顺序 · {n} 节','Global order · {n} lessons','전체 재생 순서 · {n}개 차시'],
  'plan.preview':['全局预览 · {n} 节','Preview · {n} lessons','전체 미리 보기 · {n}개 차시'],
  'plan.hint':['韩国时间 · 同时截止按原顺序，截止未知排最后','Korean time · Original order for ties, unknown dates last','한국 시간 · 마감이 같으면 원래 순서, 미상은 마지막'],
  'plan.empty':['没有待播放的课时','No lessons queued','대기 중인 차시 없음'],
  'plan.now':['正在处理','Current','진행 중'],
  'float.scanned':['读取完成','Scan complete','목록 읽기 완료'],
  'resume.stalled':['播放器没有暂停，但进度尚未推进。请检查缓冲状态。','Playback is pending. Check for buffering.','재생이 진행되지 않습니다. 버퍼링 상태를 확인하세요.'],
  'float.play':['播放中','Playing','재생 중'],
  'float.pause':['已暂停','Paused','일시 정지'],
  'float.check':['续播确认中','Checking playback','재생 확인 중'],
  'float.pending':['需要处理','Needs attention','확인 필요'],
  'float.save':['保存中','Saving','저장 중'],
  'float.verify':['核验中','Verifying','확인 중'],
  'float.wait':['等待平台确认','Waiting for platform','플랫폼 확인 대기'],
  'float.load':['正在加载','Loading','불러오는 중'],
  listLoading:['正在等待页面加载列表。','Waiting for the list to load.','목록을 불러오는 중입니다.'],
  listDeferred:['暂时读不到视频列表，切课前会再检查这节课。','Video list unavailable. The queue will check this lesson again before leaving the course.','영상 목록을 읽지 못했습니다. 강좌를 떠나기 전에 이 차시를 다시 확인합니다.'],
  'prompt.loading':['正在读取视频信息','Loading video details','영상 정보 확인 중'],
  openingLoading:['视频信息还在加载，最多等待 20 秒。','Waiting up to 20 seconds for video details.','영상 정보를 불러올 때까지 최대 20초 기다립니다.'],
  tabRetry:['正在重新确认工作页身份，请保留原标签页。','Rechecking the worker tab. Keep the original tab open.','작업 탭을 다시 확인하고 있습니다. 기존 탭을 열어 두세요.'],
  tabPlayerMissing:['尚未确认播放页身份。视频可能仍在播放，请勿重复开课。如未恢复，请在原播放器使用「출석(종료)」正常退出并核对进度。','The player tab is unverified. The video may still be playing. Avoid opening it twice. If the queue does not recover, use 출석(종료) in the original player and check progress.','재생 탭을 확인하지 못했습니다. 영상이 재생 중일 수 있으니 중복으로 열지 마세요. 복구되지 않으면 원래 창에서 출석(종료)을 누르고 진도를 확인하세요.'],
  wrongVideo:['播放器的课时或视频编号与队列不符，已停止操作。请核对工作页。','The lesson or video ID differs from the queue. Check the worker tab before restarting.','재생 중인 차시 또는 영상 번호가 대기열과 달라 중지했습니다. 작업 탭을 확인하세요.'],
  traceTitle:['运行诊断（最近 50 条）','Run diagnostics (last 50 events)','실행 진단 (최근 50개)'],
  returned:['已返回课时详情，正在刷新。','Back on the lesson page. Refreshing.','차시 상세 페이지로 돌아와 새로고침 중입니다.'],
  checkingReturn:['详情已刷新，正在核对视频。','Lesson refreshed. Checking the video.','새로고침이 끝나 영상을 확인하고 있습니다.'],
  noHeartbeat:['工作页心跳中断，阶段 {phase}，保存结果未确认。请核对平台进度，关闭旧工作页后强制重置。','No worker heartbeat during {phase}. Save unconfirmed. Check progress, close the old worker and use Force reset.','작업 창 응답 없음 ({phase}). 저장 여부를 확인하지 못했습니다. 진도를 확인하고 기존 작업 창을 닫은 후 강제 초기화하세요.'],
  tabUnknown:['当前页无法确认工作页身份，未接管队列。若这是原工作页，请刷新此页重试。','This tab could not verify its worker identity. If this is the original worker, refresh it to retry.','이 탭의 작업 창 정보를 확인할 수 없습니다. 기존 작업 창이라면 새로고침하세요.'],
  tabInitFailed:['油猴标签页信息读取或保存失败。请刷新原工作页重试。','Could not read or save tab information. Refresh the original worker to retry.','탭 정보를 읽거나 저장하지 못했습니다. 기존 작업 창을 새로고침하세요.'],
  initFailed:['队列面板初始化失败，请在原管理页查看运行诊断。','Panel failed to load. Check diagnostics on the original queue tab.','패널 초기화 실패. 기존 관리 탭에서 실행 진단을 확인하세요.'],
  checkWorker:['请核对平台进度，关闭旧工作页并强制重置后重试。','Check progress, close the previous worker and use Force reset before restarting.','진도를 확인하고 이전 작업 창을 닫은 후 강제 초기화하세요.'],
  mediaPaused:['已暂停，原因待确认。请在播放器中恢复播放。','Paused. Cause unknown. Resume in the player.','일시 정지됨. 원인을 확인할 수 없습니다. 플레이어에서 다시 재생하세요.'],
  mediaResumed:['已恢复播放。','Playback resumed.','재생을 재개했습니다.'],
  mediaBuffering:['正在缓冲','Buffering','버퍼링 중'],
  'theme.label':['外观','Appearance','테마'],
  'theme.system':['跟随系统','System','시스템 설정'],
  'theme.light':['浅色','Light','라이트'],
  'theme.dark':['深色','Dark','다크'],
  'wake.label':['队列运行时保持屏幕常亮','Keep screen awake while the queue runs','대기열 실행 중 화면 켜짐 유지'],
  'wake.hint':['请让本轮管理页或播放页保持可见。系统仍可能休眠。','Keep the original queue tab or the player tab visible. The computer may still sleep.','이번 대기열을 시작한 탭이나 재생 탭이 화면에 보이도록 하세요. 컴퓨터는 절전 모드로 전환될 수 있습니다.'],
  'wake.off':['已关闭','Off','꺼짐'],
  'wake.idle':['当前页未申请','Inactive in this tab','이 탭에서 요청하지 않음'],
  'wake.hidden':['当前页不可见，未启用常亮','Inactive while this tab is hidden','탭이 숨겨져 작동하지 않음'],
  'wake.requesting':['当前页正在申请常亮','Requesting a wake lock for this tab','이 탭에서 화면 켜짐 유지 요청 중'],
  'wake.held':['当前页已获得唤醒锁','Wake lock active in this tab','이 탭에서 화면 켜짐 유지 중'],
  'wake.unavailable':['当前页不支持常亮','Wake lock unavailable in this tab','이 탭에서 지원되지 않음'],
  'wake.denied':['当前页的常亮请求未获批准','Wake lock request denied for this tab','이 탭의 화면 켜짐 유지 요청이 거부됨'],
  'wake.released':['当前页的唤醒锁已释放','Wake lock released in this tab','이 탭의 화면 켜짐 유지 해제됨'],
  noCheck:['课时完成勾尚未确认','Lesson checkmark not confirmed','차시 완료 표시 미확인'],
  'unattended.label':['无人看守时优先继续','Keep going when unattended','자리 비움 중에도 계속 진행'],
  'unattended.hint':['开始前可更改。普通打开提示 30 秒未确认时先播其他视频。建议同时勾选本轮自动确认。','Set before starting. If a routine prompt goes unanswered for 30 seconds, other videos play first. Consider enabling automatic confirmation for this run too.','시작 전에 설정하세요. 일반 재생 확인에 30초간 응답이 없으면 다른 영상부터 재생합니다. 이번 실행의 자동 확인도 함께 켜는 것이 좋습니다.'],
  consent:['自动确认工作页弹窗（仅本轮）','Auto-confirm worker dialogs this run','이번 작업 창에서만 자동 확인'],
  warning:['本轮工作页的普通课程确认框会自动选择确定。请确认你接受这些操作。安全验证和浏览器权限仍需手动处理。','Confirm ordinary course actions in this worker for this run? Security and permission prompts remain manual.','이번 작업 창의 일반 강의 확인을 자동 승인할까요? 보안 및 권한 요청은 직접 처리하세요.'],
  accepted:['已自动确认','Automatically confirmed','자동 확인됨'],
  manual:['等待人工确认','Waiting for your confirmation','사용자 확인 대기'],
  'prompt.device':['其他设备或浏览器正在观看','Playback on another device or browser','다른 기기 또는 브라우저에서 재생 중'],
  'prompt.routine':['课程确认','Course prompt','강의 확인'],
  'prompt.expired':['已过出勤期','Attendance period ended','출석 인정 기간 만료'],
  'prompt.sensitive':['账号或权限提示','Account or permission prompt','계정 또는 권한 확인'],
  'prompt.unknown':['未识别的提示','Unrecognized prompt','미확인 안내'],
  expiredPrompt:['平台提示已过出勤期，已跳过该课时。','Skipped this lesson because its attendance period ended.','출석 인정 기간이 지난 차시를 건너뛰었습니다.'],
  promptPending:['打开视频时未收到确认，已保留当前进度。','No confirmation received. The queue is waiting at this video.','영상 열기 확인을 받지 못해 현재 영상에서 대기 중입니다.'],
  promptWorker:['请重新打开本节，并亲自处理平台提示。','Reopen this video and respond to the site prompt.','영상을 다시 열고 안내를 직접 확인하세요.'],
  promptManager:['请切回原工作页，点“重新打开本节”处理平台提示。','Switch to the original worker tab and click “Reopen video” to review the site prompt.','기존 작업 탭에서 “영상 다시 열기”를 누르고 안내를 확인하세요.'],
  promptDeviceNote:['手动同意切换设备可能断开另一台设备。','Approving a switch manually may disconnect the other device.','기기 전환에 직접 동의하면 다른 기기의 연결이 끊길 수 있습니다.'],
  promptRetryAt:['将在本地时间 {time} 重试打开本节，不会断开其他设备。','The queue will retry at {time} local time without disconnecting the other device.','현지 시각 {time}에 다른 기기의 연결을 끊지 않고 이 영상을 다시 엽니다.'],
  promptDeferAt:['若到本地时间 {time} 仍未确认，将暂缓本节，先播其他视频。','If there is no confirmation by {time} local time, the queue will set this video aside and play others first.','현지 시각 {time}까지 응답이 없으면 이 영상을 보류하고 다른 영상부터 재생합니다.'],
  promptEarlyWorker:['也可点“重新打开本节”立即处理。','To handle it now, click “Reopen video”.','지금 처리하려면 “영상 다시 열기”를 누르세요.'],
  promptEarlyManager:['也可切回原工作页，点“重新打开本节”立即处理。','To handle it now, click “Reopen video” in the original worker tab.','지금 처리하려면 기존 작업 탭에서 “영상 다시 열기”를 누르세요.'],
  deferPrompt:['普通打开确认未获授权，将先处理其他视频。','Routine playback confirmation was not authorized. Other videos will play first.','일반 재생 확인 권한이 없어 다른 영상부터 재생합니다.'],
  deferTimeout:['未能打开视频，先处理其他视频。','Could not open this video. Other videos will play first.','영상을 열 수 없어 다른 영상부터 재생합니다.'],
  openSkipped:['补试后仍无法打开，已跳过。','Skipped this video after the retry failed.','다시 시도해도 열리지 않아 이 영상을 건너뛰었습니다.'],
  openNotRetried:['本轮未能补试，请核对平台进度。','Could not retry this video during this run. Check your progress in e-Class.','이번 실행에서 다시 시도하지 못했습니다. e-Class에서 진도를 확인하세요.'],
  deviceRetry:['其他设备正在观看，稍后重试打开本节，不会断开其他设备。','Another device is playing the video. The queue will retry later without disconnecting it.','다른 기기에서 시청 중입니다. 연결을 끊지 않고 잠시 후 이 영상을 다시 엽니다.'],
  deviceHold:['其他设备仍在观看，请人工处理。','Another device is still playing the video. Please review the prompt.','다른 기기에서 계속 시청 중입니다. 안내를 직접 확인하세요.'],
  retryAutomatic:['正在重试打开本节','Retrying this video','영상 다시 여는 중'],
  retryUnattended:['补试暂缓的视频','Retrying a deferred video','보류한 영상 다시 시도 중'],
  waitingRetry:['等待重试','Waiting to retry','재시도 대기 중'],
  waitingDefer:['即将暂缓','Deferral scheduled','보류 예정'],
  retryOpen:['重新打开本节','Reopen video','영상 다시 열기'],
  retryChanged:['无法核对当前视频。请在原工作页核对课程和进度，必要时停止后重新读取。','Cannot verify the current video. Check the original tab and progress, then stop and scan again if needed.','현재 영상을 확인할 수 없습니다. 기존 탭에서 강좌와 진도를 확인하고 필요하면 중지 후 다시 읽으세요.'],
  pendingLabel:['等待确认','Awaiting confirmation','확인 대기 중'],
  notConfirmed:['未收到确认，队列已停止。','No confirmation received. Queue stopped.','확인을 받지 못해 대기열을 중지했습니다.'],
  resume:['已处理提示，正在检查页面','Checking page after dialog','확인 후 페이지 확인 중'],
  leaving:['已发起结束，等待离开播放页','Exit requested. Waiting to leave the player.','종료 요청 후 이동 대기'],
  stuck:['未离开播放页，已停止重试，保存未确认','Still in player. Retries stopped. Save unconfirmed.','재생 화면 종료 실패. 재시도 중단, 저장 미확인'],
  pending:['待核验','Pending verification','확인 대기'],
  done:['平台确认完成','Confirmed complete','완료 확인'],
  incomplete:['平台仍显示未完成','Still incomplete','미완료'],
  unknown:['未核验／读不到','Unverified or unreadable','확인 불가'],
  skipped:['已跳过','Skipped','건너뜀'],
  deferred:['暂缓待补试','Deferred for retry','재시도 예정'],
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
