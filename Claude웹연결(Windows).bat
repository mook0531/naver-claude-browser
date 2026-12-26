@echo off
rem Start a Claude Code session on this PC that you can use from claude.ai (web/phone) via Remote Control.
rem The naver-browser tools installed by the installer are available in that session. ASCII only on purpose.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
echo ============================================================
echo  Naver + Claude Browser - use from claude.ai (Remote Control)
echo ============================================================
echo  1. If asked, sign in with the same Claude account as claude.ai.
echo  2. Open claude.ai/code (or the Claude app) on any device.
echo     This PC session appears in the list. Open it and ask:
echo     search the weather on Naver.
echo  3. Keep this window open while you use it. Close it to stop.
echo ============================================================
where claude >nul 2>nul
if errorlevel 1 goto npx
claude remote-control
goto end
:npx
echo (Downloading Claude Code the first time. This can take 1-2 minutes...)
call npx -y @anthropic-ai/claude-code remote-control
:end
pause
exit /b 0
:nonode
echo Node.js is not installed. Install it from https://nodejs.org and try again.
pause
exit /b 1
