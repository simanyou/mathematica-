"""
Mathematica 符号计算 Web 应用
后端: Flask + WolframScript
"""

import subprocess
import tempfile
import os
import re
import base64
import hashlib
from pathlib import Path
from flask import Flask, request, jsonify, send_from_directory

app = Flask(__name__, static_folder="static", static_url_path="")

# ============================================================
#  自动检测 WolframScript
# ============================================================
def _find_wolframscript():
    """自动查找 wolframscript，支持多平台"""
    # 1) 检查 PATH 环境变量
    import shutil as _shutil
    for name in ["wolframscript", "wolframscript.exe", "WolframKernel"]:
        path = _shutil.which(name)
        if path:
            return path

    # 2) 常见安装路径
    candidates = [
        # Windows
        r"C:\Program Files\Wolfram Research\WolframScript\wolframscript.exe",
        r"C:\Program Files (x86)\Wolfram Research\WolframScript\wolframscript.exe",
        # Linux
        "/usr/local/bin/wolframscript",
        "/usr/bin/wolframscript",
        # macOS
        "/Applications/WolframScript.app/Contents/MacOS/WolframScript",
        "/usr/local/bin/wolframscript",
    ]
    for p in candidates:
        if Path(p).exists():
            return p

    # 3) 最后的 fallback
    return "wolframscript"

WOLFRAMSCRIPT = _find_wolframscript()
PLOT_DIR = Path(__file__).parent / "static" / "plots"
PLOT_DIR.mkdir(parents=True, exist_ok=True)

# ============================================================
#  辅助函数
# ============================================================

def run_mathematica(code: str, timeout: int = 30) -> dict:
    """执行 Mathematica 代码并返回结果"""
    try:
        result = subprocess.run(
            [WOLFRAMSCRIPT, "-code", code],
            capture_output=True, text=True,
            timeout=timeout,
            encoding="utf-8", errors="replace",
        )
        stdout = result.stdout.strip()
        stderr = result.stderr.strip()

        if result.returncode != 0 and not stdout:
            return {"success": False, "error": stderr or f"Exit code {result.returncode}", "output": ""}

        return {"success": True, "output": stdout, "error": stderr if stderr else None}
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "计算超时（30秒）", "output": ""}
    except FileNotFoundError:
        return {"success": False, "error": "未找到 WolframScript，请确认已安装 Wolfram Engine", "output": ""}
    except Exception as e:
        return {"success": False, "error": str(e), "output": ""}


def get_tex_form(expr: str) -> str:
    """将 Mathematica 表达式转换为 TeXForm"""
    wrapper = (
        'ExportString[ToExpression["'
        + expr.replace('\\', '\\\\').replace('"', '\\"')
        + '"], "TeXFragment"]'
    )
    result = run_mathematica(wrapper)
    if result["success"]:
        tex = result["output"].strip()
        tex = tex.replace("\\\n", "")
        return tex
    return expr


def sanitize_filename(s: str) -> str:
    """生成安全的文件名"""
    h = hashlib.md5(s.encode()).hexdigest()[:12]
    return f"plot_{h}.png"


# ============================================================
#  API 路由
# ============================================================

@app.route("/")
def index():
    return send_from_directory("static", "index.html")


@app.route("/api/compute", methods=["POST"])
def compute():
    """
    执行 Mathematica 计算
    请求体: {"code": "Integrate[x^2, x]", "mode": "eval"|"tex"|"plot"}
    """
    data = request.get_json()
    if not data or "code" not in data:
        return jsonify({"success": False, "error": "缺少 code 参数"})

    code = data["code"].strip()
    mode = data.get("mode", "eval")

    if not code:
        return jsonify({"success": False, "error": "代码为空"})

    if mode == "plot":
        return handle_plot(code)
    elif mode == "tex":
        return handle_tex(code)
    else:
        return handle_eval(code)


def handle_eval(code: str) -> dict:
    """普通计算模式"""
    # 对多条语句，逐条执行并捕获最后结果
    lines = [l for l in code.split("\n") if l.strip()]
    if not lines:
        return jsonify({"success": False, "error": "无有效输入"})

    result = run_mathematica(code)
    return jsonify(result)


def handle_tex(code: str) -> dict:
    """返回 TeX 格式"""
    # 转义可能存在的双引号
    escaped = code.replace('\\', '\\\\').replace('"', '\\"')
    wrapper = 'ExportString[' + escaped + ', "TeXFragment"]'
    result = run_mathematica(wrapper)
    if result["success"]:
        tex = result["output"].strip()
        # 去除 Mathematica 的 \[ \] 定界符
        tex = re.sub(r"^\\\[", "", tex)
        tex = re.sub(r"\\\]$", "", tex)
        # 清理多余的换行：将 TeX 中的换行替换为空格
        tex = re.sub(r"\s*\n\s*", " ", tex)
        tex = tex.strip()
        return jsonify({"success": True, "tex": tex, "error": result.get("error")})
    return jsonify(result)


