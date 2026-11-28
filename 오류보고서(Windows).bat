@echo off
rem Collects error logs into a report file on the Desktop. ASCII only on purpose.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  pause
  exit /b 1
)
node report-cli.js
pause
