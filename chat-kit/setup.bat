@echo off
rem First-time setup of SysON with the chat panel. "setup --check" only reports what is missing.
rem Node.js runs the kit; the first setup installs it when it is missing.
where node >nul 2>&1 && (set "NODE=node") || (set "NODE=%ProgramFiles%\nodejs\node.exe")
if not exist "%NODE%" if not "%NODE%"=="node" (echo Installing Node.js ... & winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements --silent)
"%NODE%" "%~dp0setup\kit.mjs" setup %*
if errorlevel 1 pause
