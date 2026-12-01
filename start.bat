@echo off
setlocal
cd /d "%~dp0"
if not exist "dist\app.cjs" (
  echo Building...
  call npm run build
)
where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed. Please install Node.js v20+ from https://nodejs.org/
  pause
  exit /b 1
)
node dist\app.cjs %*
if %errorlevel% neq 0 pause