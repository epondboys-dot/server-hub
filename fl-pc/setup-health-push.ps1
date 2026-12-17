# One-time setup on the FL PC for Jarvis health readings (safe to rerun). Run as the normal user, no admin needed:
#   powershell -ExecutionPolicy Bypass -File setup-health-push.ps1
# 1. Makes the SSH key jarvis_health_push (no passphrase; Jarvis lets it do one thing only).
# 2. Copies jarvis-health-push.ps1 to %USERPROFILE%\hub and registers the JarvisHealthPush task (every 10 minutes while
#    you are signed in, hidden window).
# 3. Prints the line for Jarvis's authorized_keys. The owner (or Claude, with the owner's OK) adds it on Jarvis.
$ErrorActionPreference = 'Stop'
$ssh = Join-Path $env:USERPROFILE '.ssh'
$key = Join-Path $ssh 'jarvis_health_push'
New-Item -ItemType Directory -Force -Path $ssh | Out-Null
if (-not (Test-Path $key)) { & ssh-keygen -q -t ed25519 -N '""' -C 'fl-pc-health-push' -f $key | Out-Null }
$hub = Join-Path $env:USERPROFILE 'hub'
New-Item -ItemType Directory -Force -Path $hub | Out-Null
$script = Join-Path $hub 'jarvis-health-push.ps1'
Copy-Item -Force (Join-Path $PSScriptRoot 'jarvis-health-push.ps1') $script
# conhost --headless (Windows 10 21H2+ / 11) runs it with no window at all; -WindowStyle Hidden alone still flashes one.
$ps = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`""
$action = if ([Environment]::OSVersion.Version.Build -ge 19044) { New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless $ps" }
          else { New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ($ps -replace '^powershell\.exe ', '') }
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 6) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName 'JarvisHealthPush' -Action $action -Trigger $trigger -Settings $settings -Description 'Sends this PC''s health readings to Jarvis every 10 minutes (read-only).' -Force | Out-Null
$pub = (Get-Content "$key.pub" -Raw).Trim()
Write-Output 'Task JarvisHealthPush registered. Add this ONE line to /Users/jarvis/.ssh/authorized_keys on Jarvis:'
Write-Output ('restrict,from="100.64.0.0/10,fd7a:115c:a1e0::/48",command="/opt/homebrew/opt/node@24/bin/node /opt/jarvis-bot/health-intake.js fl-pc" ' + $pub)
