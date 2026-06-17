/**
 * Mathematica 符号计算 Web 应用 — 前端脚本
 */

// ============================================================
//  状态管理
// ============================================================
const state = {
    cellCounter: 0,
    sidebarVisible: true,
    examples: [],
    isBusy: false,
};

// ============================================================
//  DOM 引用
// ============================================================
const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => [...ctx.querySelectorAll(sel)];

const notebook = $("#notebook");
const sidebar = $("#sidebar");
const exampleList = $("#example-list");
const searchInput = $("#search-examples");
const statusDot = $(".status-dot");
const statusText = $("#status-text");
const welcome = $("#welcome");

// ============================================================
//  工具函数
// ============================================================

/** 从 Mathematica 输出中提取 TeX 表达式 */
function extractTeX(text) {
    // Mathematica TeXForm 输出的典型模式
    // 直接包裹在 $$ 中用于 KaTeX 显示
    if (!text) return "";
    // 转义 HTML
    let escaped = escapeHTML(text);
    return escaped;
}

function escapeHTML(str) {
    const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return str.replace(/[&<>"']/g, c => map[c]);
}

/** 判断是否为绘图请求 */
function isPlotCode(code) {
    return /\b(Plot|Plot3D|ContourPlot|DensityPlot|ParametricPlot|ListPlot|Graphics|Graphics3D|RegionPlot|VectorPlot|StreamPlot)\b/.test(code.trim());
}

/** 将 Mathematica 输出转为 TeX（通过后端） */
async function convertToTeX(expr) {
    try {
        const resp = await fetch("/api/compute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code: expr, mode: "tex" }),
        });
        const data = await resp.json();
        if (data.success && data.tex) {
            return data.tex;
        }
    } catch (e) {
        // 静默失败
    }
    return null;
}

/** 尝试用 KaTeX 渲染文本 */
function renderMathInText(text) {
    // 如果文本中包含 $$...$$ 或 $...$ 则保持不变
    // 否则尝试整体渲染
    return text;
}

/** 设置状态指示器 */
function setStatus(type) {
    statusDot.classList.remove("error", "busy");
    switch (type) {
        case "busy":
            statusDot.classList.add("busy");
            statusText.textContent = "计算中";
            break;
        case "error":
            statusDot.classList.add("error");
            statusText.textContent = "错误";
            break;
        default:
            statusText.textContent = "就绪";
    }
}

// ============================================================
//  单元格管理
// ============================================================

/** 创建新的计算单元 */
function createCell(code = "", mode = "eval") {
    state.cellCounter++;
    const index = state.cellCounter;

    const cell = document.createElement("div");
    cell.className = "cell";
    cell.dataset.index = index;
    cell.dataset.mode = mode;
    cell.innerHTML = `
        <div class="cell-header">
            <span class="cell-label">In[<span class="cell-index">${index}</span>]:=</span>
            <div class="cell-actions">
                <button class="btn-cell-run" title="运行 (Shift+Enter)">▶</button>
                <button class="btn-cell-delete" title="删除">✕</button>
            </div>
        </div>
        <div class="cell-input-wrap">
            <textarea class="cell-input" placeholder="输入 Mathematica 代码..." rows="2" spellcheck="false"></textarea>
        </div>
        <div class="cell-output-wrap" style="display:none;">
            <div class="cell-output-label">Out[<span class="cell-index">${index}</span>]=</div>
            <div class="cell-output">
                <div class="cell-output-content"></div>
                <div class="cell-output-loading" style="display:none;">
                    <span class="loading-spinner"></span> 计算中...
                </div>
                <div class="cell-output-error" style="display:none;"></div>
            </div>
        </div>
    `;

    // 绑定事件
    const textarea = $(".cell-input", cell);
    const btnRun = $(".btn-cell-run", cell);
    const btnDel = $(".btn-cell-delete", cell);

    textarea.value = code;
    textarea.addEventListener("keydown", (e) => handleCellKeydown(e, cell));
    textarea.addEventListener("input", () => autoResize(textarea));
    btnRun.addEventListener("click", () => executeCell(cell));
    btnDel.addEventListener("click", () => deleteCell(cell));

    notebook.appendChild(cell);

    // 隐藏欢迎信息
    if (welcome) welcome.style.display = "none";

    // 自动聚焦和调整高度
    if (!code) {
        textarea.focus();
    }
    autoResize(textarea);

    return cell;
}

/** 删除单元格 */
function deleteCell(cell) {
    if (state.isBusy) return;
    cell.style.transition = "all 0.2s";
    cell.style.opacity = "0";
    cell.style.transform = "translateX(30px)";
    cell.style.maxHeight = cell.offsetHeight + "px";
    requestAnimationFrame(() => {
        cell.style.maxHeight = "0";
        cell.style.marginBottom = "0";
        cell.style.padding = "0";
        cell.style.borderWidth = "0";
    });
    setTimeout(() => {
        cell.remove();
        reindexCells();
        if ($$(".cell").length === 0 && welcome) {
            welcome.style.display = "";
        }
    }, 200);
}

/** 重新编号所有单元格 */
function reindexCells() {
    $$(".cell").forEach((cell, i) => {
        const idx = i + 1;
        cell.dataset.index = idx;
        $$(".cell-index", cell).forEach(el => el.textContent = idx);
    });
    state.cellCounter = $$(".cell").length;
}

/** 自动调整 textarea 高度 */
function autoResize(textarea) {
    textarea.style.height = "auto";
    const minHeight = textarea.rows ? textarea.rows * 22 : 44;
    textarea.style.height = Math.max(minHeight, textarea.scrollHeight) + "px";
}

/** 键盘事件处理 */
function handleCellKeydown(e, cell) {
    const textarea = $(".cell-input", cell);

    if (e.key === "Enter" && e.shiftKey) {
        e.preventDefault();
        executeCell(cell);
    }
    // Tab 缩进
    if (e.key === "Tab") {
        e.preventDefault();
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        textarea.value = textarea.value.substring(0, start) + "    " + textarea.value.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + 4;
    }
}

// ============================================================
//  执行计算
// ============================================================

async function executeCell(cell) {
    if (state.isBusy) return;

    const textarea = $(".cell-input", cell);
    const code = textarea.value.trim();
    if (!code) return;

    // 判断模式
    let mode = cell.dataset.mode || "eval";
    if (isPlotCode(code)) {
        mode = "plot";
    }

    setStatus("busy");
    state.isBusy = true;
    cell.classList.add("evaluating");

    // 显示输出区
    const outputWrap = $(".cell-output-wrap", cell);
    const outputContent = $(".cell-output-content", cell);
    const outputLoading = $(".cell-output-loading", cell);
    const outputError = $(".cell-output-error", cell);

    outputWrap.style.display = "";
    outputContent.style.display = "none";
    outputLoading.style.display = "";
    outputError.style.display = "none";
    cell.classList.remove("has-error");

    // 清除旧图片
    $$(".output-plot", cell).forEach(el => el.remove());

    try {
        const resp = await fetch("/api/compute", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, mode }),
        });
        const data = await resp.json();

        outputLoading.style.display = "none";

        if (data.success) {
            outputContent.style.display = "";
            outputContent.innerHTML = "";

            if (mode === "plot" && data.image_url) {
                // 显示绘图
                const plotDiv = document.createElement("div");
                plotDiv.className = "output-plot";
                const imgUrl = data.image_url + "?t=" + Date.now();
                plotDiv.innerHTML = `
                    <img src="${imgUrl}" alt="Plot" class="plot-image" loading="lazy">
                    <div class="plot-actions">
                        <a href="${imgUrl}" class="plot-download" download>下载图片</a>
                    </div>
                `;
                outputContent.appendChild(plotDiv);
            } else {
                // 获取 TeX 格式以进行渲染
                const tex = await convertToTeX(code);
                if (tex) {
                    // 用 MathJax 渲染 LaTeX
                    outputContent.innerHTML = '$$' + tex + '$$';
                    try {
                        await MathJax.typesetPromise([outputContent]);
                    } catch (mjErr) {
                        // MathJax 渲染失败，显示原始文本
                        outputContent.textContent = tex;
                    }
                } else {
                    // 无法转换 TeX，显示原始输出
                    outputContent.textContent = data.output || "(无输出)";
                }

                // 同时显示原始 Mathematica 输出（较小字号，灰色）
                if (data.output && data.output.length > 0) {
                    const rawDiv = document.createElement("div");
                    rawDiv.style.cssText = "margin-top: 6px; font-size: 12px; color: var(--text-muted); font-family: var(--font-mono);";
                    rawDiv.textContent = "Raw: " + data.output;
                    outputContent.appendChild(rawDiv);
                }
            }
        } else {
            // 错误
            cell.classList.add("has-error");
            outputError.style.display = "";
            outputError.textContent = "❌ " + (data.error || "未知错误");
        }
    } catch (err) {
        outputLoading.style.display = "none";
        cell.classList.add("has-error");
        outputError.style.display = "";
        outputError.textContent = "❌ 网络错误: " + err.message;
    } finally {
        cell.classList.remove("evaluating");
        setStatus(null);
        state.isBusy = false;
    }
}

