@echo off
rem ASCII only on purpose: cmd.exe misreads UTF-8 Korean text in batch files.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode

rem Reinstall when installed parts do not match package-lock.json (after an update)
node scripts\deps-ok.js
if not errorlevel 1 goto run
:install
echo First run: installing required files. This can take a few minutes...
rem A half-finished Electron download is not repaired by npm install, so remove it first.
if exist "node_modules\electron" rmdir /s /q "node_modules\electron"
call npm install
if errorlevel 1 goto fail
rem npm 12+ skips dependency install scripts, so download the Electron app directly as well.
if not exist "node_modules\electron\dist\electron.exe" call node scripts\install-electron.js
if not exist "node_modules\electron\dist\electron.exe" goto noelectron

:run
echo Starting NR Browser...
rem Tool that writes the name "NR-Browser" and the orange icon into NRBrowser.exe (installed by npm)
if not exist "node_modules\rcedit\bin\rcedit-x64.exe" call npm install --no-audit --no-fund
node scripts\brand-exe.js
rem Use NBrowser.exe (shows as "N-Browser" with the orange icon in Task Manager) when it is ready, else electron.exe.
set "NBEXE=node_modules\electron\dist\electron.exe"
for /f "delims=" %%i in ('node scripts\launch-exe.js') do set "NBEXE=%%i"
rem Open the browser without keeping this console window (engine logs are not shown).
start "" "%NBEXE%" .
exit /b 0

:nonode
echo [ERROR] Node.js is not installed.
echo Install the LTS version from https://nodejs.org , then run this file again.
start "" https://nodejs.org
pause
exit /b 1

:noelectron
echo.
echo [ERROR] Electron could not be downloaded.
echo  1. Check your internet connection.
echo  2. Make sure antivirus or a company firewall is not blocking github.com downloads.
echo  3. Send a screenshot of this window.
pause
exit /b 1

:fail
echo.
echo [ERROR] Something went wrong. Please copy the messages above and send them.
pause
exit /b 1
