@echo off
title JianpuFlow
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" goto setup
if not exist ".local\dolce\dolce-cli-0.9.1-win32-x64\dolce.exe" goto setup
goto run
:setup
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0setup.ps1"
if errorlevel 1 goto failed
:run
if /i "%~x1"==".jianpuflow" goto project
if /i "%~x1"==".sim2midi" goto project
".venv\Scripts\python.exe" studio.py
goto done
:project
".venv\Scripts\python.exe" studio.py --project "%~f1"
:done
if not errorlevel 1 exit /b
:failed
pause
