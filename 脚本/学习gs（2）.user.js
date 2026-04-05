// ==UserScript==
// @name         enaeaHelper 自动学习助手 (随机选择未完成章节)
// @namespace    http://tampermonkey.net/
// @version      2.1
// @description  自动播放、倍速、章节跳转、防暂停弹窗，带状态悬浮窗，课程列表随机选择未完成章节
// @author       yourself
// @match        https://study.enaea.edu.cn/circleIndexRedirect.do*
// @match        https://study.enaea.edu.cn/viewerforccvideo.do*
// @grant        GM_getValue
// @grant        GM_setValue
// @require      https://code.jquery.com/jquery-3.6.0.min.js
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    // ==================== 配置 ====================
    const SPEED = 4;                 // 播放倍数，建议 2～4
    const DEBUG = true;              // 是否在控制台输出详细日志

    // ==================== 全局变量 ====================
    let timers = {
        btn: null,
        finish: null,
        progress: null
    };
    let statusSpan = null;          // 悬浮窗状态文字元素

    // ==================== 悬浮状态栏 ====================
    function createStatusBar() {
        if (document.getElementById('enaea-helper-status')) return;

        const div = document.createElement('div');
        div.id = 'enaea-helper-status';
        div.innerHTML = `
            <div style="
                position: fixed;
                bottom: 20px;
                right: 20px;
                background: #1e2a3a;
                color: #ecf0f1;
                padding: 8px 16px;
                border-radius: 12px;
                font-size: 13px;
                font-family: 'Segoe UI', monospace;
                z-index: 999999;
                box-shadow: 0 4px 12px rgba(0,0,0,0.3);
                border-left: 4px solid #2ecc71;
                backdrop-filter: blur(4px);
                pointer-events: none;
                line-height: 1.4;
                min-width: 200px;
                text-align: left;
            ">
                <div style="font-weight: bold; margin-bottom: 4px;">🎓 enaeaHelper</div>
                <div id="helper-status-msg" style="font-size: 12px; opacity: 0.9;">初始化中...</div>
            </div>
        `;
        document.body.appendChild(div);
        statusSpan = document.getElementById('helper-status-msg');
        log('悬浮状态栏已创建');
    }

    function updateStatus(msg, isError = false) {
        if (!statusSpan) return;
        statusSpan.innerHTML = msg;
        const container = document.getElementById('enaea-helper-status');
        if (container && isError) {
            const oldColor = container.style.borderLeftColor;
            container.style.borderLeftColor = '#e74c3c';
            setTimeout(() => {
                if (container) container.style.borderLeftColor = oldColor;
            }, 1500);
        }
        if (DEBUG) console.log('[状态]', msg);
    }

    function log(...args) {
        if (DEBUG) console.log('[enaeaHelper]', ...args);
    }

    // ==================== 工具函数 ====================
    function getUrl() {
        return window.location.pathname;
    }

    function getQueryParam(name) {
        const params = new URLSearchParams(window.location.search);
        return params.get(name);
    }

    function sleep(ms) {
        return new Promise(r => setTimeout(r, ms));
    }

    function waitForElement(selector, timeout = 10000, interval = 300) {
        return new Promise((resolve, reject) => {
            const start = Date.now();
            const check = setInterval(() => {
                const el = document.querySelector(selector);
                if (el) {
                    clearInterval(check);
                    resolve(el);
                } else if (Date.now() - start > timeout) {
                    clearInterval(check);
                    reject(new Error(`等待超时: ${selector}`));
                }
            }, interval);
        });
    }

    // ==================== 课程列表页逻辑（随机选择未完成章节） ====================
    async function handleCourseList() {
        updateStatus('📚 课程列表页，正在查找未完成章节...');
        GM_setValue("baseUrl", window.location.href);
        log('保存返回URL:', window.location.href);

        try {
            await waitForElement(".progressvalue", 10000);
        } catch (e) {
            updateStatus('⚠️ 未找到进度元素，可能页面结构变化', true);
            log('等待超时，可能不在课程列表页');
            return;
        }

        const progresses = document.querySelectorAll(".progressvalue");
        const golearnBtns = document.querySelectorAll(".golearn.ablesky-colortip.saveStuCourse");

        // 收集所有未完成章节的索引和URL
        let unfinishedIndices = [];
        for (let i = 0; i < progresses.length; i++) {
            const progressText = progresses[i].innerText.trim();
            if (progressText !== "100%") {
                const targetUrl = golearnBtns[i]?.getAttribute("data-vurl");
                if (targetUrl) {
                    unfinishedIndices.push({ index: i, url: targetUrl, progress: progressText });
                }
            }
        }

        if (unfinishedIndices.length === 0) {
            updateStatus('✅ 所有章节已完成！');
            log('所有章节已完成，无需跳转');
            return;
        }

        // 随机选择一个未完成章节
        const randomIndex = Math.floor(Math.random() * unfinishedIndices.length);
        const selected = unfinishedIndices[randomIndex];
        log(`找到 ${unfinishedIndices.length} 个未完成章节，随机选择第 ${randomIndex+1} 个，进度 ${selected.progress}`);
        updateStatus(`🎲 随机选择未完成章节 (进度 ${selected.progress})`);
        
        window.location.href = "https://study.enaea.edu.cn" + selected.url;
    }

    // ==================== 视频播放页逻辑 ====================
    async function handleVideoPage() {
        updateStatus('🎬 播放页，正在初始化...');
        try {
            await waitForElement("video", 8000);
        } catch (e) {
            updateStatus('❌ 未找到视频元素', true);
            log('视频元素不存在，可能页面异常');
            return;
        }

        const video = document.querySelector("video");
        if (video) {
            video.muted = true;
            video.playbackRate = SPEED;
            video.play().catch(e => log('自动播放失败:', e));
            updateStatus(`▶️ 视频已启动，${SPEED}倍速`);
        }

        // 等待章节列表加载
        await sleep(2000);
        const studyProgresses = document.querySelectorAll(".cvtb-MCK-CsCt-studyProgress");
        const infoDivs = document.querySelectorAll(".cvtb-MCK-CsCt-info.clearfix");

        if (studyProgresses.length === 0 && infoDivs.length === 0) {
            log('未找到章节进度信息，可能页面结构变化');
        } else {
            // 尝试点击第一个未完成章节（如果有）
            for (let i = 0; i < studyProgresses.length; i++) {
                if (studyProgresses[i].innerText.trim() !== "100%") {
                    log('切换到未完成章节索引:', i);
                    if (infoDivs[i]) infoDivs[i].click();
                    break;
                }
            }
            await sleep(500);
            const continueBtn = document.getElementById("ccH5jumpInto");
            if (continueBtn) {
                continueBtn.click();
                log('点击了“进入学习”按钮');
            }
        }

        // 启动定时任务
        startVideoTimers();
        updateStatus('✅ 脚本运行中，自动倍速+防暂停');
    }

    function startVideoTimers() {
        // 清除旧的定时器
        if (timers.btn) clearInterval(timers.btn);
        if (timers.finish) clearInterval(timers.finish);
        if (timers.progress) clearInterval(timers.progress);

        // 定时器1：保持倍速 + 处理暂停弹窗 + 继续学习按钮
        timers.btn = setInterval(() => {
            const video = document.querySelector("video");
            if (video) {
                if (video.paused) {
                    video.muted = true;
                    video.play().catch(e => {});
                    updateStatus(`🎬 恢复播放 (${SPEED}x)`, false);
                }
                if (video.playbackRate !== SPEED) {
                    video.playbackRate = SPEED;
                }
            }

            // 处理“继续学习”弹窗（使用原生方式，不依赖jQuery）
            const allButtons = document.querySelectorAll("button");
            for (let btn of allButtons) {
                if (btn.textContent.includes("继续学习")) {
                    btn.click();
                    log('点击了“继续学习”按钮');
                    updateStatus('⏯️ 点击了继续学习');
                    break;
                }
            }

            // 处理问答弹窗（如有）
            const dialogInput = document.querySelector(".dialog-content input");
            if (dialogInput) dialogInput.click();
            const dialogBtn = document.querySelector(".dialog-button-container button");
            if (dialogBtn) dialogBtn.click();
        }, 3000);

        // 定时器2：检测全部章节是否完成（完成则返回课程列表）
        timers.finish = setInterval(() => {
            const progresses = document.querySelectorAll(".cvtb-MCK-CsCt-studyProgress");
            if (progresses.length === 0) return;

            let allCompleted = true;
            for (let p of progresses) {
                if (p.innerText.trim() !== "100%") {
                    allCompleted = false;
                    break;
                }
            }
            if (allCompleted) {
                updateStatus('🏁 所有章节已完成，返回课程列表');
                log('所有章节100%，即将跳转');
                const baseUrl = GM_getValue("baseUrl", "/circleIndexRedirect.do?action=toNewMyClass&type=course");
                clearInterval(timers.btn);
                clearInterval(timers.finish);
                clearInterval(timers.progress);
                window.location.href = baseUrl;
            }
        }, 5000);

        // 定时器3：检测当前章节是否完成，自动切换到下一个未完成章节
        timers.progress = setInterval(() => {
            const currentItem = document.querySelector(".current.cvtb-MCK-course-content");
            if (!currentItem) return;

            const currentProgress = currentItem.querySelector(".cvtb-MCK-CsCt-studyProgress");
            if (currentProgress && currentProgress.innerText.trim() === "100%") {
                log('当前章节已完成，寻找下一个未完成章节');
                const allProgress = document.querySelectorAll(".cvtb-MCK-CsCt-studyProgress");
                const allInfo = document.querySelectorAll(".cvtb-MCK-CsCt-info.clearfix");
                for (let i = 0; i < allProgress.length; i++) {
                    if (allProgress[i].innerText.trim() !== "100%") {
                        log('自动切换到下一个未完成章节索引:', i);
                        updateStatus('⏩ 自动切换到下一章节');
                        if (allInfo[i]) allInfo[i].click();
                        setTimeout(() => {
                            const jumpBtn = document.getElementById("ccH5jumpInto");
                            if (jumpBtn) jumpBtn.click();
                        }, 500);
                        break;
                    }
                }
            }
        }, 3000);
    }

    // ==================== 主入口 ====================
    async function main() {
        createStatusBar();
        const path = getUrl();
        log('当前路径:', path);

        if (path === "/circleIndexRedirect.do") {
            const action = getQueryParam("action");
            const type = getQueryParam("type");
            if (action === "toNewMyClass" && type === "course") {
                await handleCourseList();
            } else {
                updateStatus('📖 非课程章节列表页面，脚本未激活');
                log('非课程列表页面，不自动跳转');
            }
        }
        else if (path === "/viewerforccvideo.do") {
            await handleVideoPage();
        }
        else {
            updateStatus('❓ 未知页面，脚本未运行');
            log('未匹配到已知页面类型');
        }
    }

    // 确保DOM完全加载后再执行
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', main);
    } else {
        main();
    }
})();