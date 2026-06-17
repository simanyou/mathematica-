# Mathematica 符号计算 Web 应用

基于本地 **Wolfram Engine**（WolframScript）的符号计算 Web 界面，支持积分、微分、方程、极限、级数、矩阵、绘图等。可选接入 **DeepSeek AI** 实现自然语言生成 Mathematica 代码。

## 快速开始

### 1. 环境要求

- **Wolfram Engine**（或 Mathematica）— 提供符号计算能力
- **Python 3.8+** — 运行 Web 服务

### 2. 启动

**双击 `启动.bat`**（Windows），或终端执行：

```bash
pip install flask
python app.py
```

浏览器自动打开 `http://127.0.0.1:5000`

### 3. AI 助手（可选）

在网页右侧面板输入 [DeepSeek API Key](https://platform.deepseek.com)（`sk-...`），即可用自然语言生成 Mathematica 代码。

## 功能

| 运算 | 示例 |
|------|------|
| 不定积分 | `Integrate[x^3 Sin[x], x]` |
| 定积分 | `Integrate[Exp[-x^2], {x, -∞, ∞}]` |
| 求导 | `D[x^5 Log[x], {x, 2}]` |
| 极限 | `Limit[Sin[x]/x, x -> 0]` |
| 级数 | `Series[Sin[x], {x, 0, 10}]` |
| 解方程 | `Solve[x^3 - 6x^2 + 11x - 6 == 0, x]` |
| 微分方程 | `DSolve[y''[x] + y[x] == 0, y[x], x]` |
| 矩阵 | `Eigenvalues[{{1,2},{3,4}}]` |
| 2D 绘图 | `Plot[Sin[x], {x, -Pi, Pi}]` |
| 3D 绘图 | `Plot3D[Sin[x]Cos[y], {x,-Pi,Pi}, {y,-Pi,Pi}]` |
| Laplace 变换 | `LaplaceTransform[t^3 E^(2t), t, s]` |

## 快捷键

| 快捷键 | 功能 |
|--------|------|
| `Shift + Enter` | 执行计算 |
| `Ctrl + N` | 新建单元 |
| `Ctrl + /` | 切换示例库 |
| `Ctrl + H` | 切换 AI 助手 |

## 文件结构

```
MMA/
├── 启动.bat            # 双击启动
├── app.py              # Flask 后端
├── requirements.txt    # Python 依赖
├── 操作步骤.pdf         # 详细使用指南
├── static/
│   ├── index.html      # 前端页面
│   ├── style.css       # 样式
│   ├── script.js       # 交互逻辑
│   └── plots/          # 绘图缓存
└── .gitignore
```

## FAQ

**Q: 是云端服务吗？**  
A: 不是。符号计算完全在你的电脑上通过本地 Wolfram Engine 完成。只有 AI 助手功能需要联网调用 DeepSeek API（可选）。

**Q: 手机能用吗？**  
A: 能。启动后 `地址.txt` 里会显示局域网地址，手机连同一 WiFi 即可访问。

**Q: 需要 Mathematica 许可证吗？**  
A: Wolfram Engine 对个人开发者免费。也可用完整 Mathematica。
