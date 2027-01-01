<#
.SYNOPSIS
  Ozzyl Printing Agent v1.2.0 for Windows 10/11 (64-bit)
  Production-grade background print agent using SumatraPDF.

  Architecture & Best Practices:
  - Single-instance Windows Mutex (prevents duplicate processes & double-printing)
  - Dedicated background Runspace for network polling & SumatraPDF printing
  - Native WinForms ApplicationContext on main STA thread (tray menu never freezes)
  - Zero Write-Host / Write-Warning calls in GUI mode (no ps2exe OK popups)
  - Explicit HTTP timeouts, TLS 1.2, exponential backoff, SumatraPDF hang timeout
  - Real Windows printer driver PaperSizes enumeration for all installed printers
  - PowerShell 5.1 array-preservation (comma operator) for single-printer shops
  - Startup orphan temp-file secure wipe & bounded job-dedup cache
  - 1-click self-updater, dashboard launcher, re-pair dialog, and log viewer in tray
#>
param(
  [string]$ServerUrl = "__SERVER_URL__",
  [string]$PairingCode = "",
  [switch]$Headless
)

$ErrorActionPreference = "Stop"

# Enforce TLS 1.2+ on Windows 10 / PowerShell 5.1
try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
} catch {
  try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
}

if ([string]::IsNullOrWhiteSpace($ServerUrl) -or $ServerUrl -match '^__[A-Z_]+__$') {
  $ServerUrl = "http://localhost:3000"
}
$ServerUrl = $ServerUrl.TrimEnd("/")

$AgentVersion = "1.2.0"
$DataDir = Join-Path $env:APPDATA "OzzylPrintAgent"
$TempJobDir = Join-Path $env:TEMP "OzzylPrintJobs"
$ConfigPath = Join-Path $DataDir "config.json"
$LogPath = Join-Path $DataDir "agent.log"
$SumatraPath = Join-Path $DataDir "SumatraPDF.exe"
$ScriptDir = if ($MyInvocation.MyCommand.Path) { Split-Path -Parent $MyInvocation.MyCommand.Path } else { [System.AppDomain]::CurrentDomain.BaseDirectory }
$LocalSumatraPath = Join-Path $ScriptDir "SumatraPDF.exe"
$SumatraDownloadUrl = "https://www.sumatrapdfreader.org/dl/rel/3.5.2/SumatraPDF-3.5.2-64.zip"

New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
New-Item -ItemType Directory -Force -Path $TempJobDir | Out-Null

# 1. Single-Instance Mutex (guarantees only one agent runs per Windows session)
$script:SingleInstanceMutex = $null
try {
  $createdNew = $false
  $script:SingleInstanceMutex = New-Object System.Threading.Mutex($true, "Local\OzzylPrintAgent_SingleInstance", [ref]$createdNew)
  if (-not $createdNew) {
    exit 0
  }
} catch {}

# 2. Silent File Logger with 2MB rotation (never calls Write-Host/Write-Warning in GUI mode)
function Write-AgentLog {
  param(
    [string]$Message,
    [string]$Level = "INFO"
  )
  try {
    if (Test-Path -LiteralPath $LogPath) {
      $logInfo = Get-Item -LiteralPath $LogPath -ErrorAction SilentlyContinue
      if ($logInfo -and $logInfo.Length -gt 2MB) {
        $backup = Join-Path $DataDir "agent.prev.log"
        Move-Item -LiteralPath $LogPath -Destination $backup -Force -ErrorAction SilentlyContinue
      }
    }
    $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
    Add-Content -LiteralPath $LogPath -Value "[$ts] [$Level] $Message" -Encoding UTF8 -ErrorAction SilentlyContinue
  } catch {}
  if ($Headless) {
    [Console]::WriteLine("[$Level] $Message")
  }
}

function Secure-DeleteFile([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    try {
      $info = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
      if ($info -and $info.Length -gt 0 -and $info.Length -lt 25MB) {
        $zeros = New-Object byte[] ([Math]::Min([int]$info.Length, 1048576))
        $stream = [System.IO.File]::OpenWrite($Path)
        try { $stream.Write($zeros, 0, $zeros.Length) } finally { $stream.Close() }
      }
    } catch {}
    Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  }
}

# Crash recovery: securely wipe any orphan print files left over from a prior crash/power-loss
try {
  Get-ChildItem -LiteralPath $TempJobDir -File -ErrorAction SilentlyContinue | ForEach-Object {
    Secure-DeleteFile -Path $_.FullName
  }
} catch {}

