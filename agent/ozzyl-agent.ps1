<#
.SYNOPSIS
  Ozzyl Printing Agent v1.1.0 for Windows 10/11 (64-bit)
  Connects shop printers to the Ozzyl Printing QR Server using SumatraPDF.
  Runs silently in the system tray with zero blocking popups.
#>
param(
  [string]$ServerUrl = "__SERVER_URL__",
  [string]$PairingCode = "",
  [switch]$Headless
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($ServerUrl) -or $ServerUrl -match '^__[A-Z_]+__$') {
  $ServerUrl = "http://localhost:3000"
}
$ServerUrl = $ServerUrl.TrimEnd("/")

$AgentVersion = "1.1.2"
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

# Enforce single instance via named Windows Mutex so two copies can never double-print the same job
$script:SingleInstanceMutex = $null
try {
  $createdNew = $false
  $script:SingleInstanceMutex = New-Object System.Threading.Mutex($true, "Local\OzzylPrintAgent_SingleInstance", [ref]$createdNew)
  if (-not $createdNew) {
    exit 0
  }
} catch {}

# Silent file logger — NEVER uses Write-Host / Write-Warning in GUI mode
# because ps2exe -noConsole converts Write-Host / Write-Warning into blocking OK popups.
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

# Virtual / unsupported printer filter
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
    return @("A4", "A5", "Legal", "Letter")
  }
  return $sizes.ToArray()
}

function Get-OzzylPrinters {
  $list = @()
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

      $paperSizes = Get-DriverPaperSizes -PrinterName $p.Name

      $list += @{
        Name = $p.Name
        DriverName = $p.DriverName
        PortName = $p.PortName
        PrinterStatus = "$($p.PrinterStatus)"
        Color = $isColor
        Duplex = $isDuplex
        PaperSizes = $paperSizes
      }
    }
  } catch {
    Write-AgentLog "Get-Printer failed: $($_.Exception.Message)" "WARN"
  }
  return $list
}

function Secure-DeleteFile([string]$Path) {
  if (Test-Path -LiteralPath $Path) {
    try {
      $info = Get-Item -LiteralPath $Path
      if ($info.Length -gt 0 -and $info.Length -lt 25MB) {
        $zeros = New-Object byte[] ([Math]::Min([int]$info.Length, 1048576))
        $stream = [System.IO.File]::OpenWrite($Path)
        try { $stream.Write($zeros, 0, $zeros.Length) } finally { $stream.Close() }
      }
    } catch {}
    Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
  }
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
    Invoke-WebRequest -Uri $SumatraDownloadUrl -OutFile $zipPath -UseBasicParsing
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
    return (Get-Content -LiteralPath $ConfigPath -Raw | ConvertFrom-Json)
  }
  return $null
}

function Save-Config($Cfg) {
  $Cfg | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $ConfigPath -Encoding UTF8
}

function Wait-WithEvents([int]$Seconds) {
  $ticks = [Math]::Max(1, $Seconds * 10)
  for ($i = 0; $i -lt $ticks; $i++) {
    if ($script:ShouldExit) { break }
    if (-not $Headless) {
      try { [System.Windows.Forms.Application]::DoEvents() } catch {}
    }
    Start-Sleep -Milliseconds 100
  }
}

