@echo off
cd /d "%~dp0"
set "TRASH_PYTHON=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not exist "%TRASH_PYTHON%" set "TRASH_PYTHON=python"
if not exist "node_modules\quickjs-emscripten-core\package.json" (
  echo Dependencies not installed. Run npm ci --ignore-scripts --no-audit --no-fund
  pause
  exit /b 1
)
node browser.cjs
