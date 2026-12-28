@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 from https://nodejs.org/
  pause
  exit /b 1
)
if not defined PORT set PORT=3000
echo Open http://127.0.0.1:%PORT%/ in your browser. Stop the server with Ctrl+C.
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>=24||m===22&&n>=13?0:1)"
if errorlevel 1 (
  echo Using Node.js 24 from the npm cache. An internet connection may be needed on the first run.
  call npm.cmd exec --yes --package=node@24.14.0 -- node server.js
) else (
  node server.js
)
if errorlevel 1 pause