// ============================================================
//  示例库
// ============================================================

async function loadExamples() {
    try {
        const resp = await fetch("/api/examples");
        state.examples = await resp.json();
        renderExampleList(state.examples);
    } catch (err) {
        exampleList.innerHTML = '<div class="example-loading">加载示例失败</div>';
    }
}

function renderExampleList(examples) {
    if (!examples.length) {
        exampleList.innerHTML = '<div class="example-empty">无匹配示例</div>';
        return;
    }

    exampleList.innerHTML = examples.map((ex, i) => `
        <div class="example-item" data-index="${i}" data-mode="${ex.mode || 'eval'}">
            <span class="example-title">${escapeHTML(ex.title)}</span>
            <span class="example-desc">${escapeHTML(ex.desc)}</span>
            ${ex.mode === 'plot' ? '<span class="example-badge">📊 绘图</span>' : ''}
        </div>
    `).join("");

    // 绑定点击事件
    $$(".example-item", exampleList).forEach(item => {
        item.addEventListener("click", () => {
            const idx = parseInt(item.dataset.index);
            const ex = state.examples[idx];
            if (ex) {
                const cell = createCell(ex.code, ex.mode || "eval");
                cell.scrollIntoView({ behavior: "smooth", block: "center" });
                // 自动执行
                setTimeout(() => executeCell(cell), 150);
            }
        });
    });
}

