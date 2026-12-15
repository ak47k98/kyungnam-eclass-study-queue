# 庆南 e-Class 学习队列 · Kyungnam e-Class Study Queue

[中文](#中文) · [English](#english) · [한국어](#한국어)

一个庆南 e-Class 的 Tampermonkey（油猴）用户脚本：按平台显示的视频完成勾，自动播放未完成课时，并在后续核对平台进度。界面支持中文、English、한국어。

---

## 中文

### 这是什么

这个脚本会在庆南 e-Class 里帮你把还没完成的视频课按顺序播放：自动打开课时、静音播放、结束、保存，并回到课时列表核对平台的完成勾。

它**不会**替你答题，**不会**替你做作业，也**不会**伪造完成记录。是否完成只以平台视频列表里的勾为准。

### 功能

- **翻译课程与小节** 会在译名旁保留韩文原名，并转换周次、节次和截止时间的显示格式。内置术语表未覆盖的标题会尝试浏览器原生翻译。翻译失败时显示原文，无需安装本地服务。
- 工作页弹窗自动确认默认关闭，仅对本轮可识别的普通课程提示生效。
- 当前课程 / 全局课程两种范围；全局模式从门户首页逐门处理正规科目。
- 只处理平台标记为“未完成”的视频课时，已完成的自动跳过。
- 在语言按钮右侧的 **外观** 中选择跟随系统、浅色或深色。油猴会记住选择。
- 过期课时默认跳过；课程读不到课时列表、入口打不开时记录原因并继续下一门。
- 界面支持中文 / English / 한국어，可在面板内切换，设置保存在浏览器本地。
- 内置面向零基础用户的“使用说明”页面。
- 网络卡顿时可用“强制重置”立即放弃本次队列，不再尝试保存。
- 媒体加载失败时保持页面打开，等待平台按在场时间累计出勤（平台规则见下文）。

### 安装

> [!IMPORTANT]
> **请先在浏览器中授权油猴运行用户脚本。**
> 安装油猴后，右键点击 Tampermonkey 图标，选择「管理扩展」，开启 **「允许用户脚本」**（Allow User Scripts）。
> 如果没有这个开关，请打开 `edge://extensions` 或 `chrome://extensions`，开启 **「开发人员模式」**。设置后刷新 e-Class 页面。[油猴官方说明](https://www.tampermonkey.net/faq.php?ext=iikm&q=Q209)

1. 在 Edge 或 Chrome 中安装 [Tampermonkey](https://www.tampermonkey.net/) 扩展。
2. [点击安装最新版](https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js)，在油猴中确认安装。如果浏览器直接下载文件，按下一步导入。
3. 仅在需要手动导入时，打开 Tampermonkey 管理面板 → “实用工具 / Utilities” → “从文件导入 / Import from file”，选择刚下载的 `.user.js`；也可以新建脚本后粘贴全部内容。
4. 确认脚本只匹配 `https://cyber.kyungnam.ac.kr/ilos/*` 并已启用。
5. 打开 e-Class 页面，右下角会出现“学习队列”按钮。

### 通过 GitHub 自动更新

> [!IMPORTANT]
> **更新 URL 请使用下方完整链接。** `127.0.0.1` 指向你自己的电脑。普通用户无需搭建本地服务。固定版本的 Release 链接只对应一个版本。

新安装或从旧版迁移时，先检查一次设置。已经填好下方地址的用户无需重复操作。

1. 打开油猴管理面板 → 已安装脚本 → 庆南 e-Class 学习队列 → **设置** → **更新**。
2. 勾选 **检查更新**，把下方地址粘贴到 **更新 URL**，点击 **保存**。

```text
https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js
```

3. 点击 **检查用户脚本的更新** 可立即检查。更新完成后刷新 e-Class 页面，查看面板版本号。

油猴会按设置的周期检查更新，GitHub 缓存也可能造成延迟。此地址跟随 `main` 分支，可能早于正式 Release。维护者发布新版时需要提高 `@version` 并推送重新构建的脚本，仅修改 README 不会触发更新。

### 使用（零基础）

1. 登录 e-Class，进入要学习的课程，停在能看到视频课时列表的页面。
2. 点右下角“学习队列”，打开面板。第一次建议先用“仅当前课程”。
3. 点“读取所选范围”，确认未完成课时列表。
4. 播放速度先保持 1×，点“开始队列”。
5. 脚本会新开一个工作窗口自动播放；**原来的管理页面不要关**。
6. 想提前结束时点“停止并保存”，等保存与核对完成。队列跑完会自动停止。如果网络卡住导致长时间没有反应，点“强制重置”立即放弃本次队列（不会声称保存成功），然后刷新页面重试。

面板左侧还有“使用说明”页面，里面有更详细的步骤和常见问题。

### 出勤与完成判定

脚本根据平台显示的学习时长发起正常退出。离开播放页后，单元进度会在下一个视频结束后或切换课程前复查。媒体加载失败时页面可能继续等待，实际出勤以平台记录为准。

整节课是否完成以平台视频列表的完成勾为准。切课前，队列会重新检查缺少完成勾的课时。仍可学习且进度明确不足的视频最多补播一次。过期课时单独列出，单纯跳过过期课时不会导致“部分未完成”。如仍有未完成项目，请展开运行记录下方的结果查看原因。

### 构建与测试

需要 Python 3 与 Node.js。在仓库根目录：

```sh
KY_UPDATE_BASE= python3 work/userscript/build.py
node --test work/userscript/test.mjs work/extension/test/*.test.mjs
```

空的 `KY_UPDATE_BASE` 会生成不含自动更新地址的干净脚本。若要给自己的构建配置更新源，复制 `work/userscript/local.config.example.json` 为 `local.config.json` 并填写 `updateBase`；只使用你信任的地址。

### 隐私

- 不读取账号、密码或成绩，不上传任何数据，没有遥测。
- 只使用浏览器本地存储保存设置与课程读取结果。
- 仓库不包含真实课程标识、学生信息或页面抓包。

### 限制与声明

- 仅适用于 `cyber.kyungnam.ac.kr` 的 e-Class，与学校官方无关。
- 请只在自己的账号上使用，并遵守平台与学校的规定。
- 倍速只改变媒体播放速度，平台是否认可足额时长由平台决定。
- 全局模式只处理门户首页的正规科目；非正规科目在单独列表页，不纳入。
- 自动播放、保存和出勤行为可能随平台更新而变化，实机结果以平台为准。

---

## English

### What this is

A Tampermonkey userscript for Kyungnam e-Class. It plays unfinished video lessons in order, saves through the platform's own controls, and checks progress after the next video or before leaving a course. The interface switches between Chinese, English and Korean.

It does **not** answer quizzes, do assignments, or fake completion. Completion is judged only by the checkmark in the platform video list.

### Features

- **Translate courses and lessons** keeps the Korean titles alongside translations and formats week numbers, lesson numbers and deadlines. Titles outside the glossary use the browser translator when available. Otherwise the original stays visible. No local service is required.
- Automatic confirmation is off by default and limited to recognized routine course prompts in the current run’s worker tab.
- Current-course and all-courses scopes; all-courses mode walks every regular course from the portal home.
- Plays only lessons marked unfinished by the platform; completed lessons are skipped.
- Choose **System**, **Light**, or **Dark** under **Appearance** beside the language buttons. Tampermonkey remembers your choice.
- Expired lessons are skipped by default. If a course has no readable lesson list or its entry cannot be opened, the reason is recorded and the queue moves on.
- Chinese / English / 한국어 interface, switchable in the panel and stored locally.
- A built-in "How to use" page written for people new to computers.
- A **Force reset** button abandons the current queue immediately when the network stalls, without attempting a save.
- If media fails to load, the page stays open so the platform can accrue attendance by presence.

### Install

> [!IMPORTANT]
> **Give Tampermonkey permission to run userscripts in your browser.**
> After installing Tampermonkey, right-click its icon, select **Manage Extension**, and turn on **Allow User Scripts**.
> If the switch is missing, open `edge://extensions` or `chrome://extensions` and enable **Developer mode**. Reload e-Class. [Tampermonkey instructions](https://www.tampermonkey.net/faq.php?ext=iikm&q=Q209)

1. Install [Tampermonkey](https://www.tampermonkey.net/) in Edge or Chrome.
2. [Install the latest script](https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js) and confirm in Tampermonkey. Use step 3 only if your browser downloads the file.
3. In Tampermonkey, open **Utilities → Import from file** and choose the downloaded `.user.js`; or create a new script and paste the whole file.
4. Confirm that the script matches only `https://cyber.kyungnam.ac.kr/ilos/*` and is enabled.
5. Open e-Class. A **Learning Queue** button appears at the bottom-right.

### Automatic updates from GitHub

> [!IMPORTANT]
> **Use the full URL below.** `127.0.0.1` points to your own computer. No local server is needed. A version-specific release link stays on that version.

For a new install or an upgrade from an older version, check this setting once. Skip these steps if the URL already matches.

1. Open the Tampermonkey dashboard → Installed userscripts → this script → **Settings** → **Updates**.
2. Enable **Check for updates**, paste the following into **Update URL**, and click **Save**.

```text
https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js
```

3. Click **Check for userscript updates** to check now. After updating, reload e-Class and check the version in the panel.

Tampermonkey checks periodically. GitHub caching may delay detection. This URL tracks `main`, which may be ahead of a release. Maintainers must increase `@version` and push the rebuilt script. README edits alone do not trigger updates.

### Usage (beginner)

1. Sign in to e-Class and open the course whose video lesson list you can see.
2. Click **Learning Queue** at the bottom-right. For a first run, use **Current course only**.
3. Click **Scan selected scope** and check the unfinished lesson list.
4. Leave the speed at 1× and click **Start queue**.
5. The script opens a worker window and plays automatically. **Keep the management page open.**
6. To stop early, click **Stop & save** and wait for the save and check to finish. The queue stops automatically when done. If the network stalls and nothing happens for a long time, click **Force reset** to abandon the queue immediately (no save is claimed), then reload and try again.

The sidebar also contains a **How to use** page with detailed steps and common questions.

### Attendance and completion

Recorded study time triggers the platform exit action. The queue rechecks video progress after the next video or before leaving the course. If media fails, the page may remain open. Only the platform can confirm attendance.

The checkmark in the platform video list determines lesson completion. Before leaving a course, the queue rechecks lessons without a checkmark. Eligible videos with confirmed incomplete progress get at most one more attempt. Expired lessons are listed separately and do not cause “Partly done” on their own. Expand the results below the run log for details.

### Build and test

Requires Python 3 and Node.js. From the repository root:

```sh
KY_UPDATE_BASE= python3 work/userscript/build.py
node --test work/userscript/test.mjs work/extension/test/*.test.mjs
```

An empty `KY_UPDATE_BASE` produces a clean script with no automatic update URL. To use your own update endpoint, copy `work/userscript/local.config.example.json` to `local.config.json` and set `updateBase`. Only use an endpoint you trust.

### Privacy

- No account, password or grade access; no uploads; no telemetry.
- Settings and course snapshots stay in browser-local storage.
- The repository contains no real course identifiers, student data or page captures.

### Limitations

- Works only on Kyungnam e-Class at `cyber.kyungnam.ac.kr`; not affiliated with the university.
- Use it only on your own account and follow platform and university rules.
- Speed only changes media playback speed; whether the platform credits the full time is up to the platform.
- All-courses mode covers only the regular course list on the portal home; non-regular courses live on a separate page and are out of scope.
- Playback, saving and attendance behavior may change when the platform updates; the platform is authoritative.

---

## 한국어

### 소개

경남 e-Class용 Tampermonkey 사용자 스크립트입니다. 아직 완료되지 않은 동영상 차시를 순서대로 재생하고, 플랫폼 자체 저장 버튼으로 저장한 뒤 플랫폼의 완료 표시를 확인합니다. 인터페이스는 중국어, 영어, 한국어를 지원합니다.

퀴즈를 대신 풀거나 과제를 대신 하거나 완료를 조작하지 **않습니다**. 완료 여부는 플랫폼 동영상 목록의 완료 표시로만 판단합니다.

### 기능

- **강좌 및 차시 번역**은 한국어 원문을 함께 표시하고 주차, 차시, 마감 일시를 표시 언어에 맞게 바꿉니다. 용어집에 없는 제목은 브라우저 번역을 시도하며 실패하면 원문을 유지합니다. 별도 서비스 설치는 필요 없습니다.
- 자동 확인은 기본적으로 꺼져 있으며 이번 실행의 작업 탭에서 식별된 일반 강의 확인창에만 적용됩니다.
- 현재 강좌 / 전체 강좌 범위. 전체 강좌 모드는 포털 홈에서 모든 정규 과목을 차례로 처리합니다.
- 플랫폼이 미완료로 표시한 차시만 재생하고, 완료된 차시는 건너뜁니다.
- 언어 버튼 옆 **테마**에서 시스템 설정, 라이트, 다크 중 하나를 선택하세요. Tampermonkey가 선택한 테마를 기억합니다.
- 만료된 차시는 기본으로 건너뜁니다. 강좌의 차시 목록을 읽을 수 없거나 입구를 열 수 없으면 이유를 기록하고 다음 강좌로 넘어갑니다.
- 중국어 / 영어 / 한국어 인터페이스를 패널에서 전환할 수 있으며 설정은 브라우저에 저장됩니다.
- 컴퓨터가 익숙하지 않은 사용자를 위한 "사용 안내" 페이지가 내장되어 있습니다.
- 네트워크가 멈출 때 **강제 초기화** 버튼으로 현재 대기열을 즉시 포기할 수 있으며 저장을 시도하지 않습니다.
- 미디어가 로드되지 않아도 페이지를 열어 두어 플랫폼이 접속 시간으로 출석을 누적하게 합니다.

### 설치

> [!IMPORTANT]
> **브라우저에서 Tampermonkey에 사용자 스크립트 실행 권한을 부여하세요.**
> 설치 후 Tampermonkey 아이콘을 마우스 오른쪽 버튼으로 클릭하고 **확장 프로그램 관리**에서 **사용자 스크립트 허용**(Allow User Scripts)을 켜세요.
> 해당 옵션이 없으면 `edge://extensions` 또는 `chrome://extensions`에서 **개발자 모드**를 켜세요. 설정 후 e-Class 페이지를 새로고침하세요. [Tampermonkey 공식 안내](https://www.tampermonkey.net/faq.php?ext=iikm&q=Q209)

1. Edge 또는 Chrome에 [Tampermonkey](https://www.tampermonkey.net/) 확장을 설치합니다.
2. [최신 스크립트 설치](https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js)를 누르고 Tampermonkey에서 설치를 확인하세요. 파일이 다운로드된 경우에만 3단계를 진행하세요.
3. Tampermonkey 관리 패널 → **유틸리티 / Utilities** → **파일에서 가져오기 / Import from file**에서 내려받은 `.user.js`를 선택합니다. 새 스크립트를 만들어 전체 내용을 붙여 넣어도 됩니다.
4. 스크립트가 `https://cyber.kyungnam.ac.kr/ilos/*`에만 적용되고 사용 중인지 확인합니다.
5. e-Class를 열면 오른쪽 아래에 **학습 대기열** 버튼이 나타납니다.

### GitHub 자동 업데이트

> [!IMPORTANT]
> **아래 주소 전체를 사용하세요.** `127.0.0.1`은 본인의 컴퓨터를 가리킵니다. 로컬 서버는 필요 없습니다. 특정 버전의 릴리스 링크는 해당 버전만 제공합니다.

처음 설치하거나 이전 버전에서 전환할 때 한 번 확인하세요. 주소가 이미 같다면 다시 설정할 필요가 없습니다.

1. Tampermonkey 관리 패널 → 설치된 사용자 스크립트 → 해당 스크립트 → **설정** → **업데이트**로 이동하세요.
2. **업데이트 확인**을 켜고 **업데이트 URL**에 아래 주소를 붙여 넣은 뒤 **저장**하세요.

```text
https://raw.githubusercontent.com/ak47k98/kyungnam-eclass-study-queue/main/outputs/kyungnam-study-queue.user.js
```

3. **사용자 스크립트 업데이트 확인**을 누르면 즉시 확인할 수 있습니다. 업데이트 후 e-Class를 새로고침하고 패널에서 버전을 확인하세요.

Tampermonkey는 설정한 주기에 따라 확인하며 GitHub 캐시로 인해 지연될 수 있습니다. 이 주소는 `main` 브랜치를 따르므로 정식 릴리스보다 앞설 수 있습니다. 관리자는 `@version`을 올리고 다시 빌드한 스크립트를 푸시해야 합니다. README 변경만으로는 업데이트되지 않습니다.

### 사용 방법 (초보자)

1. e-Class에 로그인하고 동영상 차시 목록이 보이는 강좌에 들어갑니다.
2. 오른쪽 아래 **학습 대기열**을 눌러 패널을 엽니다. 처음에는 **현재 강좌만**을 권장합니다.
3. **선택 범위 읽기**를 눌러 미완료 차시 목록을 확인합니다.
4. 재생 속도는 1×로 두고 **대기열 시작**을 누릅니다.
5. 스크립트가 작업 창을 열어 자동으로 재생합니다. **원래 관리 페이지는 닫지 마세요.**
6. 일찍 끝내려면 **중지 및 저장**을 누르고 저장과 확인이 끝날 때까지 기다립니다. 대기열이 끝나면 자동으로 중지됩니다. 네트워크가 멈춰 오랫동안 반응이 없으면 **강제 초기화**로 대기열을 즉시 포기하고(저장 성공을 주장하지 않음) 페이지를 새로 고쳐 다시 시도하세요.

사이드바의 **사용 안내** 페이지에 더 자세한 단계와 자주 묻는 질문이 있습니다.

### 출석과 완료 판정

플랫폼에 표시된 학습 시간에 따라 정상 종료를 요청합니다. 다음 영상 종료 후 또는 강좌 전환 전에 각 영상의 진도를 다시 확인합니다. 미디어 오류 시 페이지가 열려 있을 수 있으며 실제 출석은 플랫폼 기록을 따릅니다.

차시 완료 여부는 플랫폼 동영상 목록의 완료 표시를 기준으로 판단합니다. 강좌를 전환하기 전에 완료 표시가 없는 차시를 다시 확인합니다. 수강 가능하고 진도가 부족한 것으로 확인된 영상만 최대 한 번 더 재생합니다. 만료된 차시는 별도로 표시하며 만료된 차시만 남아 있으면 “일부 미완료”로 처리하지 않습니다. 자세한 사유는 실행 기록 아래의 결과를 펼쳐 확인하세요.

### 빌드와 테스트

Python 3와 Node.js가 필요합니다. 저장소 루트에서:

```sh
KY_UPDATE_BASE= python3 work/userscript/build.py
node --test work/userscript/test.mjs work/extension/test/*.test.mjs
```

`KY_UPDATE_BASE`를 비우면 자동 업데이트 주소가 없는 깨끗한 스크립트가 생성됩니다. 직접 만든 업데이트 주소를 쓰려면 `work/userscript/local.config.example.json`을 `local.config.json`으로 복사하고 `updateBase`를 설정하세요. 신뢰하는 주소만 사용하세요.

### 개인정보

- 계정, 비밀번호, 성적을 읽지 않고 어떤 데이터도 업로드하지 않으며 텔레메트리가 없습니다.
- 설정과 강좌 읽기 결과는 브라우저 로컬 저장소에만 보관됩니다.
- 저장소에는 실제 강좌 식별자, 학생 정보, 페이지 캡처가 포함되지 않습니다.

### 제한 사항

- `cyber.kyungnam.ac.kr`의 경남 e-Class에서만 동작하며 학교 공식 도구가 아닙니다.
- 본인 계정에서만 사용하고 플랫폼과 학교 규정을 지켜 주세요.
- 배속은 미디어 재생 속도만 바꾸며, 충분한 시간을 인정할지는 플랫폼이 결정합니다.
- 전체 강좌 모드는 포털 홈의 정규 과목 목록만 처리합니다. 비정규 과목은 별도 목록 페이지에 있어 범위에 포함되지 않습니다.
- 재생, 저장, 출석 동작은 플랫폼 업데이트에 따라 달라질 수 있으며 최종 기준은 플랫폼입니다.
