@echo off
setlocal
cd /d "%~dp0"
"node-v26.11.1-win-x64\node.exe" --experimental-strip-types start.cjs --open
if errorlevel 1 pause
endlocal