function filterExamples(query) {
    const q = query.toLowerCase().trim();
    if (!q) {
        renderExampleList(state.examples);
        return;
    }
    const filtered = state.examples.filter(ex =>
        ex.title.includes(q) || ex.desc.includes(q) || ex.code.toLowerCase().includes(q)
    );
    renderExampleList(filtered);
}

// ============================================================
//  事件监听
// ============================================================

// 全局键盘快捷键
document.addEventListener("keydown", (e) => {
    // Ctrl+N — 新建单元
    if (e.ctrlKey && e.key === "n") {
        e.preventDefault();
        const cell = createCell();
        cell.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    // Ctrl+/ — 切换侧边栏
    if (e.ctrlKey && e.key === "/") {
        e.preventDefault();
        toggleSidebar();
    }
});

// 工具栏按钮
$("#btn-new-cell").addEventListener("click", () => {
    const cell = createCell();
    cell.scrollIntoView({ behavior: "smooth", block: "center" });
});

$("#btn-clear-all").addEventListener("click", () => {
    if (state.isBusy) return;
    const cells = $$(".cell");
    if (cells.length === 0) return;
    if (confirm(`确定要清空所有 ${cells.length} 个计算单元吗？`)) {
        cells.forEach(cell => cell.remove());
        state.cellCounter = 0;
        if (welcome) welcome.style.display = "";
    }
});

$("#btn-toggle-examples").addEventListener("click", toggleSidebar);

$("#btn-new-cell-bottom").addEventListener("click", () => {
    const cell = createCell();
    cell.scrollIntoView({ behavior: "smooth", block: "center" });
});

// 侧边栏搜索
searchInput.addEventListener("input", () => {
    filterExamples(searchInput.value);
});

function toggleSidebar() {
    state.sidebarVisible = !state.sidebarVisible;
    sidebar.classList.toggle("collapsed", !state.sidebarVisible);
    const btn = $("#btn-toggle-examples");
    if (state.sidebarVisible) {
        btn.classList.add("active");
    } else {
        btn.classList.remove("active");
    }
}

// ============================================================
//  AI 助手
// ============================================================

const aiPanel = $("#ai-panel");
const aiMessages = $("#ai-messages");
const aiInput = $("#ai-input");
const aiKeyInput = $("#ai-key-input");
const aiKeyRow = $("#ai-key-row");
const btnAIKeySave = $("#btn-ai-key-save");
const aiStatusDot = $(".ai-status-dot");
const aiStatusText = $("#ai-status-text");
const btnAISend = $("#btn-ai-send");
let aiBusy = false;
let aiAvailable = false;
let userAPIKey = localStorage.getItem("deepseek_api_key") || "";

/** 检查 AI 状态 */
async function checkAIStatus() {
    try {
        const resp = await fetch("/api/ai/status");
        const data = await resp.json();
        aiAvailable = data.available;

        if (aiAvailable) {
            // 服务端已配 Key，输入框折叠但可展开
            aiKeyRow.style.display = "flex";
            aiStatusDot.className = "ai-status-dot ok";
            aiStatusText.textContent = "DeepSeek 就绪";
        } else if (userAPIKey) {
            // 用户手动输入了 Key
            aiKeyRow.style.display = "flex";
            aiKeyInput.value = userAPIKey;
            btnAIKeySave.classList.add("saved");
            btnAIKeySave.textContent = "✅";
            aiAvailable = true;
            aiStatusDot.className = "ai-status-dot ok";
            aiStatusText.textContent = "DeepSeek 就绪 (用户 Key)";
        } else {
            // 需要用户输入 Key
            aiKeyRow.style.display = "flex";
            aiStatusDot.className = "ai-status-dot err";
            aiStatusText.textContent = "需要 API Key";
        }
    } catch (e) {
        aiStatusDot.className = "ai-status-dot err";
        aiStatusText.textContent = "服务不可用";
    }
}

/** 保存用户输入的 API Key */
function saveAPIKey() {
    const key = aiKeyInput.value.trim();
    if (key && key.startsWith("sk-")) {
        userAPIKey = key;
        localStorage.setItem("deepseek_api_key", key);
        btnAIKeySave.classList.add("saved");
        btnAIKeySave.textContent = "✅";
        aiAvailable = true;
        aiStatusDot.className = "ai-status-dot ok";
        aiStatusText.textContent = "DeepSeek 就绪 (用户 Key)";
    }
}
btnAIKeySave.addEventListener("click", saveAPIKey);
aiKeyInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveAPIKey(); }
});