function Show-PairingDialog {
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $form = New-Object System.Windows.Forms.Form
  $form.Text = "ওজিল প্রিন্টিং এজেন্ট — দোকানের সাথে যুক্ত করুন"
  $form.Size = New-Object System.Drawing.Size(420, 230)
  $form.StartPosition = "CenterScreen"
  $form.FormBorderStyle = "FixedDialog"
  $form.MaximizeBox = $false

  $lbl = New-Object System.Windows.Forms.Label
  $lbl.Text = "ডাউনলোড ফ্রি, তবে চালু করতে সক্রিয় সাবস্ক্রিপশন ও ৬ অক্ষরের পেয়ারিং কোড দিন:"
  $lbl.Location = New-Object System.Drawing.Point(20, 18)
  $lbl.Size = New-Object System.Drawing.Size(370, 38)
  $form.Controls.Add($lbl)

  $txt = New-Object System.Windows.Forms.TextBox
  $txt.Location = New-Object System.Drawing.Point(20, 62)
  $txt.Size = New-Object System.Drawing.Size(365, 34)
  $txt.Font = New-Object System.Drawing.Font("Consolas", 16)
  $txt.CharacterCasing = "Upper"
  $form.Controls.Add($txt)

  $btn = New-Object System.Windows.Forms.Button
  $btn.Text = "যুক্ত করুন"
  $btn.Location = New-Object System.Drawing.Point(265, 122)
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

function Pair-Computer([string]$Code) {
  $printers = Get-OzzylPrinters
  $osCaption = (Get-CimInstance Win32_OperatingSystem -ErrorAction SilentlyContinue).Caption
  if (-not $osCaption) { $osCaption = "Windows 10/11 64-bit" }

  $body = @{
    code = $Code
    hostname = $env:COMPUTERNAME
    osVersion = $osCaption
    agentVersion = $AgentVersion
    printers = $printers
  } | ConvertTo-Json -Depth 6

  try {
    $res = Invoke-RestMethod -Uri "$ServerUrl/api/agent/pair" -Method Post -ContentType "application/json" -Body $body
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
$script:LastPrintText = "কোনো প্রিন্ট এখনো হয়নি"

$script:ShouldExit = $false
$tray = $null
if (-not $Headless) {
  try {
    Add-Type -AssemblyName System.Windows.Forms
    Add-Type -AssemblyName System.Drawing
    $tray = New-Object System.Windows.Forms.NotifyIcon
    $tray.Icon = [System.Drawing.SystemIcons]::Application
    $tray.Text = "Ozzyl Printing Agent v$AgentVersion — $($config.hostname)"
    $tray.Visible = $true

    $menu = New-Object System.Windows.Forms.ContextMenuStrip
    $infoItem = New-Object System.Windows.Forms.ToolStripMenuItem("দোকান: $($config.hostname) (v$AgentVersion)")
    $infoItem.Enabled = $false
    $engineItem = New-Object System.Windows.Forms.ToolStripMenuItem("ইঞ্জিন: " + ($(if ($hasSumatra) { "SumatraPDF প্রস্তুত" } else { "SumatraPDF নেই" })))
    $engineItem.Enabled = $false

    $logItem = New-Object System.Windows.Forms.ToolStripMenuItem("লগ দেখুন")
    $logItem.Add_Click({
      if (Test-Path -LiteralPath $LogPath) {
        Start-Process -FilePath "notepad.exe" -ArgumentList "`"$LogPath`""
      }
    })

    $exitItem = New-Object System.Windows.Forms.ToolStripMenuItem("বন্ধ করুন")
    $exitItem.Add_Click({
      $script:ShouldExit = $true
      try { $tray.Visible = $false; $tray.Dispose() } catch {}
      try { if ($script:SingleInstanceMutex) { $script:SingleInstanceMutex.ReleaseMutex(); $script:SingleInstanceMutex.Dispose() } } catch {}
      [Environment]::Exit(0)
    })

    $menu.Items.Add($infoItem) | Out-Null
    $menu.Items.Add($engineItem) | Out-Null
    $menu.Items.Add((New-Object System.Windows.Forms.ToolStripSeparator)) | Out-Null
    $menu.Items.Add($logItem) | Out-Null
    $menu.Items.Add($exitItem) | Out-Null
    $tray.ContextMenuStrip = $menu
  } catch {}
}

$headers = @{
  "Authorization" = "Bearer $($config.agentToken)"
  "X-Ozzyl-Agent-Token" = "$($config.agentToken)"
}

Write-AgentLog "Ozzyl Printing Agent v$AgentVersion running silently for $($config.hostname) -> $ServerUrl"
$lastHeartbeat = [DateTime]::MinValue
$processedJobs = @{}

while (-not $script:ShouldExit) {
  try {
    if (((Get-Date) - $lastHeartbeat).TotalSeconds -ge 20) {
      $hbBody = @{
        computerId = $config.computerId
        agentVersion = $AgentVersion
        printers = (Get-OzzylPrinters)
      } | ConvertTo-Json -Depth 6
      Invoke-RestMethod -Uri "$ServerUrl/api/agent/heartbeat" -Method Post -Headers $headers -ContentType "application/json" -Body $hbBody | Out-Null
      $lastHeartbeat = Get-Date
    }

    $resp = Invoke-RestMethod -Uri "$ServerUrl/api/agent/jobs?computerId=$($config.computerId)" -Method Get -Headers $headers
    if ($tray) { $tray.Text = "Ozzyl Printing Agent (অনলাইন) — $($config.hostname)" }

    foreach ($job in $resp.jobs) {
      if ($processedJobs.ContainsKey($job.id)) {
        continue
      }
      $processedJobs[$job.id] = $true
      $safeExt = [System.IO.Path]::GetExtension($job.fileName)
      if ([string]::IsNullOrWhiteSpace($safeExt)) { $safeExt = ".pdf" }
      $localPath = Join-Path $TempJobDir "token-$($job.tokenNumber)-$($job.id)$safeExt"

      try {
        Write-AgentLog "Downloading Token #$($job.tokenNumber): $($job.fileName)"
        Invoke-WebRequest -Uri "$ServerUrl/api/agent/jobs/$($job.id)/file" -Headers $headers -OutFile $localPath -UseBasicParsing

        $settings = Build-PrintSettings $job
        Write-AgentLog "Printing -> $($job.printerName) [$settings]"

        if ($hasSumatra -and (Test-Path -LiteralPath $SumatraPath)) {
          $argList = @("-print-to", "`"$($job.printerName)`"", "-print-settings", "`"$settings`"", "-silent", "`"$localPath`"")
          $proc = Start-Process -FilePath $SumatraPath -ArgumentList $argList -Wait -PassThru -WindowStyle Hidden
          if ($proc.ExitCode -ne 0) {
            throw "SumatraPDF exited with code $($proc.ExitCode)"
          }
        } else {
          Start-Process -FilePath $localPath -Verb PrintTo -ArgumentList "`"$($job.printerName)`"" -Wait -WindowStyle Hidden
        }

        $doneBody = @{ status = "completed"; computerId = $config.computerId } | ConvertTo-Json
        Invoke-RestMethod -Uri "$ServerUrl/api/agent/jobs/$($job.id)/status" -Method Post -Headers $headers -ContentType "application/json" -Body $doneBody | Out-Null
        $script:LastPrintText = "টোকেন #$($job.tokenNumber) — $($job.fileName)"
        Write-AgentLog "Completed Token #$($job.tokenNumber) — local file wiped."
      } catch {
        $errMsg = $_.Exception.Message
        $failBody = @{ status = "failed"; errorMessage = $errMsg; computerId = $config.computerId } | ConvertTo-Json
        Invoke-RestMethod -Uri "$ServerUrl/api/agent/jobs/$($job.id)/status" -Method Post -Headers $headers -ContentType "application/json" -Body $failBody | Out-Null
        Write-AgentLog "Failed Token #$($job.tokenNumber): $errMsg" "ERROR"
      } finally {
        Secure-DeleteFile -Path $localPath
      }
    }
  } catch {
    $statusCode = 0
    if ($_.Exception.Response) {
      $statusCode = [int]$_.Exception.Response.StatusCode
    }
    if ($statusCode -eq 402) {
      if ($tray) { $tray.Text = "Ozzyl Printing Agent (লকড — সাবস্ক্রিপশন প্রয়োজন)" }
      Write-AgentLog "Subscription required/expired. Printing paused until renewed in Ozzyl Dashboard." "WARN"
      Wait-WithEvents -Seconds 15
      continue
    }
    if ($tray) { $tray.Text = "Ozzyl Printing Agent (অফলাইন) — পুনরায় চেষ্টা করছে..." }
    Write-AgentLog "Sync error: $($_.Exception.Message)" "WARN"
  }

  Wait-WithEvents -Seconds 3
}
