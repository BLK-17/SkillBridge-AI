@echo off
cd /d "%~dp0"
title SkillBridge final preparation
echo This removes unused tokenizers, removes only stale filelock 4.1 metadata,
echo checks dependencies, and runs the existing clean database snapshot helper.
echo Existing source, user data and the valid ZIP are preserved.
set "SKILLBRIDGE_NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%SKILLBRIDGE_NODE%" (
  echo ERROR: Node.js was not found at "%SKILLBRIDGE_NODE%". Paste this message in chat.
  pause
  exit /b 1
)
echo Preparation folder: %CD%
echo Saving full output in docs\pending-preparation-console.txt
"%SKILLBRIDGE_NODE%" scripts/complete-pending-release.mjs > docs\pending-preparation-console.txt 2>&1
set "SKILLBRIDGE_PREP_EXIT=%ERRORLEVEL%"
type docs\pending-preparation-console.txt
echo Preparation exit code: %SKILLBRIDGE_PREP_EXIT%
pause
exit /b %SKILLBRIDGE_PREP_EXIT%
