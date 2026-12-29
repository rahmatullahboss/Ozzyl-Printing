@echo off
title Mudron Print Agent Installer v1.4.0
set "SERVER_URL=__SERVER_URL__"
if "%SERVER_URL%"=="__SERVER_URL__" set "SERVER_URL=http://localhost:3000"

set "INSTALL_DIR=%APPDATA%\MudronAgent"
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

if exist "%~dp0mudron-agent.ps1" (
  echo [1/3] Installing local Mudron Print Agent package...
  copy /Y "%~dp0mudron-agent.ps1" "%INSTALL_DIR%\mudron-agent.ps1" >nul
) else (
  echo [1/3] Downloading Mudron Print Agent for Windows...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri '%SERVER_URL%/api/agent/download/ps1' -OutFile '%INSTALL_DIR%\mudron-agent.ps1' -UseBasicParsing"
)

if not exist "%INSTALL_DIR%\mudron-agent.ps1" (
  echo Failed to install mudron-agent.ps1. Please check your internet connection.
  pause
  exit /b 1
)

echo [2/3] Creating Desktop and Startup shortcuts...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $s1 = $ws.CreateShortcut($desk + '\Mudron.lnk'); $s1.TargetPath = 'powershell.exe'; $s1.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"' + '%INSTALL_DIR%\mudron-agent.ps1' + '\"'; $s1.WorkingDirectory = '%INSTALL_DIR%'; $s1.Save(); $start = [Environment]::GetFolderPath('Startup'); $s2 = $ws.CreateShortcut($start + '\MudronAgent.lnk'); $s2.TargetPath = $s1.TargetPath; $s2.Arguments = $s1.Arguments; $s2.WorkingDirectory = $s1.WorkingDirectory; $s2.Save();"

echo [3/3] Launching Mudron Print Agent...
echo NOTE: Active subscription and 6-character pairing code from your Mudron Dashboard are required to activate.
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%INSTALL_DIR%\mudron-agent.ps1"
echo Done! Mudron Agent is now installed and running.
pause