$ExcludedPatterns = @(
  "Microsoft Print to PDF",
  "Microsoft XPS",
  "OneNote",
  "Fax",
  "Adobe PDF",
  "Foxit",
  "CutePDF",
  "PrimoPDF",
  "PDFCreator",
  "POS-",
  "Thermal",
  "Receipt",
  "Barcode",
  "Zebra"
)

function Get-DriverPaperSizes([string]$PrinterName) {
  $sizes = New-Object System.Collections.Generic.List[string]
  try {
    Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
    $ps = New-Object System.Drawing.Printing.PrinterSettings
    $ps.PrinterName = $PrinterName
    if ($ps.IsValid) {
      foreach ($sz in $ps.PaperSizes) {
        $name = "$($sz.PaperName) $($sz.Kind)".Trim()
        if ($name -and -not $sizes.Contains($name)) {
          $sizes.Add($name) | Out-Null
        }
      }
    }
  } catch {}
  if ($sizes.Count -eq 0) {
    return ,@("A4", "A5", "Legal", "Letter")
  }
  return ,($sizes.ToArray())
}

function Get-OzzylPrinters {
  $list = New-Object System.Collections.Generic.List[object]
  try {
    $printers = Get-Printer -ErrorAction Stop
    foreach ($p in $printers) {
      $skip = $false
      foreach ($pat in $ExcludedPatterns) {
        if ($p.Name -like "*$pat*" -or $p.DriverName -like "*$pat*") {
          $skip = $true
          break
        }
      }
      if ($skip) { continue }

      $isColor = $false
      $isDuplex = $false
      try {
        $cfg = Get-PrintConfiguration -PrinterName $p.Name -ErrorAction SilentlyContinue
        if ($cfg) {
          $isColor = [bool]$cfg.Color
          $isDuplex = ($cfg.DuplexingMode -ne "OneSided" -and $null -ne $cfg.DuplexingMode)
        }
      } catch {}

      $paperSizes = @(Get-DriverPaperSizes -PrinterName $p.Name)

      $list.Add(@{
        Name = $p.Name
        DriverName = $p.DriverName
        PortName = $p.PortName
        PrinterStatus = "$($p.PrinterStatus)"
        Color = $isColor
        Duplex = $isDuplex
        PaperSizes = @($paperSizes)
      }) | Out-Null
    }
  } catch {
    Write-AgentLog "Get-Printer failed: $($_.Exception.Message)" "WARN"
  }
  # Comma operator prevents PowerShell 5.1 from unwrapping a 1-element list into a single object
  return ,($list.ToArray())
}

function Ensure-SumatraPdf {
  if (Test-Path -LiteralPath $SumatraPath) { return $true }
  if ($LocalSumatraPath -and (Test-Path -LiteralPath $LocalSumatraPath)) {
    Copy-Item -LiteralPath $LocalSumatraPath -Destination $SumatraPath -Force
    return (Test-Path -LiteralPath $SumatraPath)
  }
  try {
    Write-AgentLog "Downloading SumatraPDF engine (~8 MB)..."
    $zipPath = Join-Path $DataDir "sumatra.zip"
    Invoke-WebRequest -Uri $SumatraDownloadUrl -OutFile $zipPath -UseBasicParsing -TimeoutSec 60
    Expand-Archive -Path $zipPath -DestinationPath $DataDir -Force
    $exe = Get-ChildItem -Path $DataDir -Filter "SumatraPDF*.exe" | Select-Object -First 1
    if ($exe -and $exe.FullName -ne $SumatraPath) {
      Move-Item -Path $exe.FullName -Destination $SumatraPath -Force
    }
    Remove-Item -Path $zipPath -Force -ErrorAction SilentlyContinue
    return (Test-Path -LiteralPath $SumatraPath)
  } catch {
    Write-AgentLog "Could not auto-download SumatraPDF: $($_.Exception.Message)" "WARN"
    return $false
  }
}

function Resolve-SumatraPaperName([string]$RawSize) {
  if ([string]::IsNullOrWhiteSpace($RawSize)) { return "A4" }
  switch ($RawSize.Trim().ToLower()) {
    "a2"        { return "A2" }
    "a3"        { return "A3" }
    "a4"        { return "A4" }
    "a5"        { return "A5" }
    "a6"        { return "A6" }
    "b4"        { return "B4" }
    "b5"        { return "B5" }
    "legal"     { return "legal" }
    "letter"    { return "letter" }
    "statement" { return "statement" }
    "tabloid"   { return "tabloid" }
    default     { return $RawSize.Trim() }
  }
}

