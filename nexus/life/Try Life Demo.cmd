@echo off
setlocal
title Nexus Life - Offline demo
set "NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE%" (
  echo Bundled Node runtime not found. See README.md.
  pause
  exit /b 1
)
"%NODE%" "%~dp0src\server.mjs" --demo --port 0
if errorlevel 1 pause
