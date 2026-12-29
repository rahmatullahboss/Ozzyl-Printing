@echo off
title Ozil Printing Agent Installer v1.4.0
set "SERVER_URL=__SERVER_URL__"
if "%SERVER_URL%"=="__SERVER_URL__" set "SERVER_URL=http://localhost:3000"

set "INSTALL_DIR=%APPDATA%\OzilPrintAgent"
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

if exist "%~dp0SumatraPDF.exe" (
  echo [1/4] Installing bundled SumatraPDF engine...
  copy /Y "%~dp0SumatraPDF.exe" "%INSTALL_DIR%\SumatraPDF.exe" >nul
)

if exist "%~dp0Ozil-Print-Agent-v1.4.0.exe" (
  echo [2/4] Installing Ozil Printing Agent executable...
  copy /Y "%~dp0Ozil-Print-Agent-v1.4.0.exe" "%INSTALL_DIR%\Ozil-Print-Agent.exe" >nul
  echo [3/4] Creating Desktop and Startup shortcuts...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $s1 = $ws.CreateShortcut($desk + '\Ozil Printing.lnk'); $s1.TargetPath = '%INSTALL_DIR%\Ozil-Print-Agent.exe'; $s1.WorkingDirectory = '%INSTALL_DIR%'; $s1.Save(); $start = [Environment]::GetFolderPath('Startup'); $s2 = $ws.CreateShortcut($start + '\OzilPrintAgent.lnk'); $s2.TargetPath = $s1.TargetPath; $s2.WorkingDirectory = $s1.WorkingDirectory; $s2.Save();"
  echo [4/4] Launching Ozil Printing Agent...
  echo NOTE: Active subscription and 6-character pairing code from your Ozil Dashboard are required to activate.
  start "" "%INSTALL_DIR%\Ozil-Print-Agent.exe"
  echo Done! Ozil Printing Agent is now installed and running.
  pause
  exit /b 0
)

if exist "%~dp0ozil-agent.ps1" (
  echo [2/4] Installing local Ozil Printing Agent package...
  copy /Y "%~dp0ozil-agent.ps1" "%INSTALL_DIR%\ozil-agent.ps1" >nul
) else (
  echo [2/4] Downloading Ozil Printing Agent for Windows...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri '%SERVER_URL%/api/agent/download/ps1' -OutFile '%INSTALL_DIR%\ozil-agent.ps1' -UseBasicParsing"
)

if not exist "%INSTALL_DIR%\ozil-agent.ps1" (
  echo Failed to install ozil-agent.ps1. Please check your internet connection.
  pause
  exit /b 1
)

echo [3/4] Creating Desktop and Startup shortcuts...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $s1 = $ws.CreateShortcut($desk + '\Ozil Printing.lnk'); $s1.TargetPath = 'powershell.exe'; $s1.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"' + '%INSTALL_DIR%\ozil-agent.ps1' + '\"'; $s1.WorkingDirectory = '%INSTALL_DIR%'; $s1.Save(); $start = [Environment]::GetFolderPath('Startup'); $s2 = $ws.CreateShortcut($start + '\OzilPrintAgent.lnk'); $s2.TargetPath = $s1.TargetPath; $s2.Arguments = $s1.Arguments; $s2.WorkingDirectory = $s1.WorkingDirectory; $s2.Save();"

echo [4/4] Launching Ozil Printing Agent...
echo NOTE: Active subscription and 6-character pairing code from your Ozil Dashboard are required to activate.
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%INSTALL_DIR%\ozil-agent.ps1"
echo Done! Ozil Printing Agent is now installed and running.
pause
