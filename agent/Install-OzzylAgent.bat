@echo off
title Ozzyl Printing Agent Installer / Updater v1.2.2
set "SERVER_URL=__SERVER_URL__"
if "%SERVER_URL:~0,2%"=="__" set "SERVER_URL=https://printing.ozzyl.com"

set "INSTALL_DIR=%APPDATA%\OzzylPrintAgent"
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

echo [0/4] Stopping all running Ozzyl Printing Agent instances (keeping saved pairing config)...
taskkill /F /IM Ozzyl-Print-Agent.exe >nul 2>&1
taskkill /F /IM Ozzyl-Print-Agent-v1.0.0.exe >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process | Where-Object { ($_.Name -match 'Ozzyl-Print-Agent') -or ($_.CommandLine -match 'ozzyl-agent\.ps1') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1
timeout /t 1 /nobreak >nul

if exist "%~dp0SumatraPDF.exe" (
  echo [1/4] Installing bundled SumatraPDF engine...
  copy /Y "%~dp0SumatraPDF.exe" "%INSTALL_DIR%\SumatraPDF.exe" >nul
)

if exist "%~dp0Ozzyl-Print-Agent-v1.0.0.exe" (
  echo [2/4] Installing Ozzyl Printing Agent executable...
  copy /Y "%~dp0Ozzyl-Print-Agent-v1.0.0.exe" "%INSTALL_DIR%\Ozzyl-Print-Agent.exe" >nul
  echo [3/4] Creating Desktop and Startup shortcuts...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $s1 = $ws.CreateShortcut($desk + '\Ozzyl Printing.lnk'); $s1.TargetPath = '%INSTALL_DIR%\Ozzyl-Print-Agent.exe'; $s1.WorkingDirectory = '%INSTALL_DIR%'; $s1.Save(); $start = [Environment]::GetFolderPath('Startup'); $s2 = $ws.CreateShortcut($start + '\OzzylPrintAgent.lnk'); $s2.TargetPath = $s1.TargetPath; $s2.WorkingDirectory = $s1.WorkingDirectory; $s2.Save();"
  echo [4/4] Launching Ozzyl Printing Agent...
  echo NOTE: Active subscription and 6-character pairing code from your Ozzyl Dashboard are required to activate.
  start "" "%INSTALL_DIR%\Ozzyl-Print-Agent.exe"
  echo Done! Ozzyl Printing Agent is now installed and running.
  pause
  exit /b 0
)

if exist "%~dp0ozzyl-agent.ps1" (
  echo [2/4] Installing local Ozzyl Printing Agent package...
  copy /Y "%~dp0ozzyl-agent.ps1" "%INSTALL_DIR%\ozzyl-agent.ps1" >nul
) else (
  echo [2/4] Downloading Ozzyl Printing Agent for Windows...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Invoke-WebRequest -Uri '%SERVER_URL%/api/agent/download/ps1' -OutFile '%INSTALL_DIR%\ozzyl-agent.ps1' -UseBasicParsing"
)

if not exist "%INSTALL_DIR%\ozzyl-agent.ps1" (
  echo Failed to install ozzyl-agent.ps1. Please check your internet connection.
  pause
  exit /b 1
)

echo [3/4] Creating Desktop and Startup shortcuts...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $desk = [Environment]::GetFolderPath('Desktop'); $s1 = $ws.CreateShortcut($desk + '\Ozzyl Printing.lnk'); $s1.TargetPath = 'powershell.exe'; $s1.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"' + '%INSTALL_DIR%\ozzyl-agent.ps1' + '\"'; $s1.WorkingDirectory = '%INSTALL_DIR%'; $s1.Save(); $start = [Environment]::GetFolderPath('Startup'); $s2 = $ws.CreateShortcut($start + '\OzzylPrintAgent.lnk'); $s2.TargetPath = $s1.TargetPath; $s2.Arguments = $s1.Arguments; $s2.WorkingDirectory = $s1.WorkingDirectory; $s2.Save();"

echo [4/4] Launching Ozzyl Printing Agent...
echo NOTE: Active subscription and 6-character pairing code from your Ozzyl Dashboard are required to activate.
start "" powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%INSTALL_DIR%\ozzyl-agent.ps1"
echo Done! Ozzyl Printing Agent is now installed and running.
pause
