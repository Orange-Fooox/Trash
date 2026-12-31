@echo off
cd /d "%~dp0"
set "TRASH_PYTHON=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not exist "%TRASH_PYTHON%" set "TRASH_PYTHON=python"
node browser.cjs
