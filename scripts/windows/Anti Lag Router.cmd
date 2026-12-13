@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 20 ou superior para abrir o Anti Lag Router.
  pause
  exit /b 1
)
set "DATA=%LOCALAPPDATA%\Anti Lag Router"
if not exist "%DATA%" mkdir "%DATA%"
if not exist "%DATA%\routes.json" copy "config\routes.example.json" "%DATA%\routes.json" >nul
node.exe src\panel.js --port 8788 --open --config "%DATA%\routes.json"
if errorlevel 1 pause
