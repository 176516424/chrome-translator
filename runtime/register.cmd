@echo off
setlocal
"%~dp0python\python.exe" -I -B "%~dp0register.py" %*
set "rc=%errorlevel%"
if not "%rc%"=="0" echo Registration failed.
if not defined CT2_NO_PAUSE pause
exit /b %rc%