// 初始化 Key 输入框
if (userAPIKey) {
    aiKeyInput.value = userAPIKey;
    btnAIKeySave.classList.add("saved");
    btnAIKeySave.textContent = "✅";
}

/** 从 AI 回复中提取 Mathematica 代码块 */
function extractCodeBlocks(text) {
    const blocks = [];
    const regex = /```mathematica\s*\n([\s\S]*?)```/g;
    let match;
    while ((match = regex.exec(text)) !== null) {
        blocks.push(match[1].trim());
    }
    // 也匹配无语言标记的代码块
    const regex2 = /```\s*\n([\s\S]*?)```/g;
    while ((match = regex2.exec(text)) !== null) {
        const code = match[1].trim();
        if (!blocks.includes(code)) {
            blocks.push(code);
        }
    }
    return blocks;
}

/** 插入代码到新单元 */
function insertCodeToCell(code) {
    const cell = createCell(code);
    cell.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => executeCell(cell), 200);
}

/** 发送 AI 消息 */
async function sendAIMessage() {
    if (aiBusy) return;
    const message = aiInput.value.trim();
    if (!message) return;

    if (!aiAvailable) {
        addAIMessage("system", "❌ DeepSeek API 未配置。请设置环境变量 `DEEPSEEK_API_KEY` 后重启服务。\n\n获取 Key: https://platform.deepseek.com");
        return;
    }

    aiInput.value = "";
    aiInput.style.height = "auto";
    aiBusy = true;
    btnAISend.disabled = true;

    // 显示用户消息
    addAIMessage("user", message);

    // 思考中
    const thinkingEl = addAIMessage("thinking", "思考中...");

    try {
        const resp = await fetch("/api/ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, api_key: userAPIKey }),
        });
        const data = await resp.json();

        // 移除思考中
        thinkingEl.remove();

        if (data.success) {
            const replyEl = addAIMessage("assistant", data.reply);
            // 提取代码块并添加"插入"按钮
            const blocks = extractCodeBlocks(data.reply);
            if (blocks.length > 0) {
                const btnContainer = document.createElement("div");
                btnContainer.style.cssText = "margin-top: 8px; display: flex; flex-wrap: wrap; gap: 6px;";
                blocks.forEach((code, i) => {
                    const btn = document.createElement("button");
                    btn.className = "ai-insert-btn";
                    btn.textContent = i === 0 ? "▶ 插入并运行" : `▶ 插入代码 ${i + 1}`;
                    btn.addEventListener("click", () => insertCodeToCell(code));
                    btnContainer.appendChild(btn);
                });
                const contentEl = $(".ai-msg-content", replyEl);
                if (contentEl) contentEl.appendChild(btnContainer);
            }
        } else {
            addAIMessage("system", "❌ " + data.error);
        }
    } catch (err) {
        thinkingEl.remove();
        addAIMessage("system", "❌ 网络错误: " + err.message);
    } finally {
        aiBusy = false;
        btnAISend.disabled = false;
        aiInput.focus();
    }
}

