@echo off
cd /d "%~dp0" || exit /b 1
node "%~dp0src\server.ts" --open
if errorlevel 1 pause
