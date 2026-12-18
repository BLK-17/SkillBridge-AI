@echo off
setlocal
cd /d "%~dp0"
echo Preparing the original local database for the final private ZIP.
echo This does not reset data or change firewall settings.
node "%~dp0scripts\prepare-release-snapshot.mjs"
set "SNAPSHOT_RESULT=%ERRORLEVEL%"
echo.
pause
exit /b %SNAPSHOT_RESULT%
