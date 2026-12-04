@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0local-stack.ps1" %*
set "EXITCODE=%ERRORLEVEL%"
exit /b %EXITCODE%
