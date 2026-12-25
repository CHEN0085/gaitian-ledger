@echo off
chcp 65001 >nul
title 剩下的额度 · REMAINDER 本地主权账本
cd /d "%~dp0"
echo ========================================================
echo   剩下的额度 · REMAINDER (Local Sovereign Ledger)
echo   数据仅保存在本机 data\ 目录，仅监听 127.0.0.1
echo ========================================================
node src/server.ts --open
pause
