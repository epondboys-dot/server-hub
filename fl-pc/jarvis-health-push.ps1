# FL PC -> Jarvis health readings (owner, Dec 16: "route the Florida PC into the health checks").
# Runs every 10 minutes from Task Scheduler (JarvisHealthPush). Read-only: it reads this PC's GPU, drives, memory and
# uptime and sends one line to Jarvis over SSH with the restricted key jarvis_health_push, which can do nothing else.
# Nothing on this PC listens for connections.
$ErrorActionPreference = 'SilentlyContinue'
$key = Join-Path $env:USERPROFILE '.ssh\jarvis_health_push'
$jarvis = 'jarvis@100.80.223.118'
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
$h.rebootPending = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending')
$line = '@@health ' + ($h | ConvertTo-Json -Compress -Depth 4)
if ($args -contains '-Print') { $line; exit 0 }
$line | & ssh -i $key -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=15 -T $jarvis 2>$null | Out-Null
