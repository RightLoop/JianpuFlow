@echo off
setlocal
if exist "%~dp0.venv\Scripts\python.exe" if exist "%~dp0.local\dolce\dolce-cli-0.9.1-win32-x64\dolce.exe" goto run
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0setup.ps1"
if errorlevel 1 exit /b 1
:run
"%~dp0.venv\Scripts\python.exe" "%~dp0studio.py" %*
