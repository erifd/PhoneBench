@echo off
rem Builds Phonebench.exe, a single file that runs without Node or this folder.
setlocal
cd /d "%~dp0"
title Building Phonebench.exe

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install it from https://nodejs.org and run this again.
  goto failed
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=12)?0:1)"
if errorlevel 1 (
  echo Your Node.js is too old. Install version 22.12 or newer from https://nodejs.org
  goto failed
)

echo.
echo [1/3] Getting what Phonebench needs...
call npm install --no-fund --no-audit
if errorlevel 1 goto failed

echo.
echo [2/3] Building the exe. The first time takes a few minutes...
set CSC_IDENTITY_AUTO_DISCOVERY=false
call npm run dist
if errorlevel 1 goto failed
if not exist "dist\Phonebench.exe" goto failed

echo.
echo [3/3] Copying it here...
copy /y "dist\Phonebench.exe" "Phonebench.exe" >nul
if errorlevel 1 (
  echo Could not replace Phonebench.exe. Close Phonebench and run this again.
  goto failed
)

echo.
echo Done: %~dp0Phonebench.exe
explorer /select,"%~dp0Phonebench.exe"
pause
exit /b 0

:failed
echo.
echo The exe was not built. The reason is in the text above.
pause
exit /b 1
