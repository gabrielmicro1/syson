@echo off
rem SysON with the chat panel. Double-click for a menu, or: syson-chat.bat start ^| stop ^| new ^| fork ^| update ^| reimport [options]
where node >nul 2>&1 && (set "NODE=node") || (set "NODE=%ProgramFiles%\nodejs\node.exe")
set "CMD=%~1"
if not "%CMD%"=="" goto run
echo SysON chat
echo   1  Start          SysON, the chat bridge, then the browser
echo   2  Stop           the bridge and SysON (projects are kept)
echo   3  New model      a new model from scratch, with its SysON project
echo   4  Fork a model   a copy of a model (with its history) to make new tasks from it
echo   5  Update         the kit and the SysON image, then restart
echo   6  Reimport       rebuild the SysON projects from the .sysml files
set /p "N=Choose 1-6: "
if "%N%"=="1" set "CMD=start"
if "%N%"=="2" set "CMD=stop"
if "%N%"=="3" set "CMD=new"
if "%N%"=="4" set "CMD=fork"
if "%N%"=="5" set "CMD=update"
if "%N%"=="6" set "CMD=reimport"
if "%CMD%"=="" exit /b 1
"%NODE%" "%~dp0setup\kit.mjs" %CMD%
goto end
:run
"%NODE%" "%~dp0setup\kit.mjs" %*
:end
if errorlevel 1 pause
