@echo off
chcp 65001 >nul
title Mathematica 符号计算

cd /d "%~dp0"

echo.
echo ===============================================
echo   Mathematica 符号计算 Web 应用
echo ===============================================
echo.

REM 检查并安装 flask
python -c "import flask" 2>nul
if %errorlevel% neq 0 (
    echo [*] 正在安装 Flask...
    pip install flask -q
    echo [√] Flask 安装完成
    echo.
)

REM 获取本机 IP
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /i "IPv4"') do (
    set LOCAL_IP=%%a
    goto :got_ip
)
:got_ip
set LOCAL_IP=%LOCAL_IP: =%

REM 写入地址文件
(
echo ===============================================
echo   Mathematica 符号计算 Web 应用
echo ===============================================
echo.
echo  [电脑端] 在浏览器打开:
echo    http://127.0.0.1:5000
echo.
echo  [手机端] 在浏览器打开:
echo    http://%LOCAL_IP%:5000
echo.
echo  [注意] 手机需连接同一 WiFi
echo.
echo  DeepSeek AI 助手: 请在网页右侧输入 API Key
echo  [获取] https://platform.deepseek.com
echo ===============================================
)>地址.txt

REM 打开地址文件
start 地址.txt

REM 打开浏览器
start http://127.0.0.1:5000

echo [√] 服务启动中...
echo.

REM 启动 Flask
python app.py

pause
