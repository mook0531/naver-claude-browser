@echo off
rem Connect the browser to the ChatGPT desktop app (writes %USERPROFILE%\.codex\config.toml). ASCII only on purpose.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node setup-chatgpt.js
pause
exit /b 0
:nonode
echo Node.js is not installed. Install it from https://nodejs.org and try again.
pause
exit /b 1
