@echo off
rem Use the browser from ChatGPT: starts OpenAI Codex (sign in with your ChatGPT account, no API key).
rem Codex reads %USERPROFILE%\.codex\config.toml, where setup-chatgpt.js registers the naver-browser tools. ASCII only on purpose.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node setup-chatgpt.js >nul
echo ============================================================
echo  Naver + Claude Browser - use from ChatGPT (OpenAI Codex)
echo ============================================================
echo  1. The first time, choose "Sign in with ChatGPT".
echo     Chrome opens - sign in with your ChatGPT account there.
echo  2. Then type what you want, for example:
echo     search the weather on Naver with naver-browser
echo     (Korean is fine.) Allow the tool when it asks.
echo  3. Keep this window open while you use it. Close it to stop.
echo ============================================================
if not exist "%USERPROFILE%\NaverBrowserChat" mkdir "%USERPROFILE%\NaverBrowserChat"
where codex >nul 2>nul
if errorlevel 1 goto install
goto run
:install
echo (Installing Codex the first time. This can take 1-2 minutes...)
call npm install -g @openai/codex
where codex >nul 2>nul
if errorlevel 1 goto npx
:run
cd /d "%USERPROFILE%\NaverBrowserChat"
call codex
goto end
:npx
cd /d "%USERPROFILE%\NaverBrowserChat"
call npx -y @openai/codex
:end
pause
exit /b 0
:nonode
echo Node.js is not installed. Install it from https://nodejs.org and try again.
pause
exit /b 1