function Build-PrintSettings($Job) {
  $settings = @()
  if ($Job.pageRange -and $Job.pageRange -ne "all" -and $Job.pageRange -ne "সব") {
    $ascii = $Job.pageRange -replace "০","0" -replace "১","1" -replace "২","2" -replace "৩","3" -replace "৪","4" -replace "৫","5" -replace "৬","6" -replace "৭","7" -replace "৮","8" -replace "৯","9"
    $ascii = $ascii -replace "\s+",""
    if ($ascii -match "^[0-9,\-]+$") { $settings += $ascii }
  }
  if ($Job.printSide -eq "duplex") { $settings += "duplexlong" } else { $settings += "simplex" }
  if ($Job.colorMode -eq "color") { $settings += "color" } else { $settings += "monochrome" }
  $paper = Resolve-SumatraPaperName $Job.paperSize
  $settings += "paper=$paper"
  $settings += "fit"
  $copies = [Math]::Max(1, [int]$Job.copies)
  $settings += "${copies}x"
  return ($settings -join ",")
}

function Load-Config {
  if (Test-Path -LiteralPath $ConfigPath) {
    try {
      return (Get-Content -LiteralPath $ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json)
    } catch {
      Write-AgentLog "Config file corrupted; ignoring." "WARN"
      return $null
    }
  }
  return $null
}

function Save-Config($Cfg) {
  $tmpPath = "$ConfigPath.tmp"
  $Cfg | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $tmpPath -Encoding UTF8
  Move-Item -LiteralPath $tmpPath -Destination $ConfigPath -Force
}

function Show-PairingDialog {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $form = New-Object System.Windows.Forms.Form
  $form.Text = "ওজিল প্রিন্টিং এজেন্ট v$AgentVersion — দোকানের সাথে যুক্ত করুন"
  $form.Size = New-Object System.Drawing.Size(430, 235)
  $form.StartPosition = "CenterScreen"
  $form.FormBorderStyle = "FixedDialog"
  $form.MaximizeBox = $false
  $form.TopMost = $true

  $lbl = New-Object System.Windows.Forms.Label
  $lbl.Text = "ড্যাশবোর্ডের ডিভাইস ট্যাব থেকে পাওয়া ৬ অক্ষরের পেয়ারিং কোড দিন:"
  $lbl.Location = New-Object System.Drawing.Point(20, 18)
  $lbl.Size = New-Object System.Drawing.Size(380, 38)
  $form.Controls.Add($lbl)

  $txt = New-Object System.Windows.Forms.TextBox
  $txt.Location = New-Object System.Drawing.Point(20, 64)
  $txt.Size = New-Object System.Drawing.Size(375, 34)
  $txt.Font = New-Object System.Drawing.Font("Consolas", 16)
  $txt.CharacterCasing = "Upper"
  $txt.MaxLength = 8
  $form.Controls.Add($txt)

  $btn = New-Object System.Windows.Forms.Button
  $btn.Text = "যুক্ত করুন"
  $btn.Location = New-Object System.Drawing.Point(275, 126)
  $btn.Size = New-Object System.Drawing.Size(120, 36)
  $btn.BackColor = [System.Drawing.Color]::FromArgb(13, 122, 95)
  $btn.ForeColor = [System.Drawing.Color]::White
  $btn.DialogResult = [System.Windows.Forms.DialogResult]::OK
  $form.Controls.Add($btn)
  $form.AcceptButton = $btn

  if ($form.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    return $txt.Text.Trim().ToUpper()
  }
  return ""
}

function Pair-Computer([string]$Code, [switch]$ReturnNullOnFailure) {
  $printers = @(Get-OzzylPrinters)
  $osCaption = (Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue).Caption
  if (-not $osCaption) { $osCaption = "Windows 10/11 64-bit" }

  $body = @{
    code = $Code
    hostname = $env:COMPUTERNAME
    osVersion = $osCaption
    agentVersion = $AgentVersion
    printers = @($printers)
  } | ConvertTo-Json -Depth 6

  try {
    $res = Invoke-RestMethod -Uri "$ServerUrl/api/agent/pair" -Method Post -ContentType "application/json" -Body $body -TimeoutSec 20
  } catch {
    $statusCode = 0
    if ($_.Exception.Response) {
      $statusCode = [int]$_.Exception.Response.StatusCode
    }
    $msg = if ($statusCode -eq 402) {
      "সক্রিয় সাবস্ক্রিপশন নেই! ওজিল প্রিন্টিং এজেন্ট ব্যবহার করতে প্রথমে ড্যাশবোর্ডের বিল ও পেমেন্ট পেজ থেকে সাবস্ক্রিপশন নিন।"
    } else {
      "পেয়ারিং ব্যর্থ হয়েছে। সঠিক ও মেয়াদযুক্ত ৬ অক্ষরের কোড দিন।"
    }
    if (-not $Headless) {
      try {
        Add-Type -AssemblyName System.Windows.Forms
        [System.Windows.Forms.MessageBox]::Show($msg, "ওজিল প্রিন্টিং — লাইসেন্স যাচাই", "OK", "Warning") | Out-Null
      } catch {}
    }
    Write-AgentLog $msg "ERROR"
    if ($ReturnNullOnFailure) { return $null }
    exit 1
  }
  $cfg = @{
    serverUrl = $ServerUrl
    computerId = $res.computer.id
    shopId = $res.computer.shopId
    hostname = $res.computer.hostname
    agentToken = $res.agentToken
  }
  Save-Config $cfg
  Write-AgentLog "Paired successfully as $($cfg.hostname) ($($cfg.computerId))"
  return $cfg
}