/** 添加消息到聊天区 */
function addAIMessage(role, text) {
    const div = document.createElement("div");
    div.className = `ai-msg ai-msg-${role}`;

    if (role === "assistant") {
        // 简单的 Markdown 渲染
        let html = text
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            // 代码块
            .replace(/```mathematica\s*\n([\s\S]*?)```/g, '<pre><code>$1</code></pre>')
            .replace(/```(\w*)\s*\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
            // 行内代码
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            // 粗体
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            // 换行
            .replace(/\n\n/g, '</p><p>')
            .replace(/\n/g, '<br>');
        html = '<p>' + html + '</p>';
        div.innerHTML = `<div class="ai-msg-content">${html}</div>`;

        // 用 MathJax 渲染其中的数学公式
        setTimeout(() => {
            if (window.MathJax && MathJax.typesetPromise) {
                MathJax.typesetPromise([div]);
            }
        }, 100);
    } else if (role === "thinking") {
        div.innerHTML = `<div class="ai-msg-content"><span class="loading-spinner"></span> ${text}</div>`;
    } else {
        // system 或 user 消息
        const escaped = text
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/\n/g, '<br>')
            .replace(/`([^`]+)`/g, '<code>$1</code>');
        div.innerHTML = `<div class="ai-msg-content">${escaped}</div>`;
    }

    aiMessages.appendChild(div);
    aiMessages.scrollTop = aiMessages.scrollHeight;
    return div;
}

// AI 输入框事件
aiInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendAIMessage();
    }
});
aiInput.addEventListener("input", () => {
    aiInput.style.height = "auto";
    aiInput.style.height = Math.min(aiInput.scrollHeight, 100) + "px";
});
btnAISend.addEventListener("click", sendAIMessage);

// 工具栏 AI 按钮
$("#btn-toggle-ai").addEventListener("click", toggleAIPanel);

function toggleAIPanel() {
    const visible = !aiPanel.classList.contains("collapsed");
    if (visible) {
        aiPanel.classList.add("collapsed");
        $("#btn-toggle-ai").classList.remove("active");
    } else {
        aiPanel.classList.remove("collapsed");
        $("#btn-toggle-ai").classList.add("active");
    }
}

// Ctrl+H 快捷键
document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.key === "h") {
        e.preventDefault();
        toggleAIPanel();
    }
});

// ============================================================
//  初始化
// ============================================================

function init() {
    loadExamples();
    checkAIStatus();
    // 默认创建一个空单元
    createCell();
}

// 启动
document.addEventListener("DOMContentLoaded", init);
