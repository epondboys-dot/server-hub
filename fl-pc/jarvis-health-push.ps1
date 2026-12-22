# FL PC -> Jarvis health readings (owner, Dec 16: "route the Florida PC into the health checks").
# Runs every 10 minutes from Task Scheduler (JarvisHealthPush). Read-only: it reads this PC's GPU, drives, memory and
# uptime and sends one line to Jarvis over SSH with the restricted key jarvis_health_push, which can do nothing else.
# Nothing on this PC listens for connections.
# Every 6 hours it also adds read-only update readings (Dec 17, software updates scout): Windows Update, winget, GPU driver.
$ErrorActionPreference = 'SilentlyContinue'
$key = Join-Path $env:USERPROFILE '.ssh\jarvis_health_push'
$jarvis = 'jarvis@100.80.223.118'
# Read-only update readings (Dec 17, software updates scout): Windows Update items with category, severity and restart,
# winget upgrades, the GPU driver and the OS build. One JSON object; every part is best-effort and nothing is installed.
function Get-JarvisRestartState {
  try {
    if ((Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired' -ErrorAction Stop) -or
        (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending' -ErrorAction Stop)) { return $true }
    return (New-Object -ComObject Microsoft.Update.SystemInfo -ErrorAction Stop).RebootRequired
  } catch { return $null }
}
function Get-JarvisUpdates {
  $u = [ordered]@{ wu = @(); apps = @(); gpu = @() }
  try { $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction Stop
        $u.os = "$((Get-CimInstance Win32_OperatingSystem).Caption) $($cv.DisplayVersion)"; $u.build = "$($cv.CurrentBuild).$($cv.UBR)" } catch {}
  try {
    $r = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().Search('IsInstalled=0 and IsHidden=0')
    if ($null -eq $r -or $r.ResultCode -ne 2) { throw 'Incomplete scan' }
    $u.wu = @(foreach ($x in $r.Updates) { [ordered]@{ title = "$($x.Title)"; kb = (@($x.KBArticleIDs) -join ','); cats = @($x.Categories | ForEach-Object { "$($_.Name)" })
      sev = "$($x.MsrcSeverity)"; reboot = [bool]$x.RebootRequired; driver = ($x.Type -eq 2) } })
  } catch { $u.wu = @(@{ error = 'Windows Update unavailable' }) }
  try {
    $w = (Get-Command winget.exe -ErrorAction SilentlyContinue).Source
    if (-not $w) { $w = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\winget.exe' }
    if (-not (Test-Path -LiteralPath $w)) { $u.appsError = 'winget not found' } else {
      $lines = @(& $w upgrade --accept-source-agreements --disable-interactivity 2>&1 | ForEach-Object { "$_" })
      $hi = -1; for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match 'Name\s+Id\s+Version\s+Available') { $hi = $i; break } }
      if ($hi -lt 0 -or $LASTEXITCODE -ne 0) { $u.appsError = 'No verified winget table' } else {
        $h = $lines[$hi]; $h = $h.Substring($h.IndexOf('Name'))
        $cId = $h.IndexOf(' Id ') + 1; $cVer = $h.IndexOf('Version'); $cAv = $h.IndexOf('Available'); $cSrc = $h.IndexOf('Source')
        foreach ($l in $lines[($hi + 1)..($lines.Count - 1)]) {
          if ($l -match '^-+$' -or $l.Length -le $cAv -or $l -match '^\d+ upgrades? available' -or $l -match 'package\(s\)') { continue }
          $end = if ($cSrc -gt 0 -and $l.Length -gt $cSrc) { $cSrc } else { $l.Length }
          $u.apps += [ordered]@{ name = $l.Substring(0, $cId).Trim(); id = $l.Substring($cId, $cVer - $cId).Trim()
            version = $l.Substring($cVer, $cAv - $cVer).Trim(); available = $l.Substring($cAv, $end - $cAv).Trim() }
        }
      }
    }
  } catch { $u.appsError = 'winget unavailable' }
  try { $nv = "$(& nvidia-smi --query-gpu=driver_version --format=csv,noheader 2>$null | Select-Object -First 1)".Trim() } catch { $nv = '' }
  try { $u.gpu = @(Get-CimInstance Win32_VideoController | Where-Object { $_.Name -notmatch 'Basic Display|Remote|Virtual' } | ForEach-Object {
        [ordered]@{ name = "$($_.Name)"; version = "$($_.DriverVersion)"; date = $(if ($_.DriverDate) { $_.DriverDate.ToString('yyyy-MM-dd') } else { '' }); nv = $(if ($_.Name -match 'NVIDIA') { $nv } else { '' }) } }) } catch {}
  try {
    $bios = Get-CimInstance Win32_BIOS -ErrorAction Stop
    $u.bios = [string]$bios.SMBIOSBIOSVersion
    $u.biosDate = $bios.ReleaseDate.ToString('yyyy-MM-dd')
  } catch {}
  $u.rebootPending = Get-JarvisRestartState
  return $u
}
$h = [ordered]@{ machine = 'FL PC' }
try { $g = (& nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1) -split ',\s*'
      if ($g.Count -ge 5) { $h.gpu = @{ name = $g[0]; temp = [double]$g[1]; util = [double]$g[2]; memUsed = [double]$g[3]; memTotal = [double]$g[4] } } } catch {}
try { $h.board = @((Get-Counter '\Thermal Zone Information(*)\Temperature' -ErrorAction Stop).CounterSamples | ForEach-Object { [math]::Round($_.CookedValue - 273.15, 1) }) } catch {}
try { $h.disks = @(Get-PhysicalDisk | ForEach-Object { $r = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue
      @{ name = $_.FriendlyName; health = "$($_.HealthStatus)"; temp = $r.Temperature; wear = $r.Wear } }) } catch {}
try { $h.volumes = @(Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -gt 0 -and $_.DriveType -eq 'Fixed' } | ForEach-Object { @{ drive = "$($_.DriveLetter):"; freeGB = [math]::Round($_.SizeRemaining / 1GB); sizeGB = [math]::Round($_.Size / 1GB) } }) } catch {}
try { $os = Get-CimInstance Win32_OperatingSystem; $h.memFreeGB = [math]::Round($os.FreePhysicalMemory / 1MB, 1); $h.memTotalGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
      $h.uptimeHours = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours, 1) } catch {}
try { $h.cpuLoad = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average } catch {}
$h.rebootPending = Get-JarvisRestartState
$line = '@@health ' + ($h | ConvertTo-Json -Compress -Depth 4)
$hub = Join-Path $env:USERPROFILE 'hub'; $stamp = Join-Path $hub 'jarvis-updates.stamp'
$lastScan = if (Test-Path $stamp) { (Get-Item $stamp).LastWriteTime } else { [datetime]::MinValue }
if ($args -contains '-Updates' -or ($os.LastBootUpTime -and $lastScan -lt $os.LastBootUpTime) -or ((Get-Date) - $lastScan).TotalHours -ge 6) {
  try { $line += "`n@@updates " + ((Get-JarvisUpdates) | ConvertTo-Json -Compress -Depth 5) } catch {}
}
if ($args -contains '-Print') { $line; exit 0 }
$ack = $line | & ssh -i $key -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=15 -T $jarvis 2>$null
if ($LASTEXITCODE -ne 0 -or $ack -ne 'ok') { exit 1 }
if ($line.Contains('@@updates ')) {
  New-Item -ItemType Directory -Force -Path $hub | Out-Null
  Set-Content -Path $stamp -Value (Get-Date -Format o)
}
