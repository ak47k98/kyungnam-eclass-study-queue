from pathlib import Path
import os, re, json

root=Path(__file__).resolve().parent
base=root.parent/'extension'
out=root.parent.parent/'outputs'
out.mkdir(exist_ok=True)
version='0.4.19'
# 更新地址只从本地读取，避免随仓库公开：
#   1) 环境变量 KY_UPDATE_BASE（设为空字符串可强制生成无更新地址的干净版本）
#   2) work/userscript/local.config.json 的 updateBase 字段（该文件已加入 .gitignore）
def read_update_base():
    if 'KY_UPDATE_BASE' in os.environ:
        return os.environ.get('KY_UPDATE_BASE','').strip().rstrip('/')
    config=root/'local.config.json'
    if not config.exists():
        return ''
    try:
        data=json.loads(config.read_text(encoding='utf-8'))
    except Exception as exc:
        raise SystemExit('local.config.json 读取失败：'+str(exc))
    base=str(data.get('updateBase','')).strip().rstrip('/')
    if base and not re.match(r'^https?://[^\s]+$',base):
        raise SystemExit('local.config.json 的 updateBase 必须是 http(s) 地址。')
    return base
update_base=read_update_base()
update_lines='// @updateURL    '+update_base+'/kyungnam-study-queue.meta.js\n// @downloadURL  '+update_base+'/kyungnam-study-queue.user.js\n' if update_base else ''

def module(name):
    text=(base/'src'/name).read_text()
    return re.sub(r'^import .*?;\n','',text,flags=re.M).replace('export ','')

actions=module('actions.mjs')
actions=actions.replace('window.confirm','unsafeWindow.confirm').replace('original.call(window,message)','original.call(unsafeWindow,message)')
actions=actions.replace("const send=(type,extra={})=>chrome.runtime.sendMessage({type,token:config.token,unitId:config.unitId,...extra}).catch(()=>{});","const send=(type,extra={})=>kyMedia({type,token:config.token,unitId:config.unitId,...extra});")
# The userscript guard handles both legacy policies and per-run consent.
actions=actions[:actions.index('let kyConfirmInstalled')]+'''function kyArmConfirm(match,ttl=30000){
  kyConfirmPolicies.push({until:Date.now()+ttl,match});
}
'''+actions[actions.index('function clickCourseCard'):]
if 'chrome.' in actions: raise RuntimeError('Userscript still depends on Chrome extension APIs')
html=(base/'dashboard.html').read_text().split('<body>',1)[1].split('<script type="module"',1)[0]
html=re.sub(r'<section class="connection">.*?</section>','<section class="connection"><span data-ky="connection.note">在原课程页面读取；运行时新建一个油猴工作窗口。</span><div class="lang-switch" role="group" aria-label="语言"><button type="button" id="lang-zh">中文</button><button type="button" id="lang-en">English</button><button type="button" id="lang-ko">한국어</button></div><label class="theme-picker"><span data-ky="theme.label">外观</span><select id="ky-theme"><option value="system" data-ky="theme.system">跟随系统</option><option value="light" data-ky="theme.light">浅色</option><option value="dark" data-ky="theme.dark">深色</option></select></label></section>',html,flags=re.S)
# The userscript has controls that the original extension does not expose.
html,count=re.subn(r'<div id="view-help" hidden>.*?</div>(?=\s*</main>)',
                   lambda _: (root/'guide.html').read_text(),html,flags=re.S)
if count!=1: raise RuntimeError('Could not place userscript help')
# User-facing text in the extension template can reference obsolete workflows.
# The userscript labels and state are filled before the hidden panel is shown.
html=re.sub(r'(<(?:span|p|footer|button|label|h[12]|option) [^>]*data-ky="[^"]+"[^>]*>)[^<]*(</)',r'\1\2',html)
html=re.sub(r'(<(?:div|p) [^>]*id="(?:message|scope-note|run-status)"[^>]*>)[^<]*(</)',r'\1\2',html)
css=(base/'dashboard.css').read_text()+'\n'+(base/'dashboard-extra.css').read_text()
css=css.replace(':root{',':host{')
css+='\n.ky-panel[hidden]{display:none}.ky-panel{position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#f4f6f4;color:#172e2b}.ky-layout{display:flex;min-height:100vh}.ky-close{position:fixed;right:18px;top:8px;z-index:2147483647;background:#1f5640;color:white;padding:7px 12px}.ky-float{position:fixed;right:22px;bottom:24px;z-index:2147483646;background:#1f5640;color:white;border:1px solid #82a27e;box-shadow:0 4px 18px #0002;padding:13px 19px;border-radius:24px;font-size:13px;cursor:pointer}.sidebar a{pointer-events:none}.lang-switch{display:flex;gap:6px;margin-left:8px}.lang-switch button{border:1px solid #d7e1d5;background:#fff;color:#335b44;border-radius:7px;padding:7px 10px;font:inherit;font-size:11px;cursor:pointer}.lang-switch button.selected{background:#1f5640;border-color:#1f5640;color:#fff}'
header='''// ==UserScript==
// @name         庆南 e-Class 学习队列
// @name:zh-CN   庆南大学 e-Class 学习队列
// @name:en      Kyungnam University e-Class Study Queue
// @name:ko      경남대학교 e-Class 학습 대기열
// @namespace    local.kyungnam.studyqueue
// @author       ak47k98
// @homepageURL  https://github.com/ak47k98/kyungnam-eclass-study-queue
// @supportURL   https://github.com/ak47k98/kyungnam-eclass-study-queue/issues
// @version      VERSION
UPDATE_LINES// @description  仅播放未完成视频；当前/全局课程切换；界面支持中文/English/한국어；异常时尽量保存并继续，倍速不保证缩短平台认可时长。
// @description:zh-CN 管理庆南大学 e-Class 未完成视频，按顺序自动播放，翻译课程和小节标题并核对学习进度。
// @description:en Queue and automatically play unfinished Kyungnam University e-Class videos, translate course and lesson titles, and review progress.
// @description:ko 경남대학교 e-Class 미완료 강의를 순서대로 자동 재생하고 강좌 및 차시 제목을 번역하며 학습 진도를 확인합니다.
// @match        https://cyber.kyungnam.ac.kr/ilos/*
// @run-at       document-end
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addValueChangeListener
// @grant        GM_getTab
// @grant        GM_saveTab
// @grant        GM_openInTab
// @grant        unsafeWindow
// @grant        window.close
// ==/UserScript==
'''.replace('VERSION',version).replace('UPDATE_LINES',update_lines)
css+='\n'+(root/'theme.css').read_text()
ui=(root/'ui.js').read_text()
parts=[
    module('model.mjs'),module('adapter.mjs'),module('decisions.mjs'),actions,
    'const KY_VERSION='+json.dumps(version)+';','const KY_HTML='+json.dumps(html,ensure_ascii=False)+';',
    'const KY_CSS='+json.dumps(css,ensure_ascii=False)+';',
    *((root/name).read_text() for name in (
        'i18n.js','runtime.js','lifecycle.js','wake.js','review.js','dialogs.js',
        'unattended.js','deadlines.js','resume.js','titles.js','guide.js'
    )),
    ui,'kyBoot();'
]
script=header+'\n(function(){\n\'use strict\';\n'+ '\n\n'.join(parts)+'\n})();\n'
target=out/'kyungnam-study-queue.user.js'
temporary=target.with_suffix('.js.tmp')
temporary.write_text(script)
temporary.replace(target)
(out/'kyungnam-study-queue.meta.js').write_text(header)
print(target)
print('updateBase:', update_base or '(none)')
