@echo off
rem Voizy for Windows: double-click to start. The first run installs what it needs (about 1 minute).
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Voizy needs Node.js ^(free^). Opening the download page...
  echo   Install the LTS version, then double-click START.bat again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 0
)

if not exist "node_modules\electron\dist\electron.exe" goto install
if not exist "node_modules\koffi" goto install
goto run

:install
echo.
echo   Setting up Voizy for the first time...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo   Setup failed. Check your internet and try again.
  pause
  exit /b 1
)

:run
start "" "node_modules\electron\dist\electron.exe" . --dashboard
echo.
echo   Voizy is running. Look for the wave icon in the tray, near the clock.
echo   Press Ctrl + Alt + Space anywhere to talk. You can close this window.
timeout /t 6 >nul