function Invoke-SelfUpdate {
  $targetExe = Join-Path $DataDir "Ozzyl-Print-Agent.exe"
  $newExe = Join-Path $DataDir "Ozzyl-Print-Agent.new.exe"
  $updaterBat = Join-Path $env:TEMP "ozzyl-agent-selfupdate.bat"
  try {
    Write-AgentLog "Starting 1-click self-update from $ServerUrl/api/agent/download/exe ..."
    Invoke-WebRequest -Uri "$ServerUrl/api/agent/download/exe" -OutFile $newExe -UseBasicParsing -TimeoutSec 60
    $info = Get-Item -LiteralPath $newExe -ErrorAction Stop
    if ($info.Length -lt 50KB) {
      Remove-Item -LiteralPath $newExe -Force -ErrorAction SilentlyContinue
      throw "Downloaded update file looks invalid ($($info.Length) bytes)."
    }

    $batLines = @(
      "@echo off",
      "timeout /t 2 /nobreak >nul",
      "taskkill /F /PID $PID >nul 2>&1",
      "timeout /t 1 /nobreak >nul",
      "move /Y `"$newExe`" `"$targetExe`" >nul",
      "start `"`" `"$targetExe`"",
      "del `"%~f0`""
    )
    Set-Content -LiteralPath $updaterBat -Value ($batLines -join "`r`n") -Encoding ASCII
    Start-Process -FilePath "cmd.exe" -ArgumentList "/c `"$updaterBat`"" -WindowStyle Hidden
    return $true
  } catch {
    Write-AgentLog "Self-update failed: $($_.Exception.Message)" "ERROR"
    return $false
  }
}

$config = Load-Config
if ($config -and -not [string]::IsNullOrWhiteSpace($config.serverUrl)) {
  $ServerUrl = $config.serverUrl.TrimEnd("/")
}
if (-not $config -or -not $config.agentToken) {
  if ([string]::IsNullOrWhiteSpace($PairingCode)) {
    if ($Headless) {
      $PairingCode = Read-Host "Enter 6-character pairing code from Ozzyl Printing Dashboard"
    } else {
      $PairingCode = Show-PairingDialog
    }
  }
  if ([string]::IsNullOrWhiteSpace($PairingCode)) {
    Write-AgentLog "Pairing cancelled."
    exit 1
  }
  $config = Pair-Computer -Code $PairingCode
}

$hasSumatra = Ensure-SumatraPdf

# Shared thread-safe state between Background Worker Runspace and WinForms UI Thread
$shared = [hashtable]::Synchronized(@{
  ShouldExit = $false
  ServerUrl = $ServerUrl
  AgentVersion = $AgentVersion
  ComputerId = $config.computerId
  Hostname = $config.hostname
  AgentToken = $config.agentToken
  DataDir = $DataDir
  TempJobDir = $TempJobDir
  LogPath = $LogPath
  SumatraPath = $SumatraPath
  HasSumatra = $hasSumatra
  StatusText = "সংযুক্ত হচ্ছে..."
  TrayTooltip = "Ozzyl Printing Agent v$AgentVersion"
  LastPrintText = "কোনো প্রিন্ট এখনো হয়নি"
  Headless = [bool]$Headless
})

# Background worker scriptblock (runs on its own Runspace so the UI thread NEVER freezes)
$workerScript = {
  param($S)
  $ErrorActionPreference = "Stop"

  try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 -bor [Net.SecurityProtocolType]::Tls13
  } catch {
    try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}
  }

  function Write-WorkerLog([string]$Message, [string]$Level = "INFO") {
    try {
      if (Test-Path -LiteralPath $S.LogPath) {
        $li = Get-Item -LiteralPath $S.LogPath -ErrorAction SilentlyContinue
        if ($li -and $li.Length -gt 2MB) {
          $backup = Join-Path $S.DataDir "agent.prev.log"
          Move-Item -LiteralPath $S.LogPath -Destination $backup -Force -ErrorAction SilentlyContinue
        }
      }
      $ts = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
      Add-Content -LiteralPath $S.LogPath -Value "[$ts] [$Level] $Message" -Encoding UTF8 -ErrorAction SilentlyContinue
    } catch {}
    if ($S.Headless) {
      [Console]::WriteLine("[$Level] $Message")
    }
  }

  function Wipe-JobFile([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
      try {
        $info = Get-Item -LiteralPath $Path -ErrorAction SilentlyContinue
        if ($info -and $info.Length -gt 0 -and $info.Length -lt 25MB) {
          $zeros = New-Object byte[] ([Math]::Min([int]$info.Length, 1048576))
          $stream = [System.IO.File]::OpenWrite($Path)
          try { $stream.Write($zeros, 0, $zeros.Length) } finally { $stream.Close() }
        }
      } catch {}
      Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
    }
  }

  $excluded = @(
    "Microsoft Print to PDF","Microsoft XPS","OneNote","Fax","Adobe PDF",
    "Foxit","CutePDF","PrimoPDF","PDFCreator","POS-","Thermal","Receipt","Barcode","Zebra"
  )

  function Scan-Printers {
    $list = New-Object System.Collections.Generic.List[object]
    try {
      Add-Type -AssemblyName System.Drawing -ErrorAction SilentlyContinue
      $printers = Get-Printer -ErrorAction Stop
      foreach ($p in $printers) {
        $skip = $false
        foreach ($pat in $excluded) {
          if ($p.Name -like "*$pat*" -or $p.DriverName -like "*$pat*") { $skip = $true; break }
        }
        if ($skip) { continue }

        $isColor = $false
        $isDuplex = $false
        try {
          $cfg = Get-PrintConfiguration -PrinterName $p.Name -ErrorAction SilentlyContinue
          if ($cfg) {
            $isColor = [bool]$cfg.Color
            $isDuplex = ($cfg.DuplexingMode -ne "OneSided" -and $null -ne $cfg.DuplexingMode)
          }
        } catch {}

        $sizes = New-Object System.Collections.Generic.List[string]
        try {
          $ps = New-Object System.Drawing.Printing.PrinterSettings
          $ps.PrinterName = $p.Name
          if ($ps.IsValid) {
            foreach ($sz in $ps.PaperSizes) {
              $nm = "$($sz.PaperName) $($sz.Kind)".Trim()
              if ($nm -and -not $sizes.Contains($nm)) { $sizes.Add($nm) | Out-Null }
            }
          }
        } catch {}
        if ($sizes.Count -eq 0) {
          $sizes.AddRange([string[]]@("A4", "A5", "Legal", "Letter"))
        }

        $list.Add(@{
          Name = $p.Name
          DriverName = $p.DriverName
          PortName = $p.PortName
          PrinterStatus = "$($p.PrinterStatus)"
          Color = $isColor
          Duplex = $isDuplex
          PaperSizes = @($sizes.ToArray())
        }) | Out-Null
      }
    } catch {
      Write-WorkerLog "Get-Printer failed: $($_.Exception.Message)" "WARN"
    }
    return ,($list.ToArray())
  }

  function Resolve-Paper([string]$RawSize) {
    if ([string]::IsNullOrWhiteSpace($RawSize)) { return "A4" }
    switch ($RawSize.Trim().ToLower()) {
      "a2"        { return "A2" }
      "a3"        { return "A3" }
      "a4"        { return "A4" }
      "a5"        { return "A5" }
      "a6"        { return "A6" }
      "b4"        { return "B4" }
      "b5"        { return "B5" }
      "legal"     { return "legal" }
      "letter"    { return "letter" }
      "statement" { return "statement" }
      "tabloid"   { return "tabloid" }
      default     { return $RawSize.Trim() }
    }
  }

  function Build-Settings($Job) {
    $parts = @()
    if ($Job.pageRange -and $Job.pageRange -ne "all" -and $Job.pageRange -ne "সব") {
      $ascii = $Job.pageRange -replace "০","0" -replace "১","1" -replace "২","2" -replace "৩","3" -replace "৪","4" -replace "৫","5" -replace "৬","6" -replace "৭","7" -replace "৮","8" -replace "৯","9"
      $ascii = $ascii -replace "\s+",""
      if ($ascii -match "^[0-9,\-]+$") { $parts += $ascii }
    }
    if ($Job.printSide -eq "duplex") { $parts += "duplexlong" } else { $parts += "simplex" }
    if ($Job.colorMode -eq "color") { $parts += "color" } else { $parts += "monochrome" }
    $parts += "paper=$(Resolve-Paper $Job.paperSize)"
    $parts += "fit"
    $copies = [Math]::Max(1, [int]$Job.copies)
    $parts += "${copies}x"
    return ($parts -join ",")
  }

  function Sleep-Interruptible([int]$Seconds) {
    $steps = [Math]::Max(1, $Seconds * 5)
    for ($i = 0; $i -lt $steps; $i++) {
      if ($S.ShouldExit) { return }
      Start-Sleep -Milliseconds 200
    }
  }

  Write-WorkerLog "Ozzyl Printing Agent v$($S.AgentVersion) started silently for $($S.Hostname) -> $($S.ServerUrl)"
  $lastHeartbeat = [DateTime]::MinValue
  $processedJobs = @{}
  $consecutiveErrors = 0

  while (-not $S.ShouldExit) {
    $headers = @{
      "Authorization" = "Bearer $($S.AgentToken)"
      "X-Ozzyl-Agent-Token" = "$($S.AgentToken)"
    }

    try {
      # Prune processedJobs cache older than 1 hour to prevent unbounded memory growth
      if ($processedJobs.Count -gt 200) {
        $cutoff = (Get-Date).AddHours(-1)
        foreach ($k in @($processedJobs.Keys)) {
          if ($processedJobs[$k] -lt $cutoff) { $processedJobs.Remove($k) }
        }
      }

      if (((Get-Date) - $lastHeartbeat).TotalSeconds -ge 20) {
        $printers = @(Scan-Printers)
        $hbBody = @{
          computerId = $S.ComputerId
          agentVersion = $S.AgentVersion
          printers = @($printers)
        } | ConvertTo-Json -Depth 6
        Invoke-RestMethod -Uri "$($S.ServerUrl)/api/agent/heartbeat" -Method Post -Headers $headers -ContentType "application/json" -Body $hbBody -TimeoutSec 15 | Out-Null
        $lastHeartbeat = Get-Date
      }

      $resp = Invoke-RestMethod -Uri "$($S.ServerUrl)/api/agent/jobs?computerId=$($S.ComputerId)" -Method Get -Headers $headers -TimeoutSec 15
      $consecutiveErrors = 0
      $S.StatusText = "অনলাইন"
      $S.TrayTooltip = "Ozzyl Agent v$($S.AgentVersion) (অনলাইন)"

      foreach ($job in @($resp.jobs)) {
        if ($S.ShouldExit) { break }
        if (-not $job -or -not $job.id) { continue }
        if ($processedJobs.ContainsKey($job.id)) { continue }
        $processedJobs[$job.id] = Get-Date

        $safeExt = [System.IO.Path]::GetExtension($job.fileName)
        if ([string]::IsNullOrWhiteSpace($safeExt)) { $safeExt = ".pdf" }
        $localPath = Join-Path $S.TempJobDir "token-$($job.tokenNumber)-$($job.id)$safeExt"

        try {
          $S.StatusText = "প্রিন্ট হচ্ছে (#$($job.tokenNumber))"
          Write-WorkerLog "Downloading Token #$($job.tokenNumber): $($job.fileName)"
          Invoke-WebRequest -Uri "$($S.ServerUrl)/api/agent/jobs/$($job.id)/file" -Headers $headers -OutFile $localPath -UseBasicParsing -TimeoutSec 60

          $settings = Build-Settings $job
          Write-WorkerLog "Printing -> $($job.printerName) [$settings]"

          if ($S.HasSumatra -and (Test-Path -LiteralPath $S.SumatraPath)) {
            $argList = @("-print-to", "`"$($job.printerName)`"", "-print-settings", "`"$settings`"", "-silent", "`"$localPath`"")
            $proc = Start-Process -FilePath $S.SumatraPath -ArgumentList $argList -PassThru -WindowStyle Hidden
            if (-not $proc.WaitForExit(120000)) {
              try { $proc.Kill() } catch {}
              throw "SumatraPDF timed out after 120 seconds"
            }
            if ($proc.ExitCode -ne 0) {
              throw "SumatraPDF exited with code $($proc.ExitCode)"
            }
          } else {
            $proc = Start-Process -FilePath $localPath -Verb PrintTo -ArgumentList "`"$($job.printerName)`"" -PassThru -WindowStyle Hidden
            if ($proc) { $proc.WaitForExit(120000) | Out-Null }
          }

          $doneBody = @{ status = "completed"; computerId = $S.ComputerId } | ConvertTo-Json
          Invoke-RestMethod -Uri "$($S.ServerUrl)/api/agent/jobs/$($job.id)/status" -Method Post -Headers $headers -ContentType "application/json" -Body $doneBody -TimeoutSec 15 | Out-Null
          $S.LastPrintText = "টোকেন #$($job.tokenNumber) ($($job.paperSize))"
          $S.StatusText = "অনলাইন"
          Write-WorkerLog "Completed Token #$($job.tokenNumber) — local file wiped."
        } catch {
          $errMsg = $_.Exception.Message
          try {
            $failBody = @{ status = "failed"; errorMessage = $errMsg; computerId = $S.ComputerId } | ConvertTo-Json
            Invoke-RestMethod -Uri "$($S.ServerUrl)/api/agent/jobs/$($job.id)/status" -Method Post -Headers $headers -ContentType "application/json" -Body $failBody -TimeoutSec 15 | Out-Null
          } catch {}
          $S.StatusText = "অনলাইন"
          Write-WorkerLog "Failed Token #$($job.tokenNumber): $errMsg" "ERROR"
        } finally {
          Wipe-JobFile -Path $localPath
        }
      }

      Sleep-Interruptible -Seconds 3
    } catch {
      $statusCode = 0
      if ($_.Exception.Response) {
        try { $statusCode = [int]$_.Exception.Response.StatusCode } catch {}
      }
      if ($statusCode -eq 402) {
        $S.StatusText = "লকড (সাবস্ক্রিপশন প্রয়োজন)"
        $S.TrayTooltip = "Ozzyl Agent (সাবস্ক্রিপশন প্রয়োজন)"
        Write-WorkerLog "Subscription required/expired. Paused." "WARN"
        Sleep-Interruptible -Seconds 15
        continue
      }
      if ($statusCode -eq 401) {
        $S.StatusText = "আনপেয়ার্ড — পুনরায় পেয়ার করুন"
        $S.TrayTooltip = "Ozzyl Agent (পুনরায় পেয়ার করুন)"
        Write-WorkerLog "Agent token rejected (HTTP 401). Waiting for re-pair." "WARN"
        Sleep-Interruptible -Seconds 20
        continue
      }
      $consecutiveErrors++
      $backoff = [Math]::Min(30, 3 * [Math]::Pow(2, [Math]::Min(3, $consecutiveErrors - 1)))
      $S.StatusText = "অফলাইন — পুনরায় চেষ্টা করছে"
      $S.TrayTooltip = "Ozzyl Agent (অফলাইন)"
      if ($consecutiveErrors -le 3 -or ($consecutiveErrors % 10 -eq 0)) {
        Write-WorkerLog "Sync error (#$consecutiveErrors): $($_.Exception.Message)" "WARN"
      }
      Sleep-Interruptible -Seconds ([int]$backoff)
    }
  }
}

# Start background worker Runspace
$runspace = [runspacefactory]::CreateRunspace()
$runspace.ApartmentState = "MTA"
$runspace.Open()
$psWorker = [powershell]::Create()
$psWorker.Runspace = $runspace
$psWorker.AddScript($workerScript).AddArgument($shared) | Out-Null
$workerHandle = $psWorker.BeginInvoke()

if ($Headless) {
  try {
    while (-not $shared.ShouldExit -and -not $workerHandle.IsCompleted) {
      Start-Sleep -Milliseconds 500
    }
  } finally {
    $shared.ShouldExit = $true
    try { $psWorker.Stop(); $psWorker.Dispose(); $runspace.Close(); $runspace.Dispose() } catch {}
    try { if ($script:SingleInstanceMutex) { $script:SingleInstanceMutex.ReleaseMutex(); $script:SingleInstanceMutex.Dispose() } } catch {}
  }
  exit 0
}

# Main STA Thread: Native WinForms ApplicationContext + System Tray Icon
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

function Safe-TrayText([string]$Text) {
  if ([string]::IsNullOrEmpty($Text)) { return "Ozzyl Printing Agent" }
  if ($Text.Length -gt 63) { return $Text.Substring(0, 60) + "..." }
  return $Text
}

$tray = New-Object System.Windows.Forms.NotifyIcon
$tray.Icon = [System.Drawing.SystemIcons]::Application
$tray.Text = Safe-TrayText "Ozzyl Printing Agent v$AgentVersion"
$tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip

$titleItem = New-Object System.Windows.Forms.ToolStripMenuItem("Ozzyl Printing Agent v$AgentVersion — $($shared.Hostname)")
$titleItem.Enabled = $false

$statusItem = New-Object System.Windows.Forms.ToolStripMenuItem("স্ট্যাটাস: $($shared.StatusText)")
$statusItem.Enabled = $false

$lastPrintItem = New-Object System.Windows.Forms.ToolStripMenuItem("সর্বশেষ: $($shared.LastPrintText)")
$lastPrintItem.Enabled = $false

$engineItem = New-Object System.Windows.Forms.ToolStripMenuItem("ইঞ্জিন: " + ($(if ($hasSumatra) { "SumatraPDF প্রস্তুত" } else { "SumatraPDF নেই" })))
$engineItem.Enabled = $false

$openDashItem = New-Object System.Windows.Forms.ToolStripMenuItem("ড্যাশবোর্ড খুলুন")
$openDashItem.Add_Click({
  try { Start-Process "$($shared.ServerUrl)/?view=dashboard" } catch {}
})

$updateItem = New-Object System.Windows.Forms.ToolStripMenuItem("আপডেট চেক ও ইনস্টল করুন")
$updateItem.Add_Click({
  $ok = Invoke-SelfUpdate
  if ($ok) {
    $shared.ShouldExit = $true
    try { $tray.Visible = $false; $tray.Dispose() } catch {}
    try { if ($script:SingleInstanceMutex) { $script:SingleInstanceMutex.ReleaseMutex(); $script:SingleInstanceMutex.Dispose() } } catch {}
    [System.Windows.Forms.Application]::ExitThread()
    [Environment]::Exit(0)
  }
})

$repairItem = New-Object System.Windows.Forms.ToolStripMenuItem("পুনরায় পেয়ার করুন")
$repairItem.Add_Click({
  $code = Show-PairingDialog
  if (-not [string]::IsNullOrWhiteSpace($code)) {
    $newCfg = Pair-Computer -Code $code -ReturnNullOnFailure
    if ($newCfg) {
      $shared.ComputerId = $newCfg.computerId
      $shared.Hostname = $newCfg.hostname
      $shared.AgentToken = $newCfg.agentToken
      $titleItem.Text = "Ozzyl Printing Agent v$AgentVersion — $($shared.Hostname)"
    }
  }
})

$logItem = New-Object System.Windows.Forms.ToolStripMenuItem("লগ দেখুন")
$logItem.Add_Click({
  if (Test-Path -LiteralPath $LogPath) {
    Start-Process -FilePath "notepad.exe" -ArgumentList "`"$LogPath`""
  }
})

$exitItem = New-Object System.Windows.Forms.ToolStripMenuItem("বন্ধ করুন")
$exitItem.Add_Click({
  $shared.ShouldExit = $true
  try { $uiTimer.Stop(); $uiTimer.Dispose() } catch {}
  try { $tray.Visible = $false; $tray.Dispose() } catch {}
  try { $psWorker.Stop(); $psWorker.Dispose(); $runspace.Close(); $runspace.Dispose() } catch {}
  try { if ($script:SingleInstanceMutex) { $script:SingleInstanceMutex.ReleaseMutex(); $script:SingleInstanceMutex.Dispose() } } catch {}
  [System.Windows.Forms.Application]::ExitThread()
  [Environment]::Exit(0)
})

$menu.Items.Add($titleItem) | Out-Null
$menu.Items.Add($statusItem) | Out-Null
$menu.Items.Add($lastPrintItem) | Out-Null
$menu.Items.Add($engineItem) | Out-Null
$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator)) | Out-Null
$menu.Items.Add($openDashItem) | Out-Null
$menu.Items.Add($updateItem) | Out-Null
$menu.Items.Add($repairItem) | Out-Null
$menu.Items.Add($logItem) | Out-Null
$menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator)) | Out-Null
$menu.Items.Add($exitItem) | Out-Null
$tray.ContextMenuStrip = $menu

# Lightweight 500ms UI timer syncs live status from background worker to tray menu & tooltip
$uiTimer = New-Object System.Windows.Forms.Timer
$uiTimer.Interval = 500
$uiTimer.Add_Tick({
  try {
    $statusItem.Text = "স্ট্যাটাস: $($shared.StatusText)"
    $lastPrintItem.Text = "সর্বশেষ: $($shared.LastPrintText)"
    $tray.Text = Safe-TrayText $shared.TrayTooltip
  } catch {}
})
$uiTimer.Start()

$appContext = New-Object System.Windows.Forms.ApplicationContext
[System.Windows.Forms.Application]::Run($appContext)