def handle_plot(code: str) -> dict:
    """绘图模式 — 生成图片并返回 URL"""
    import shutil

    fname = sanitize_filename(code)
    filepath = PLOT_DIR / fname

    # 使用临时目录（ASCII 路径），避免中文路径问题
    tmp_dir = Path(tempfile.gettempdir()) / "mma_plots"
    tmp_dir.mkdir(parents=True, exist_ok=True)
    tmp_path = tmp_dir / fname

    # 如果缓存已存在，直接返回
    if filepath.exists():
        return jsonify({
            "success": True,
            "image_url": f"/plots/{fname}",
            "output": "绘图完成（缓存）",
        })

    wrapper = (
        'Export["' + tmp_path.as_posix() + '", ' + code
        + ', ImageResolution -> 144];\n"OK"'
    )
    result = run_mathematica(wrapper, timeout=30)
    if result["success"] and tmp_path.exists():
        # 复制到静态目录
        shutil.copy2(str(tmp_path), str(filepath))
        tmp_path.unlink()  # 删除临时文件
        return jsonify({
            "success": True,
            "image_url": f"/plots/{fname}",
            "output": "绘图完成",
        })
    return jsonify({
        "success": False,
        "error": result.get("error", "绘图失败"),
    })


@app.route("/api/session", methods=["POST"])
def session_compute():
    """
    会话模式 — 允许连续计算，保留上下文
    """
    data = request.get_json()
    history = data.get("history", [])  # 之前的输入列表
    current = data.get("code", "")

    # 构建完整会话代码
    full_code = "\n".join(history + [current])
    result = run_mathematica(full_code)
    return jsonify(result)


@app.route("/api/examples", methods=["GET"])
def get_examples():
    """返回示例代码"""
    examples = [
        {
            "title": "不定积分",
            "code": "Integrate[x^3 * Sin[x], x]",
            "desc": "计算 ∫ x³ sin(x) dx"
        },
        {
            "title": "定积分",
            "code": "Integrate[Exp[-x^2], {x, -Infinity, Infinity}]",
            "desc": "高斯积分 ∫₋∞^∞ e^(-x²) dx"
        },
        {
            "title": "求导",
            "code": "D[x^5 * Log[x], {x, 2}]",
            "desc": "对 x⁵ ln(x) 求二阶导数"
        },
        {
            "title": "因式分解",
            "code": "Factor[x^6 - 1]",
            "desc": "分解 x⁶ - 1"
        },
        {
            "title": "展开",
            "code": "Expand[(a + b + c)^4]",
            "desc": "展开 (a+b+c)⁴"
        },
        {
            "title": "化简",
            "code": "Simplify[(x^2 - 1)/(x - 1)]",
            "desc": "化简有理式"
        },
        {
            "title": "三角化简",
            "code": "TrigReduce[Sin[x]^4]",
            "desc": "简化 sin⁴(x)"
        },
        {
            "title": "解方程",
            "code": "Solve[x^3 - 6*x^2 + 11*x - 6 == 0, x]",
            "desc": "解 x³ - 6x² + 11x - 6 = 0"
        },
        {
            "title": "解微分方程",
            "code": "DSolve[y''[x] + y[x] == 0, y[x], x]",
            "desc": "解 y'' + y = 0"
        },
        {
            "title": "级数展开",
            "code": "Series[Sin[x], {x, 0, 10}]",
            "desc": "sin(x) 在 x=0 处的泰勒展开"
        },
        {
            "title": "极限",
            "code": "Limit[(Sin[x] - x)/x^3, x -> 0]",
            "desc": "求 lim (sin(x)-x)/x³"
        },
        {
            "title": "矩阵运算",
            "code": "Eigenvalues[{{1, 2, 3}, {4, 5, 6}, {7, 8, 9}}]",
            "desc": "计算 3×3 矩阵的特征值"
        },
        {
            "title": "拉普拉斯变换",
            "code": "LaplaceTransform[t^3 * Exp[2*t], t, s]",
            "desc": "L{t³ e^(2t)}"
        },
        {
            "title": "求和",
            "code": "Sum[1/k^2, {k, 1, Infinity}]",
            "desc": "∑ 1/k² (Basel 问题)"
        },
        {
            "title": "绘图",
            "code": "Plot[{Sin[x], Cos[x]}, {x, -2*Pi, 2*Pi}, PlotLegends -> {Sin, Cos}, PlotStyle -> {Red, Blue}]",
            "desc": "绘制 sin(x) 和 cos(x)",
            "mode": "plot"
        },
        {
            "title": "3D 绘图",
            "code": "Plot3D[Sin[x]*Cos[y], {x, -Pi, Pi}, {y, -Pi, Pi}, ColorFunction -> \"Rainbow\"]",
            "desc": "3D 曲面图",
            "mode": "plot"
        },
    ]
    return jsonify(examples)


