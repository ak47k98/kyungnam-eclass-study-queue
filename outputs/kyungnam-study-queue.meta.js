// ==UserScript==
// @name         庆南 e-Class 学习队列
// @name:zh-CN   庆南大学 e-Class 学习队列
// @name:en      Kyungnam University e-Class Study Queue
// @name:ko      경남대학교 e-Class 학습 대기열
// @namespace    local.kyungnam.studyqueue
// @author       ak47k98
// @homepageURL  https://github.com/ak47k98/kyungnam-eclass-study-queue
// @supportURL   https://github.com/ak47k98/kyungnam-eclass-study-queue/issues
// @version      0.4.10
// @description  仅播放未完成视频；当前/全局课程切换；界面支持中文/English/한국어；异常时尽量保存并继续，倍速不保证缩短平台认可时长。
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
