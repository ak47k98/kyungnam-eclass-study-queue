# 庆南 e-Class 学习队列 · Kyungnam e-Class Study Queue

[中文](#中文) · [English](#english) · [한국어](#한국어)

在庆南大学 e-Class 中按视频完成勾筛选未完成的课时。可以只播放当前课程，也可以先扫描全部正规课程，优先播放最早截止的课时。

## 中文

[初次安装](#安装油猴并授权) · [已经装好，直接开始](#选范围并开始) · [更新旧版](#从-github-更新) · [排查问题](#遇到问题时)

### 安装油猴并授权

**第 1 步 · 安装浏览器扩展。** 用平时登录 e-Class 的浏览器打开 [Edge 扩展商店](https://microsoftedge.microsoft.com/addons/detail/iikmkjmpaadaobahmlepeloendndfphd) 或 [Chrome 应用商店](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)，点 **获取** 或 **添加至 Chrome**，确认添加 Tampermonkey（油猴）。已经装过的可以直接检查权限。

> [!IMPORTANT]
> **第 2 步 · 必须给油猴运行用户脚本的权限。**
>
> 打开浏览器右上角 **扩展**（拼图图标）→ 右键 **Tampermonkey** 或点旁边的 **…** → **管理扩展** → 开启 **允许用户脚本（Allow User Scripts）**。同时确认油猴已启用。
>
> 找不到这个开关时，在地址栏输入 `edge://extensions` 或 `chrome://extensions`，按回车，在扩展管理页开启 **开发人员模式**。改完后刷新已打开的 e-Class 页面。[油猴官方权限说明](https://www.tampermonkey.net/faq.php?ext=iikm&q=Q209)

### 安装脚本并确认入口

1. 点 **[安装最新版学习队列（.user.js）](https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js)**。油猴打开安装页后，确认脚本名称和匹配范围 `https://cyber.kyungnam.ac.kr/ilos/*`，点 **安装**。已有同名脚本时选 **更新**，保留一份启用的脚本即可。
2. 打开 [庆南大学 e-Class 门户首页](https://cyber.kyungnam.ac.kr/ilos/main/main_form.acl) 并登录。如果页面已打开，按 **F5** 刷新。
3. 点网页右下角 **学习队列**。看到面板顶部的 **Tampermonkey · v…** 版本号、**运行范围** 和 **开始队列**，就可以使用了。

<details>
<summary>点了安装链接，只下载了文件或看到代码怎么办？</summary>

- **下载了文件**　点浏览器工具栏的油猴图标 → **管理面板** → **实用工具（Utilities）** → 找到从文件导入的选项 → 选择 `kyungnam-study-queue.user.js` → 确认安装。`.meta.js` 只有版本信息。
- **看到整页代码**　按 `Ctrl+A`、`Ctrl+C` 复制全部代码。点油猴图标 → **添加新脚本** → 在编辑器内按 `Ctrl+A` 选中模板 → `Ctrl+V` 覆盖 → `Ctrl+S` 保存。若已经安装，在 **已安装脚本** 里打开原脚本的 **编辑器** 覆盖即可。
- 导入或粘贴后，到 **已安装脚本** 检查启用开关，再按下方的 [更新步骤](#从-github-更新) 核对更新地址。

</details>

![面板左侧是使用说明，中间选择范围和倍速，右侧依次是读取、开始、停止和重置](docs/images/panel-zh.jpg)

### 选范围并开始

第一次建议用 **1×**。先在 e-Class 选对起点，再打开 **学习队列**。

| 你想做什么 | 从哪里开始 | 在面板里按顺序点 | 接下来会看到什么 |
| --- | --- | --- | --- |
| 只播一门课 | 在门户点进目标课程，等到各周课时列表出现 | **仅当前课程** → **开始队列** | 新标签页按课时列表顺序播放未完成的视频 |
| 跨课程优先播快到期的课时 | 显示多门课程卡片的门户首页，也可从课程首页开始 | **全局课程** → **开始队列** | 先扫描全部正规课程，再自动从最早截止的课时开始。展开 **全局播放顺序** 看余下安排 |
| 先看列表，暂时不播 | 选上面任一起点 | 选对应的 **运行范围** → **读取所选范围** | 只预览。全局读取结束后展开 **全局预览**。准备播放时再点 **开始队列**，会重新读取 |

**可以直接点“开始队列”。** 下方课程卡片只切换查看的列表。想改成只播某门课，点右上角 **关闭 ×** 收起面板，进入目标课程首页后重新打开面板，选 **仅当前课程**。

**找不到按钮时**，点左侧 **使用说明**（窄窗口在左上角）。试着点说明里的 **开始队列 ↗**，面板只会标出按钮。点 **返回刚才的说明** 回到原步骤，点面板里真正的 **开始队列** 才会运行。

<details>
<summary>看图找按钮 · 使用说明与“开始队列”定位演示</summary>

**在说明页选路线。** 宽屏左右并排，窄屏上下排列。

![使用说明中的单门课、全局课程和预览操作](docs/images/guide-zh.jpg)

**回到面板看高亮。** 图中的“开始队列”已经标出，队列尚未运行。

![金色边框标出开始队列，下方可返回刚才的说明](docs/images/locate-zh.jpg)

</details>

### 播放中怎么操作

1. **看进度**　新标签页负责播放，原标签页的 **运行记录** 显示进度。保留这两个标签页，避免在其他标签页切换 e-Class 课程，以免平台切换当前课程。**关闭 ×** 只收起面板，点右下角悬浮按钮可重新打开。
2. **暂停或继续**　在播放器点暂停。默认 60 秒后尝试续播，最多 3 次。主动暂停也会倒计时。想继续暂停，在原面板或工作页点 **保持暂停**。之后回播放器点 **▶ 播放**。
3. **提前结束**　回原面板点一次 **停止并保存**。等 **运行记录** 显示结果再关页。正常跑完会自动结束。若提示保存未确认或时长未增加，回 e-Class 刷新原课时，核对平台累计时长和完成勾。

<details>
<summary>怎样看全局顺序、未完成数量和核验结果？</summary>

- 全局范围只含门户的正规课程。按韩国时间逐节比较。例如 A 课两节周一、周五截止，B 课一节周三截止，就按 A → B → A 播放。同时截止按门户和课时列表的原顺序，时间未知排最后。切课后会重新核对目标列表。
- “未完成”包含可能无法加入队列的课时。已完成、已过期、暂未开放或完成状态未知的课时不会播放。若只剩过期项，记录会列出已跳过的数量。
- 展开 **运行记录** 下方的结果看每个视频。**待核验** 通常在下一视频结束后或切课前复查。看到 **部分未完成**，先看原因，再到目标课程首页刷新，点 **仅当前课程** → **读取所选范围**。整节课是否完成以平台视频列表的完成勾为准。

</details>

<details>
<summary>开始前可以改哪些设置？</summary>

- **期望播放速度**　拖动滑块选 1–16×，播放后看 **实际播放速度**。默认静音。播放器可能限制倍速，倍速也不保证缩短平台要求的学习时长。媒体加载失败时页面可能继续等待，请以平台记录为准。
- **暂停后自动续播**　默认开启。开始前可以取消勾选，或用 **等待** 和 **最多尝试** 调整为 15、30、60、120 或 300 秒，最多 1–3 次。
- **无人看守时优先继续**　默认开启。列表暂时为空时等待 20 秒。普通打开提示 30 秒没有回应会先处理其他视频，仍可学习且未完成的项目最多补试一次。
- **自动确认工作页弹窗（仅本轮）**　默认关闭。需要时勾选，阅读提示后确认。只适用于这轮工作页上能识别的普通课程提示。登录、身份验证、设备切换和未知提示由你处理。
- **队列运行时保持屏幕常亮**　默认开启。让原标签页或工作页至少一页可见，查看 **当前页已获得唤醒锁**。最小化、合盖或系统省电仍可能导致休眠。常亮会增加耗电，脚本不会更改系统电源设置。[浏览器唤醒锁说明](https://developer.mozilla.org/zh-CN/docs/Web/API/Screen_Wake_Lock_API)
- **语言和外观**　面板顶部选 **中文 / English / 한국어**，右侧 **外观** 可选跟随系统、浅色或深色。中文或英文界面读取后点 **翻译课程与小节**，点 **显示原名** 还原。内置词表和浏览器翻译无法处理的标题保留韩文，无需另装服务。

</details>

### 从 GitHub 更新

1. 点油猴图标 → **管理面板** → **已安装脚本** → 点学习队列的名称 → **设置** → **更新**。
2. 勾选 **检查更新**。如果 **更新 URL** 为空、指向 `127.0.0.1` 或固定版本，想跟随 GitHub 最新版时粘贴下面整行，点 **保存**。地址已相同就保留。

```text
https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js
```

3. 点 **检查用户脚本的更新**，按提示更新。等正在运行的队列结束后按 **F5** 刷新 e-Class，在面板顶部核对版本。

此地址跟随 `main`，普通用户无需本地服务。油猴按自己的周期检查，缓存也可能造成延迟。只有脚本版本升高才会提示新版本。

### 遇到问题时

| 当前情况 | 按什么、检查什么 |
| --- | --- |
| 右下角没有按钮 | 确认登录的是上面的 e-Class 地址，检查油猴权限、脚本启用状态及网站访问权限，按 **F5**。也可点油猴图标 → **打开 e-Class 学习队列**。 |
| 不能开始，或选择了错误课程 | 先看 **运行记录**。扫描或播放时范围和开始按钮会锁定。等本轮结束后，从门户或课程首页重新选择，别从播放器页面启动。 |
| 显示等待确认或需要处理 | 回工作页，有 **重新打开本节** 就点它并阅读提示。浏览器拦截播放时在原播放器点 **▶**。设备冲突会依次等待 1、3、5 分钟重试，是否切换设备由你决定。 |
| 翻页后卡住 | 保留原工作页，展开 **运行诊断（最近 50 条）**。`tab-recovered` 表示已重新识别工作页。若提示需手动结束，在原播放器点平台的 **출석(종료)** 并核对进度。 |
| 停止后仍无响应 | 先点一次 **停止并保存**，处理工作页提示，等待约一分钟。仍卡住时先核对平台记录，再使用 **强制重置**。这会放弃尚未完成的保存。确认旧工作页已关闭再重新读取。 |

本项目是非官方工具，仅供本人账号按学校规定使用。设置、课程列表、翻译缓存和运行记录保存在浏览器本地。播放和保存使用学校原页面，最终出勤与完成情况由平台判定。脚本不代做测验或作业。

[返回中文说明](#中文) · [构建与测试](#development)

---

## English

[Install](#install-tampermonkey-and-grant-permission) · [Start playing](#choose-what-to-play) · [Update](#update-from-github) · [Troubleshooting](#troubleshooting)

The queue plays unfinished video lessons on Kyungnam University e-Class. Choose one course or play the earliest deadlines across regular courses.

### Install Tampermonkey and grant permission

**Step 1 · Install the extension.** In the browser you use for e-Class, get Tampermonkey from [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/iikmkjmpaadaobahmlepeloendndfphd) or the [Chrome Web Store](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo). Select **Get** or **Add to Chrome**, then confirm. If already installed, check the permission.

> [!IMPORTANT]
> **Step 2 · Allow Tampermonkey to run user scripts.**
>
> Open **Extensions** (the puzzle icon) → right-click **Tampermonkey** or select **…** → **Manage extension**. Enable the extension and turn on **Allow User Scripts**.
>
> If the switch is missing, enter `edge://extensions` or `chrome://extensions` in the address bar, press Enter and enable **Developer mode** on the extensions page. Refresh any open e-Class page. [Tampermonkey permission guide](https://www.tampermonkey.net/faq.php?ext=iikm&q=Q209)

### Install the script and find the panel

1. Select **[Install the latest study queue (.user.js)](https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js)**. Check the script name and the match pattern `https://cyber.kyungnam.ac.kr/ilos/*` in Tampermonkey. Select **Install** or **Update**. Keep only one copy enabled.
2. Sign in to the [Kyungnam e-Class portal](https://cyber.kyungnam.ac.kr/ilos/main/main_form.acl). If it was already open, press **F5**.
3. The first screen is in Chinese. Select **学习队列** at the bottom right, then **English** near the top of the panel. Look for the version beside **Tampermonkey**, the **Scope** selector and **Start queue**. Your language choice is saved.

<details>
<summary>The link downloaded a file or displayed code</summary>

- **File downloaded** — Select the Tampermonkey icon → **Dashboard** → **Utilities** → **Import from file**. Choose `kyungnam-study-queue.user.js` and confirm. The `.meta.js` file contains only metadata.
- **Source code displayed** — Press `Ctrl+A`, then `Ctrl+C`. In Tampermonkey select **Create a new script**, press `Ctrl+A` in the editor to select the template, paste with `Ctrl+V` and save with `Ctrl+S`. If you already have a copy, open its **Editor** under **Installed userscripts** instead.
- Check that the script is enabled under **Installed userscripts**, then check the [update URL](#update-from-github).

</details>

![How to use is on the left. Scope and speed are in the middle. Scan, start, stop and reset are on the right.](docs/images/panel-en.jpg)

### Choose what to play

Start with **1×**. Open the right e-Class page first, then select **Learning Queue**.

| Goal | Start here | Select in order | What happens |
| --- | --- | --- | --- |
| One course | Open the course on the portal and wait for the weekly lesson list | **Current course only** → **Start queue** | A new tab plays unfinished videos in lesson order |
| Earliest deadlines across courses | Open the portal with course cards or a course home page | **All courses** → **Start queue** | The worker tab scans regular courses and starts with the earliest deadline. Expand **Global order** to see what comes next |
| Preview without playing | Either starting page | Pick a **Scope** → **Scan selected scope** | For all courses, expand **Preview** after scanning. Select **Start queue** when ready to read the lists again and play |

**You can go straight to Start queue.** Course cards only change the preview. To switch to one course, select **Close ×**, open that course in e-Class, reopen the panel and select **Current course only**.

**Need help finding a button?** Select **How to use** on the left, or at the top left on a narrow screen. Select **Start queue ↗** in the guide to highlight the button. Choose **Back to this step** to keep reading. The queue starts only when you press the actual **Start queue** button.

<details>
<summary>See the two routes and the preview controls in How to use</summary>

![How to use shows the one-course and deadline-based routes side by side](docs/images/guide-en.jpg)

</details>

### During playback

1. **Check progress** in **Run log** on the original tab. The new tab plays the videos. Keep both open and avoid switching e-Class courses in other tabs so the active course stays consistent. **Close ×** hides the panel. Use the floating button to reopen it.
2. **Pause** in the player. Auto-resume waits 60 seconds by default and tries up to 3 times, even after an intentional pause. Select **Stay paused** in either tab during the countdown. Press **▶ Play** in the player to continue.
3. **Finish early** by selecting **Stop & save** once on the original tab. Wait for the result in **Run log** before closing the tab. The queue ends automatically when finished. If the save is unconfirmed or time did not increase, refresh the lesson in e-Class and check its recorded time and checkmark.

<details>
<summary>Deadlines, unfinished counts and verification</summary>

- Only regular courses on the portal are scanned. Deadlines use Korean time. If A has lessons due Monday and Friday and B has one due Wednesday, the queue plays A → B → A. Ties follow portal and lesson order. Unknown deadlines come last. Switching courses triggers a fresh list check.
- Unfinished counts can include lessons that cannot play. Completed, expired, unavailable and unverified lessons are excluded from playback. When only expired lessons remain, the log reports them as skipped.
- Expand the results under **Run log**. **Pending verification** usually means a recheck after the next video ends or before a course change. For **Partly done**, read the reasons, refresh the course home page and select **Current course only** → **Scan selected scope**. The e-Class checkmark determines lesson completion.

</details>

<details>
<summary>Settings before you start</summary>

- **Target playback speed** — Use the 1–16× slider and check **Actual speed** after starting. Playback starts muted. Player limits may apply and higher speeds may not reduce required study time. The tab may wait after a media failure. Check e-Class for the recorded time.
- **Auto-resume after a pause** — On by default. Turn it off before starting, or set **Wait** to 15, 30, 60, 120 or 300 seconds and **Max attempts** to 1–3.
- **Keep going when unattended** — On by default. Empty lists get 20 seconds to load. After 30 seconds without an answer to a routine opening prompt, the queue moves on. Eligible unfinished items may get one more attempt.
- **Auto-confirm worker dialogs this run** — Off by default. Check the box and confirm the prompt for each run if wanted. Only recognized routine course prompts qualify. Handle sign-in, identity checks, device switches and unfamiliar prompts yourself.
- **Keep screen awake while the queue runs** — On by default. Keep either tab visible and check for **Wake lock active in this tab**. Minimizing, closing the lid or power policies can still cause sleep. This can increase battery use without changing system settings. [Screen Wake Lock API](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)
- **Language and appearance** — Select **中文 / English / 한국어** or choose **System**, **Light** or **Dark** under **Appearance**. After a scan in Chinese or English, select **Translate courses and lessons**, then **Show originals** to revert. Titles stay in Korean when the glossary and browser translator cannot translate them. No separate service is required.

</details>

### Update from GitHub

1. Select the Tampermonkey icon → **Dashboard** → **Installed userscripts** → the study queue script → **Settings** → **Updates**.
2. Enable **Check for updates**. To follow the latest GitHub version, replace a blank **Update URL**, a `127.0.0.1` address or a fixed release URL with the full line below. Select **Save**. Keep the address if it already matches.

```text
https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js
```

3. Select **Check for userscript updates** and confirm any update. When the current run has finished, press **F5** on e-Class and check the panel version.

This URL tracks `main`. No local server is needed. Tampermonkey checks periodically and caches may delay delivery. Only a higher script version triggers an update.

### Troubleshooting

| Symptom | What to do |
| --- | --- |
| No floating button | Check the e-Class address, Tampermonkey permission, script toggle and site access. Press **F5**. Try the Tampermonkey menu → **Open e-Class Learning Queue** (initially **打开 e-Class 学习队列**). |
| Cannot start or wrong course | Check **Run log**. Scope and start controls are locked while scanning or playing. Start the next run from the portal or course home page after leaving the player. |
| Awaiting confirmation or needs attention | Return to the worker tab. Select **Reopen video** if available and read the prompt. Press **▶** if autoplay was blocked. Device conflicts trigger waits of 1, 3 and 5 minutes. You choose whether to switch devices. |
| Stuck after a page change | Keep the worker tab open and expand **Run diagnostics (last 50 events)**. `tab-recovered` means the worker was recognized again. If asked to finish manually, use **출석(종료)** on e-Class and verify progress. |
| Still stuck after stopping | Select **Stop & save** once, handle prompts and wait about a minute. If still stuck, check e-Class progress before using **Force reset**. This abandons any pending save. Check that the previous worker is closed before scanning again. |

This unofficial tool is for your own account, subject to university rules. Settings, course lists, title translations and logs stay in local browser storage. Playback and saving use the e-Class page. The platform determines attendance and completion. The script does not complete quizzes or assignments.

[Back to English](#english) · [Build and test](#development)

---

## 한국어

[처음 설치](#tampermonkey-설치와-권한-설정) · [바로 시작](#재생-범위-선택과-시작) · [업데이트](#github에서-업데이트) · [문제 해결](#문제-해결)

경남대학교 e-Class 영상 목록에서 완료 표시가 없는 차시를 찾아 재생합니다. 강좌 하나를 고르거나 정규 강좌 전체에서 마감이 가장 가까운 차시부터 볼 수 있습니다.

### Tampermonkey 설치와 권한 설정

**1단계 · 확장 프로그램 설치.** 평소 e-Class에 로그인하는 브라우저에서 [Edge 추가 기능](https://microsoftedge.microsoft.com/addons/detail/iikmkjmpaadaobahmlepeloendndfphd) 또는 [Chrome 웹 스토어](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)를 여세요. **받기** 또는 **Chrome에 추가**를 누르고 Tampermonkey 설치를 확인하세요. 이미 설치했다면 권한을 확인하세요.

> [!IMPORTANT]
> **2단계 · Tampermonkey에 사용자 스크립트 실행 권한을 주세요.**
>
> 브라우저 오른쪽 위 **확장 프로그램**(퍼즐 아이콘) → **Tampermonkey** 아이콘 우클릭 또는 **…** → **확장 프로그램 관리**로 이동하세요. 확장 프로그램이 켜져 있는지 확인하고 **사용자 스크립트 허용(Allow User Scripts)** 을 켜세요.
>
> 스위치가 없으면 주소창에 `edge://extensions` 또는 `chrome://extensions`를 입력하고 Enter를 누르세요. 확장 프로그램 관리 화면에서 **개발자 모드**를 켠 뒤 열려 있던 e-Class 페이지를 새로고침하세요. [Tampermonkey 공식 권한 안내](https://www.tampermonkey.net/faq.php?ext=iikm&q=Q209)

### 스크립트 설치와 첫 실행

1. **[최신 학습 대기열 설치(.user.js)](https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js)** 를 누르세요. Tampermonkey 설치 화면에서 스크립트 이름과 적용 주소 `https://cyber.kyungnam.ac.kr/ilos/*`를 확인하고 **설치**를 누르세요. 기존 버전이 있으면 **업데이트**를 선택하고 한 개만 켜 두세요.
2. [경남대학교 e-Class 포털 홈](https://cyber.kyungnam.ac.kr/ilos/main/main_form.acl)에 로그인하세요. 이미 열려 있었다면 **F5**를 누르세요.
3. 처음에는 중국어로 표시됩니다. 오른쪽 아래 **学习队列** 버튼을 누르고 패널 상단의 **한국어**를 선택하세요. **Tampermonkey** 옆의 버전과 **실행 범위**, **대기열 시작** 버튼이 보이면 준비가 끝났습니다. 선택한 언어는 저장됩니다.

<details>
<summary>설치 링크를 눌렀는데 파일이 내려받아지거나 코드만 보여요</summary>

- **파일을 받은 경우**　Tampermonkey 아이콘 → **관리 패널** → **유틸리티(Utilities)** → 파일 가져오기를 선택하세요. `kyungnam-study-queue.user.js`를 열고 설치를 확인하세요. `.meta.js`에는 버전 등 기본 정보만 있습니다.
- **코드가 보이는 경우**　`Ctrl+A`, `Ctrl+C`로 전체를 복사하세요. Tampermonkey에서 **새 스크립트 만들기**를 누르고 편집기에서 `Ctrl+A`로 기본 내용을 선택한 뒤 `Ctrl+V`로 붙여 넣고 `Ctrl+S`로 저장하세요. 이미 설치했다면 **설치된 사용자 스크립트**에서 해당 스크립트의 **편집기**를 여세요.
- 스크립트를 켜고 [업데이트 주소](#github에서-업데이트)도 확인하세요.

</details>

![왼쪽에는 사용 안내, 가운데에는 실행 범위와 배속, 오른쪽에는 읽기, 시작, 중지 및 저장, 초기화 버튼이 있습니다](docs/images/panel-ko.jpg)

### 재생 범위 선택과 시작

처음에는 **1배속**을 권장합니다. 먼저 e-Class에서 원하는 페이지로 이동한 뒤 **학습 대기열**을 여세요.

| 목표 | 시작할 페이지 | 누르는 순서 | 실행 결과 |
| --- | --- | --- | --- |
| 강좌 하나만 재생 | 포털에서 원하는 강좌를 눌러 주차별 차시 목록이 보이는 강좌 홈으로 이동 | **현재 강좌만** → **대기열 시작** | 새 탭에서 목록 순서대로 미완료 영상을 재생합니다 |
| 여러 강좌를 마감순으로 재생 | 강좌 카드가 보이는 포털 홈 또는 강좌 홈 | **전체 강좌** → **대기열 시작** | 정규 강좌를 모두 읽고 마감이 가장 빠른 차시부터 재생합니다. **전체 재생 순서**를 펼쳐 다음 차시를 확인하세요 |
| 목록만 미리 확인 | 위의 두 페이지 중 한 곳 | **실행 범위** 선택 → **선택 범위 읽기** | 전체 강좌를 읽은 뒤 **전체 미리 보기**를 펼치세요. 나중에 **대기열 시작**을 누르면 목록을 다시 읽고 재생합니다 |

**바로 ‘대기열 시작’을 눌러도 됩니다.** 아래의 강좌 카드를 눌러도 미리 보기만 바뀝니다. 특정 강좌만 재생하려면 **닫기 ×** 를 누르고 e-Class에서 해당 강좌 홈으로 이동한 뒤 패널을 다시 열고 **현재 강좌만**을 선택하세요.

**버튼을 찾기 어려울 때** 왼쪽의 **사용 안내**를 누르세요. 좁은 창에서는 왼쪽 위에 있습니다. 안내의 **대기열 시작 ↗** 을 누르면 실제 버튼의 위치가 표시됩니다. **보던 안내로 돌아가기**를 누르면 이전 단계로 돌아갑니다. 실제 **대기열 시작** 버튼을 눌러야 실행됩니다.

<details>
<summary>사용 안내에서 강좌 하나만 재생, 전체 강좌 마감순 재생 및 미리 보기 화면 확인</summary>

![사용 안내에서 두 가지 재생 방식과 미리 보기 버튼 위치를 확인합니다](docs/images/guide-ko.jpg)

</details>

### 재생 중 조작

1. **진도 확인**　새 탭에서 영상이 재생됩니다. 원래 탭의 **실행 기록**에서 진행 상황을 확인하세요. 두 탭을 열어 두고 다른 탭에서 e-Class 강좌를 바꾸지 마세요. **닫기 ×** 는 패널만 닫습니다. 오른쪽 아래 버튼을 누르면 다시 열립니다.
2. **일시 정지와 재개**　플레이어에서 직접 멈춰도 기본 60초 후 자동 재개를 최대 3번 시도합니다. 계속 멈추려면 카운트다운 중 원래 탭이나 작업 탭에서 **일시 정지 유지**를 누르세요. 다시 보려면 플레이어에서 **▶ 재생**을 누르세요.
3. **일찍 끝내기**　원래 탭에서 **중지 및 저장**을 한 번 누르고 **실행 기록**에 결과가 뜬 뒤 탭을 닫으세요. 대기열을 모두 처리하면 자동으로 종료됩니다. 저장 여부가 불분명하거나 시간이 늘지 않았다면 e-Class에서 원래 차시를 새로고침하고 누적 시간과 완료 표시를 확인하세요.

<details>
<summary>마감 순서와 미완료 수, 확인 결과 읽기</summary>

- 포털의 정규 강좌만 포함합니다. 한국 시간 기준으로 A 강좌 마감이 월·금요일이고 B 강좌 마감이 수요일이면 A → B → A 순서입니다. 마감이 같으면 포털과 차시 목록의 원래 순서를 따릅니다. 마감이 불분명한 차시는 마지막에 재생합니다. 강좌 전환 후 목록을 다시 확인합니다.
- 미완료 수에는 아직 재생할 수 없는 차시도 포함될 수 있습니다. 완료, 만료, 미개방 또는 완료 여부를 알 수 없는 차시는 재생하지 않습니다. 만료된 차시만 남으면 건너뛴 수를 기록합니다.
- **실행 기록** 아래의 결과를 펼치세요. **확인 대기** 항목은 보통 다음 영상 종료 후나 강좌 전환 전에 다시 확인합니다. **일부 미완료**가 남으면 사유를 확인하고 강좌 홈을 새로고침한 뒤 **현재 강좌만** → **선택 범위 읽기**를 누르세요. 차시 완료 기준은 e-Class 영상 목록의 완료 표시입니다.

</details>

<details>
<summary>시작 전 설정</summary>

- **목표 재생 속도**　슬라이더에서 1~16배를 선택하고 시작 후 **실제 재생 속도**를 확인하세요. 기본은 음소거입니다. 플레이어가 배속을 제한할 수 있고 배속을 높여도 출석 인정 시간이 줄어들지 않을 수 있습니다. 영상 로딩이 실패하면 페이지에서 대기할 수 있으니 플랫폼 기록을 확인하세요.
- **일시 정지 후 자동 재개**　기본으로 켜져 있습니다. 시작 전에 끄거나 **대기 시간**을 15, 30, 60, 120, 300초 중에서 고르고 **최대 시도 횟수**를 1~3회로 설정하세요.
- **자리 비움 중에도 계속 진행**　기본으로 켜져 있습니다. 빈 목록은 20초 기다립니다. 일반 재생 확인창에 30초간 응답이 없으면 다른 영상부터 진행합니다. 수강 가능한 미완료 영상은 한 번 더 시도할 수 있습니다.
- **이번 작업 창에서만 자동 확인**　기본으로 꺼져 있습니다. 필요하면 실행할 때마다 체크하고 안내를 읽은 뒤 확인하세요. 인식된 일반 강좌 안내만 처리합니다. 로그인, 본인 인증, 기기 전환과 알 수 없는 안내는 직접 처리하세요.
- **대기열 실행 중 화면 켜짐 유지**　기본으로 켜져 있습니다. 원래 탭이나 작업 탭 중 하나를 화면에 띄우고 **이 탭에서 화면 켜짐 유지 중** 표시를 확인하세요. 창 최소화, 노트북 덮개 닫기 또는 절전 정책으로 컴퓨터가 절전 모드로 전환될 수 있습니다. 배터리 사용량이 늘 수 있으며 시스템 설정은 바꾸지 않습니다. [화면 켜짐 유지 조건](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)
- **언어와 테마**　상단에서 **中文 / English / 한국어**를 선택하세요. **테마**에서 시스템 설정, 라이트, 다크를 고를 수 있습니다. 중국어 또는 영어로 전환해 목록을 읽은 다음 **翻译课程与小节 / Translate courses and lessons**를 누르세요. **显示原名 / Show originals**로 되돌릴 수 있습니다. 내장 용어집과 브라우저 번역기가 처리할 수 없는 제목은 한국어로 유지됩니다. 별도 서비스는 필요 없습니다.

</details>

### GitHub에서 업데이트

1. Tampermonkey 아이콘 → **관리 패널** → **설치된 사용자 스크립트** → 학습 대기열 스크립트 이름 → **설정** → **업데이트**로 이동하세요.
2. **업데이트 확인**을 켜세요. GitHub 최신 버전을 받으려면 **업데이트 URL**이 비어 있거나 `127.0.0.1` 또는 고정 버전 주소인 경우 아래 한 줄 전체를 붙여 넣고 **저장**하세요. 이미 같은 주소라면 그대로 두세요.

```text
https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js
```

3. **사용자 스크립트 업데이트 확인**을 누르고 안내에 따라 업데이트하세요. 실행 중인 대기열이 끝난 뒤 e-Class에서 **F5**를 누르고 패널 상단의 버전을 확인하세요.

이 주소는 `main` 브랜치를 따릅니다. 로컬 서버는 필요 없습니다. Tampermonkey가 주기적으로 확인하며 캐시로 인해 지연될 수 있습니다. 스크립트 버전이 올라가야 업데이트됩니다.

### 문제 해결

| 상황 | 확인할 내용 |
| --- | --- |
| 오른쪽 아래 버튼이 없음 | e-Class 주소, Tampermonkey 실행 권한, 스크립트 활성화와 사이트 접근 권한을 확인하고 **F5**를 누르세요. Tampermonkey 메뉴 → **e-Class 학습 대기열 열기**(첫 실행 시 **打开 e-Class 学习队列**)도 사용할 수 있습니다. |
| 시작할 수 없거나 강좌가 다름 | **실행 기록**을 확인하세요. 읽거나 재생하는 동안 범위와 시작 버튼이 잠깁니다. 종료 후 플레이어를 나와 포털이나 강좌 홈에서 다시 선택하세요. |
| 확인 대기 중 또는 확인 필요 | 작업 탭에서 **영상 다시 열기**가 보이면 누르고 안내를 확인하세요. 자동 재생이 차단되면 플레이어의 **▶** 를 누르세요. 기기 충돌 시 1분, 3분, 5분씩 기다렸다가 다시 시도합니다. 기기 전환은 직접 결정하세요. |
| 페이지 전환 후 멈춤 | 작업 탭을 유지하고 **실행 진단 (최근 50개)** 항목을 펼치세요. `tab-recovered`는 작업 탭을 다시 인식했다는 뜻입니다. 수동 종료 요청이 있으면 원래 플레이어에서 **출석(종료)** 를 누르고 진도를 확인하세요. |
| 중지 후에도 응답 없음 | 먼저 **중지 및 저장**을 한 번 누르고 안내를 처리한 뒤 약 1분 기다리세요. 계속 멈춰 있다면 e-Class 진도를 확인한 후 **강제 초기화**를 사용하세요. 아직 끝나지 않은 저장은 포기합니다. 기존 작업 탭이 닫혔는지 확인하고 다시 읽으세요. |

학교 공식 도구가 아닙니다. 본인 계정으로 학교 규정을 지켜 사용하세요. 설정, 강좌 목록, 번역 캐시와 실행 기록은 브라우저에 보관합니다. 재생과 저장은 e-Class 페이지에서 진행하며 출석과 완료 여부는 플랫폼에서 결정합니다. 퀴즈나 과제를 대신 수행하지 않습니다.

[한국어 안내로 돌아가기](#한국어) · [빌드 및 테스트](#development)

---

## Development

**构建与测试 / Build and test / 빌드 및 테스트** · Python 3 and Node.js with `node --test`. Run from the repository root.

```sh
KY_UPDATE_BASE= python3 work/userscript/build.py
node --check outputs/kyungnam-study-queue.user.js
node --test work/userscript/test.mjs work/userscript/*.test.mjs work/extension/test/*.test.mjs
```

- Edit [guide.html](work/userscript/guide.html) for the steps, [guide.js](work/userscript/guide.js) for translations and control references, and [theme.css](work/userscript/theme.css) for layout. [Guide tests](work/userscript/guide.test.mjs) exercise the built script.
- For public builds, an empty `KY_UPDATE_BASE` omits machine-specific update headers. To use a trusted local update server, copy [local.config.example.json](work/userscript/local.config.example.json) to `work/userscript/local.config.json`, set `updateBase` and build without the environment override. Keep local settings, LMS snapshots and student information out of Git.
- For script changes, increment `version` in [build.py](work/userscript/build.py) and commit both rebuilt files under `outputs/`. README-only changes do not trigger script updates. [Tampermonkey update metadata](https://www.tampermonkey.net/documentation.php?q=update_url)