# ============================================================
#  DeepSeek AI 助手接口
# ============================================================

# DeepSeek API 配置（与 OpenAI 兼容）
# 优先级: 环境变量 > .deepseek_key 文件 > 请求中传入
DEEPSEEK_API_KEY = os.environ.get("DEEPSEEK_API_KEY", "")
if not DEEPSEEK_API_KEY:
    key_file = Path(__file__).parent / ".deepseek_key"
    if key_file.exists():
        DEEPSEEK_API_KEY = key_file.read_text().strip()
DEEPSEEK_BASE_URL = "https://api.deepseek.com/v1"


def _get_api_key(request_key=None):
    """获取有效的 API Key，支持从请求传入"""
    if request_key and request_key.strip():
        return request_key.strip()
    return DEEPSEEK_API_KEY

SYSTEM_PROMPT = """你是一个 Mathematica / Wolfram 语言专家助手。你的任务是：
1. 将用户的自然语言数学问题翻译为准确的 Mathematica 代码
2. 解释 Mathematica 代码的作用
3. 帮助用户理解和修正 Mathematica 代码中的错误

回复格式要求：
- 用 Markdown 格式回复
- 代码块用 ```mathematica 标记
- 每次回复必须包含至少一段可执行的 Mathematica 代码
- 代码中不要包含注释，保持简洁
- 如果用户问的是数学计算问题，直接给出对应的 Mathematica 代码
- 简短解释代码做了什么

常用 Mathematica 函数参考：
- 积分: Integrate[f, x] 或 Integrate[f, {x, a, b}]
- 求导: D[f, x] 或 D[f, {x, n}]
- 解方程: Solve[eq, x] 或 NSolve[eq, x]
- 微分方程: DSolve[deq, y[x], x]
- 极限: Limit[f, x -> a]
- 级数: Series[f, {x, x0, n}]
- 求和: Sum[f, {k, a, b}]
- 化简: Simplify[expr] / FullSimplify[expr]
- 展开: Expand[expr] / Factor[expr]
- 矩阵: Det, Inverse, Eigenvalues, Transpose
- 绘图: Plot[f, {x, a, b}] / Plot3D[f, {x, a, b}, {y, c, d}]
- 变换: LaplaceTransform, FourierTransform
"""


@app.route("/api/ai", methods=["POST"])
def ai_chat():
    """DeepSeek AI 助手"""
    data = request.get_json()
    if not data or "message" not in data:
        return jsonify({"success": False, "error": "缺少 message 参数"})

    user_message = data["message"].strip()
    if not user_message:
        return jsonify({"success": False, "error": "消息为空"})

    # 获取 API Key：优先请求中传入，其次服务端配置
    api_key = _get_api_key(data.get("api_key", ""))
    if not api_key:
        return jsonify({
            "success": False,
            "error": "未配置 API Key。请在右侧 AI 面板中输入 DeepSeek API Key，或设置环境变量。\n\n获取 Key: https://platform.deepseek.com",
        })

    try:
        import urllib.request
        import json as _json

        req_body = _json.dumps({
            "model": "deepseek-chat",
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_message},
            ],
            "temperature": 0.3,
            "max_tokens": 2048,
            "stream": False,
        }).encode("utf-8")

        req = urllib.request.Request(
            f"{DEEPSEEK_BASE_URL}/chat/completions",
            data=req_body,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
        )

        with urllib.request.urlopen(req, timeout=60) as resp:
            result = _json.loads(resp.read().decode("utf-8"))

        reply = result["choices"][0]["message"]["content"]
        return jsonify({"success": True, "reply": reply})

    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        return jsonify({"success": False, "error": f"API 错误 ({e.code}): {err_body}"})
    except Exception as e:
        return jsonify({"success": False, "error": f"请求失败: {str(e)}"})


@app.route("/api/ai/status", methods=["GET"])
def ai_status():
    """检查 AI 助手是否可用"""
    if DEEPSEEK_API_KEY:
        return jsonify({"available": True, "message": "DeepSeek API 已配置"})
    return jsonify({"available": False, "message": "未配置 DEEPSEEK_API_KEY"})


# ============================================================
#  启动
# ============================================================

if __name__ == "__main__":
    print("=" * 55)
    print("  Mathematica 符号计算 Web 应用")
    print("  打开浏览器访问: http://127.0.0.1:5000")
    print("=" * 55)
    import socket
    hostname = socket.gethostname()
    local_ip = socket.gethostbyname(hostname)
    print(f"  局域网地址: http://{local_ip}:5000")
    print("=" * 55)
    app.run(debug=True, host="0.0.0.0", port=5000)
