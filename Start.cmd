@echo off
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto setup
if not exist ".local\dolce\dolce-cli-0.9.1-win32-x64\dolce.exe" goto setup
goto run
:setup
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0setup.ps1"
if errorlevel 1 goto failed
:run
".venv\Scripts\python.exe" studio.py
if not errorlevel 1 exit /b
:failed
pause
