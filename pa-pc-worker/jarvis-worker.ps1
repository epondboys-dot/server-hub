# Jarvis worker on the PA PC (v3, Nov 25, 2026). The ONLY thing Jarvis's SSH key can run here (forced command in
# C:\ProgramData\ssh\administrators_authorized_keys). Installed to C:\ProgramData\jarvis-worker\ (admin-owned).
# Owner decision (Nov 25): agents work in the Sixes working folder itself, and the PC can build and push, as automated
# as possible, with the owner confirming builds and pushes from Discord.
#   <action> <Tn> <repo> <agent>, prompt on stdin for plan/do:
#   plan       read-only plan against the working folder as it is now (uncommitted work included)
#   do         checkpoint "before", the agent edits the working folder, checkpoint "after"
#   checkpoint back up the working folder (committed + uncommitted, minus .vsconfig/.slnx) to a new GitHub branch
#              checkpoint/pa-<time>, WITHOUT changing the folder, the index or the current branch
#   build      the project's Build_DevelopmentEditor.bat (Jarvis asks the owner to confirm first)
#   push       push the current branch to GitHub; never force, so it refuses if GitHub has newer work
#   status     branch, ahead/behind, changed files, last checkpoint
#   discard    remove an old v1 task copy (G:\AI-Projects\_jarvis-work\<Tn>)
#   selfupdate replace this script with pa-pc-worker/jarvis-worker.ps1 from server-hub main ON GITHUB (fetched here with
#              this PC's own GitHub sign-in, never sent by Jarvis), after a syntax check; the old copy is kept as .prev
#   tools      update Claude Code and Codex on this PC
#   inventory  read-only file sweep: work files and git repos, one JSON line each (Dec 16)
#   updates    read-only: Windows Update items, winget upgrades and the GPU driver, one @@updates JSON line (Dec 17)
# 'Continue' on purpose: Windows PowerShell turns any stderr line from git/claude into a terminating error under
# 'Stop' (git prints progress there even on success). Failures are checked through exit codes instead.
$ErrorActionPreference = 'Continue'
# GitHub sign-in: over SSH, Windows cannot open the owner's saved GitHub login (Credential Manager needs a desktop
# sign-in), so the worker uses its own fine-grained token (lax-sixes read/write, server-hub read only), kept in an
# admin-only file by setup-pa-pc-worker.ps1. The owner's own Git on the desktop is untouched.
$env:GCM_INTERACTIVE = 'never'; $env:GIT_TERMINAL_PROMPT = '0'
# (Passed on every git call: an empty helper drops the desktop-only one, then the worker's own file is used.
#  PowerShell deletes environment variables set to '', so this cannot go through GIT_CONFIG_* variables.)
$GitAuth = if (Test-Path 'C:\ProgramData\jarvis-worker\git-credentials') {
  @('-c', 'credential.helper=', '-c', 'credential.helper=store --file=C:/ProgramData/jarvis-worker/git-credentials')
} else { @() }
# Agent and npm tools live in the user's npm folder, which isn't always on PATH (elevated or SSH sessions).
if (-not $env:APPDATA) { $env:APPDATA = Join-Path $env:USERPROFILE 'AppData\Roaming' }
$NpmDir = Join-Path $env:APPDATA 'npm'
foreach ($d in @($NpmDir,'C:\Program Files\nodejs',(Join-Path $env:USERPROFILE 'AppData\Local\Programs\nodejs'))) {
  if ((Test-Path -LiteralPath $d) -and ($env:Path.Split(';') -notcontains $d)) { $env:Path = "$env:Path;$d" }
}
function Resolve-JarvisAgent([ValidateSet('claude','codex')]$Name) {
  $paths = @((Join-Path $env:USERPROFILE ".local\bin\$Name.exe"), (Join-Path $NpmDir "$Name.cmd"),
    (Join-Path $env:USERPROFILE "AppData\Roaming\npm\$Name.cmd"), "$Name.exe", "$Name.cmd")
  foreach ($p in $paths) {
    $found = Get-Command -Name $p -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($found) { return $found }
  }
}
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$Repos = @{
  'lax-sixes'  = @{ Path = 'G:\AI-Projects\lax-sixes'; Build = 'Lax Video Game\Build_DevelopmentEditor.bat'; Exclude = @(':(exclude,glob)**/.vsconfig', ':(exclude,glob)**/*.slnx') }
  # The Crease (owner, Nov 27): its working folder here; `build` runs its test suite in the folder's own Python environment.
  'the-crease' = @{ Path = 'G:\AI-Projects\content-engine-the-crease'; Test = '.venv\Scripts\python.exe'; TestArgs = @('-m', 'pytest', '-q', '--no-header'); AdminSkip = @('--ignore=tests/db/test_postgres_schema.py'); AdminSkipNote = 'the 16 PostgreSQL tests were skipped: PostgreSQL will not start under an administrator login, which is how Jarvis connects (they pass at the desktop)'; Exclude = @() }
}
$WorkRoot = 'G:\AI-Projects\_jarvis-work'
$Log = Join-Path $WorkRoot 'worker.log'
New-Item -ItemType Directory -Force $WorkRoot | Out-Null
function Note($m) { Add-Content -Path $Log -Value ("{0} {1}" -f (Get-Date -Format s), $m) }
function Fail($m, $code = 2) { Note "FAILED: $m"; [Console]::Error.WriteLine($m); exit $code }

$cmd = "$env:SSH_ORIGINAL_COMMAND".Trim()
if ($cmd -notmatch '^(plan|do|checkpoint|build|push|status|discard|selfupdate|tools|health|inventory|updates|verifyupdate|installupdate|reboot|poweroff|changes|commit|diff) (T\d{1,5}) ([a-z0-9-]{1,40}) (claude|codex|-)( top| mid| light)?( m:[a-z0-9][a-z0-9.-]{0,39})?$') { Fail "Not an allowed worker command: '$cmd'" }
$action, $id, $repoName, $agent = $Matches[1], $Matches[2], $Matches[3], $Matches[4]
# Model tier from Jarvis (Nov 28): top/mid/light -> Claude model, Codex reasoning effort. Usage goes back as a last line "@@usage {...}".
$tier = if ($Matches[5]) { $Matches[5].Trim() } else { '' }
$ClaudeModel = @{ top = 'opus'; mid = 'sonnet'; light = 'haiku' }[$tier]
$CodexEffort = @{ top = 'high'; mid = 'medium'; light = 'low' }[$tier]
# A model the owner named (Nov 29), e.g. m:gpt-6-astra. Overrides the tier's model; Jarvis retries without it if rejected.
$NamedModel = if ($Matches[6]) { $Matches[6].Trim().Substring(2) } else { '' }
if ($NamedModel -and $agent -eq 'claude') { $ClaudeModel = $NamedModel }
$script:UsageLine = $null
$script:AgentStart = $null
if (-not $Repos.ContainsKey($repoName)) { Fail "Unknown project '$repoName' on this machine" }
$P = $Repos[$repoName]; $repo = $P.Path
Note "$action $id $repoName $agent"
function G { $out = & git.exe @GitAuth -C $repo @args 2>&1; if ($LASTEXITCODE -ne 0) { throw "git $($args -join ' '): $($out -join ' ')" }; $out }

# Back up everything in the working folder to a new branch without touching the folder, index or branch:
# a private index starts from HEAD, takes every change (respecting .gitignore, minus local VS files), becomes a
# commit whose parent is HEAD, and only that commit is pushed under refs/heads/checkpoint/...
function Checkpoint($label) {
  $tmpIndex = Join-Path $env:TEMP "jarvis-index-$([guid]::NewGuid().ToString('N'))"
  $env:GIT_INDEX_FILE = $tmpIndex
  try {
    G read-tree HEAD | Out-Null
    G add -A -- . @($P.Exclude) | Out-Null
    $tree = (G write-tree | Select-Object -Last 1).Trim()
  } finally { Remove-Item Env:GIT_INDEX_FILE; Remove-Item $tmpIndex -Force -ErrorAction SilentlyContinue }
  $head = (G rev-parse HEAD | Select-Object -Last 1).Trim()
  $branch = (G rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $msg = "PA rig checkpoint ($label) $stamp on $branch @ $($head.Substring(0,7)); working folder unchanged"
  $commit = (G -c user.name=Jarvis -c user.email=jarvis@localhost commit-tree $tree -p $head -m $msg | Select-Object -Last 1).Trim()
  $ref = "checkpoint/pa-$stamp"
  G push --quiet origin "${commit}:refs/heads/$ref" | Out-Null
  Note "checkpoint $ref $commit ($label)"
  return [pscustomobject]@{ Ref = $ref; Commit = $commit; Tree = $tree }
}

# Read-only update readings (Dec 17, software updates scout): Windows Update items with category, severity and restart,
# winget upgrades, the GPU driver and the OS build. One JSON object; every part is best-effort and nothing is installed.
function Get-JarvisDesktopRestart {
  # Same worker account, limited desktop token, no trigger, files, install or restart.
  $ErrorActionPreference = 'Stop'
  $name = 'JarvisRestartCheck-' + [guid]::NewGuid().ToString('N')
  $body = @"
try {
  `$flag = (New-Object -ComObject Microsoft.Update.SystemInfo -ErrorAction Stop).RebootRequired
  if (`$flag -is [bool]) { if (`$flag) { exit 7311 } else { exit 7312 } }
} catch {}
exit 7313
"@
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($body))
  $exe = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $action = New-ScheduledTaskAction -Execute $exe -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand $encoded"
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 1)
  Register-ScheduledTask -TaskName $name -Action $action -Principal $principal -Settings $settings | Out-Null
  try {
    $before = (Get-ScheduledTaskInfo -TaskName $name).LastRunTime
    Start-ScheduledTask -TaskName $name
    for ($i=0;$i -lt 16;$i++) {
      Start-Sleep -Milliseconds 500
      $info = Get-ScheduledTaskInfo -TaskName $name
      if ($info.LastRunTime -le $before -or (Get-ScheduledTask -TaskName $name).State -ne 'Ready') { continue }
      if ($info.LastTaskResult -eq 7311) { return $true }
      if ($info.LastTaskResult -eq 7312) { return $false }
      break
    }
  } finally {
    Unregister-ScheduledTask -TaskName $name -Confirm:$false | Out-Null
  }
}
function Get-JarvisRestartState {
  $signals = [ordered]@{wu=$null;cbs=$null;system=$null}
  try { $signals.wu = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired' -ErrorAction Stop } catch {}
  try { $signals.cbs = Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending' -ErrorAction Stop } catch {}
  # Retry one transient COM failure. A missing value never counts as a clear reading.
  for ($attempt = 0; $attempt -lt 2; $attempt++) {
    try {
      $value = (New-Object -ComObject Microsoft.Update.SystemInfo -ErrorAction Stop).RebootRequired
      if ($value -is [bool]) { $signals.system = $value; break }
    } catch {}
    if ($attempt -eq 0) { Start-Sleep -Milliseconds 500 }
  }
  if ($null -eq $signals.system -and $signals.Values -notcontains $true) {
    $signals['desktop'] = 'unavailable'
    try {
      $localFlag = Get-JarvisDesktopRestart
      if ($localFlag -is [bool]) {
        $signals.system = $localFlag
        $signals.desktop = 'verified'
      }
    } catch {}
  }
  $script:restartSignals = $signals
  if ($signals.wu -eq $true -or $signals.cbs -eq $true -or $signals.system -eq $true) { return $true }
  if ($signals.Values -contains $null) { return $null }
  return $false
}
function Get-JarvisSevenZip {
  try {
    $exe = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
    $v = (Get-Item -LiteralPath $exe -ErrorAction Stop).VersionInfo.ProductVersion
    if ($v -match '^\d+(\.\d+){1,5}$') { return $v }
  } catch {}
}
function Get-JarvisIdleApps {
  # Only advertise apps the existing installer permits. Never close processes.
  try {
    $names = @(Get-Process -ErrorAction Stop | ForEach-Object { $_.ProcessName })
    if (!$names.Count) { return }
    if (!($names -match '^7z')) { '7zip.7zip' }
    if (!($names -match '^vlc')) { 'VideoLAN.VLC' }
    if (!($names -match '^notepad\+\+')) { 'Notepad++.Notepad++' }
  } catch { return }
}
function Get-JarvisUpdates {
  $u = [ordered]@{ wu = @(); apps = @(); gpu = @() }
  try { $cv = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction Stop
        $u.os = "$((Get-CimInstance Win32_OperatingSystem).Caption) $($cv.DisplayVersion)"; $u.build = "$($cv.CurrentBuild).$($cv.UBR)" } catch {}
  try {
    $r = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().Search('IsInstalled=0 and IsHidden=0')
    if ($null -eq $r -or $r.ResultCode -ne 2) { throw 'Incomplete scan' }
    $u.wu = @(foreach ($x in $r.Updates) { [ordered]@{ title = "$($x.Title)"; kb = (@($x.KBArticleIDs) -join ','); cats = @($x.Categories | ForEach-Object { "$($_.Name)" })
      uid = "$($x.Identity.UpdateID)"; rev = [int]$x.Identity.RevisionNumber; eligible = (Test-JarvisPatch $x)
      sev = "$($x.MsrcSeverity)"; reboot = [bool]$x.RebootRequired; driver = ($x.Type -eq 2) } })
  } catch { $u.wu = @(@{ error = 'Windows Update unavailable' }) }
  try {
    $w = (Get-Command winget.exe -ErrorAction SilentlyContinue).Source
    if (-not $w) { $w = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\winget.exe' }
    if (-not (Test-Path -LiteralPath $w)) { $u.appsError = 'winget not found' } else {
      $lines = @(& $w upgrade --disable-interactivity 2>&1 | ForEach-Object { "$_" })
      $hi = -1; for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match 'Name\s+Id\s+Version\s+Available') { $hi = $i; break } }
      if ($hi -lt 0 -or $LASTEXITCODE -ne 0) { $u.appsError = 'No verified winget table' } else {
        $h = $lines[$hi]; $h = $h.Substring($h.IndexOf('Name'))
        $cId = $h.IndexOf(' Id ') + 1; $cVer = $h.IndexOf('Version'); $cAv = $h.IndexOf('Available'); $cSrc = $h.IndexOf('Source')
        foreach ($l in $lines[($hi + 1)..($lines.Count - 1)]) {
          if ($l -match '^-+$' -or $l.Length -le $cAv -or $l -match '^\d+ upgrades? available' -or $l -match 'package\(s\)') { continue }
          $end = if ($cSrc -gt 0 -and $l.Length -gt $cSrc) { $cSrc } else { $l.Length }
          $u.apps += [ordered]@{ source = $(if ($cSrc -gt 0 -and $l.Length -gt $cSrc) { $l.Substring($cSrc).Trim() }); name = $l.Substring(0, $cId).Trim(); id = $l.Substring($cId, $cVer - $cId).Trim()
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
  $u.restartSignals = $script:restartSignals
  $u.sevenZip = Get-JarvisSevenZip
  $u.idleApps = @(Get-JarvisIdleApps)
  return $u
}
function Test-JarvisPatch($x) {
  $classes = @('0fa1201d-4330-4fa8-8ae9-b877473b6441','e6cf1350-c01b-414d-a61f-263d14d133b4')
  $approved = @($x.Categories | Where-Object { $_.CategoryID -in $classes })
  return ($approved.Count -gt 0 -and $x.Type -eq 1 -and $x.EulaAccepted -eq $true -and
    $x.InstallationBehavior.CanRequestUserInput -eq $false -and $x.Title -notmatch 'Preview|Feature Update')
}
function Invoke-JarvisPatch($uid,$rev) {
  $ErrorActionPreference = 'Stop'
  $s = New-Object -ComObject Microsoft.Update.Session
  $r = $s.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0 and UpdateID='$uid' and RevisionNumber=$rev")
  if ($r.ResultCode -ne 2 -or $r.Updates.Count -ne 1 -or !(Test-JarvisPatch $r.Updates.Item(0))) { exit 20 }
  $installer = $s.CreateUpdateInstaller()
  if ($installer.IsBusy -or $installer.RebootRequiredBeforeInstallation) { exit 20 }
  $download = $s.CreateUpdateDownloader()
  $download.Updates = $r.Updates
  if ($download.Download().ResultCode -ne 2) { exit 21 }
  $installer.Updates = $r.Updates
  $installer.ForceQuiet = $true
  $installer.AllowSourcePrompts = $false
  $result = $installer.Install()
  if ($result.ResultCode -ne 2 -or $result.GetUpdateResult(0).ResultCode -ne 2) { exit 22 }
  if ($result.RebootRequired) { exit 10 }
  exit 0
}
function Start-JarvisPatch($uid,$rev) {
  # Fixed code and typed identifiers only. No editable script or input file.
  $guid = ([guid]::ParseExact($uid,'D')).ToString('D')
  $revision = [int]$rev
  if ($revision -lt 1) { return 'blocked' }
  $ErrorActionPreference = 'Stop'
  $name = 'JarvisPatch-' + [guid]::NewGuid().ToString('N')
  $body = "function Test-JarvisPatch { $(Get-Content Function:\Test-JarvisPatch) }
function Invoke-JarvisPatch { $(Get-Content Function:\Invoke-JarvisPatch) }
Invoke-JarvisPatch '$guid' $revision"
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($body))
  $exe = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
  $run = New-ScheduledTaskAction -Execute $exe -Argument "-NoProfile -NonInteractive -EncodedCommand $encoded"
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
  Register-ScheduledTask -TaskName $name -Action $run -Principal $principal | Out-Null
  $finished = $false
  try {
    $before = (Get-ScheduledTaskInfo -TaskName $name).LastRunTime
    Start-ScheduledTask -TaskName $name
    for ($i=0; $i -lt 660; $i++) {
      Start-Sleep -Seconds 5
      $info = Get-ScheduledTaskInfo -TaskName $name
      if ($info.LastRunTime -le $before -or (Get-ScheduledTask -TaskName $name).State -ne 'Ready') { continue }
      $finished = $true
      switch ($info.LastTaskResult) {
        0 { return 'installed' }
        10 { return 'restart' }
        20 { return 'blocked' }
        default { return 'unknown' }
      }
    }
    return 'unknown'
  } finally {
    if ($finished) { Unregister-ScheduledTask -TaskName $name -Confirm:$false }
  }
}
# winget can display a padded installed version (26.06.00.0 for 26.06).
# Only accept one exact package row. Never infer installation from a missing upgrade offer.
function Get-JarvisAppResult($item,$listed) {
  $pattern = '\s' + [regex]::Escape($item.id) + '\s+(\d+(?:\.\d+){1,5})(?:\s|$)'
  $versions = @(foreach ($line in $listed) {
    if ($line -match $pattern) { $Matches[1] }
  })
  if ($versions.Count -ne 1) { return 'unknown' }
  if ($versions[0] -eq $item.from) { return 'unchanged' }
  if ($versions[0] -eq $item.to) { return 'installed' }
  if ($item.id -eq '7zip.7zip' -and $versions[0] -match ('^' + [regex]::Escape($item.to) + '(?:\.0+)+$')) { return 'installed' }
  return 'unknown'
}
function Install-JarvisUpdate($item,$scan) {
  if ($item.maintenance) {
    # A batch is one closed app per call. Check the deadline again after the local scan.
    $ms = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
    if ($item.id -or $item.until -isnot [long] -or $item.until -le $ms -or $item.until -gt ($ms + 300000)) { return 'blocked' }
    $item = $item.maintenance
    if ($item.id -notin @('7zip.7zip','VideoLAN.VLC','Notepad++.Notepad++') -or
        $scan.wu -isnot [array] -or $scan.wuPartial -or $scan.wu.error -or
        $item.from -isnot [string] -or $item.to -isnot [string] -or
        $item.from -notmatch '^\d{1,8}(\.\d{1,8}){1,5}$' -or $item.to -notmatch '^\d{1,8}(\.\d{1,8}){1,5}$') { return 'blocked' }
    $old = @($item.from.Split('.') | ForEach-Object { [int]$_ })
    $new = @($item.to.Split('.') | ForEach-Object { [int]$_ })
    if ($old[0] -ne $new[0]) { return 'blocked' }
    $delta = 0
    for ($n=1; $n -lt 6 -and !$delta; $n++) { $delta = [int]$new[$n] - [int]$old[$n] }
    if ($delta -le 0) { return 'blocked' }
  }
  if ($scan.rebootPending -ne $false -or $item.id -isnot [string]) { return 'blocked' }
  if ($item.id -match '^KB[0-9]{6,8}$') {
    $rows = @($scan.wu | Where-Object { "KB$($_.kb)" -eq $item.id })
    if ($rows.Count -ne 1 -or !$rows[0].eligible -or $rows[0].uid -ne $item.uid -or $rows[0].rev -ne $item.rev) { return 'blocked' }
    return Start-JarvisPatch $rows[0].uid $rows[0].rev
  }
  if ($item.id -notin @('7zip.7zip','VideoLAN.VLC','Notepad++.Notepad++')) { return 'blocked' }
  if ($item.id -notin $scan.idleApps -or $item.id -notin @(Get-JarvisIdleApps)) { return 'blocked' }
  $apps = @($scan.apps | Where-Object { $_.id -eq $item.id })
  $a = $apps[0]
  if ($scan.appsError -or $apps.Count -ne 1 -or $a.source -ne 'winget' -or $a.version -ne $item.from -or
      $a.available -ne $item.to -or $a.available -notmatch '^\d+(\.\d+){1,5}$' -or $a.version -eq $a.available) { return 'blocked' }
  $w = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\winget.exe'
  if (!(Test-Path -LiteralPath $w)) { return 'blocked' }
  & $w upgrade --exact --id $a.id --version $a.available --source winget --silent --disable-interactivity *> $null
  $listed = & $w list --exact --id $a.id --source winget --disable-interactivity 2>$null
  if ($LASTEXITCODE -ne 0) { return 'unknown' }
  $outcome = Get-JarvisAppResult $item $listed
  if ($outcome -eq 'installed' -and (Get-JarvisRestartState) -eq $true) { return 'restart' }
  return $outcome
}
# Read-only follow-up. Never pass the verification request to an installer.
function Test-JarvisInstalledUpdate($item) {
  $ErrorActionPreference = 'Stop'
  if ($item.id -in @('7zip.7zip','VideoLAN.VLC','Notepad++.Notepad++')) {
    if ($item.from -notmatch '^\d+(\.\d+){1,5}$' -or $item.to -notmatch '^\d+(\.\d+){1,5}$') { return 'unknown' }
    if ($item.id -eq '7zip.7zip') {
      $v = Get-JarvisSevenZip
      if ($v) { return Get-JarvisAppResult $item @("7-Zip 7zip.7zip $v") }
    }
    $w = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps\winget.exe'
    $listed = & $w list --exact --id $item.id --source winget --disable-interactivity 2>$null
    if ($LASTEXITCODE -ne 0) { return 'unknown' }
    return Get-JarvisAppResult $item $listed
  }
  if ($item.id -notmatch '^KB[0-9]{6,8}$' -or $item.uid -notmatch '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' -or
      $item.rev -notmatch '^[1-9][0-9]{0,8}$') { return 'unknown' }
  $uid = [guid]::ParseExact([string]$item.uid,'D')
  $rev = [int]$item.rev
  $search = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
  $search.Online = $false
  $r = $search.Search("IsInstalled=1 and UpdateID='$uid' and RevisionNumber=$rev")
  if ($r.ResultCode -eq 2 -and $r.Updates.Count -eq 1 -and
      @($r.Updates.Item(0).KBArticleIDs) -contains $item.id.Substring(2)) { return 'installed' }
  return 'unknown'
}
switch ($action) {
  'verifyupdate' {
    if ($cmd -ne 'verifyupdate T0 lax-sixes -') { Fail 'Invalid verification request' }
    try {
      $item = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
      $result = Test-JarvisInstalledUpdate $item
      $restart = Get-JarvisRestartState
      Write-Output ('@@verified ' + (@{result=$result;restart=$restart} | ConvertTo-Json -Compress))
    } catch { Write-Output '@@verified {"result":"unknown"}' }
    exit 0
  }
  'installupdate' {
    if ($cmd -ne 'installupdate T0 lax-sixes -') { Fail 'Invalid installation request' }
    try {
      $item = [Console]::In.ReadToEnd() | ConvertFrom-Json -ErrorAction Stop
      $status = Install-JarvisUpdate $item (Get-JarvisUpdates)
    } catch { $status = 'unknown' }
    Note "installupdate result $status"
    Write-Output "@@install $status"; exit 0
  }
  'updates' {
    # Read-only readings for Jarvis's software updates scout (owner, Dec 17). Nothing is installed.
    Write-Output ('@@updates ' + ((Get-JarvisUpdates) | ConvertTo-Json -Compress -Depth 5)); exit 0
  }
  'selfupdate' {
    $env:GCM_INTERACTIVE = 'never'; $env:GIT_TERMINAL_PROMPT = '0'
    $src = 'C:\ProgramData\jarvis-worker\src'
    if (-not (Test-Path "$src\.git")) { $o = & git.exe @GitAuth clone -q --depth 1 https://github.com/epondboys-dot/server-hub.git $src 2>&1 }
    else { $o = & git.exe @GitAuth -C $src fetch -q --depth 1 origin main 2>&1; if ($LASTEXITCODE -eq 0) { $o = & git.exe @GitAuth -C $src reset -q --hard FETCH_HEAD 2>&1 } }
    if ($LASTEXITCODE -ne 0) { Fail "Couldn't get server-hub from GitHub on this PC: $($o -join ' ')" }
    $new = Join-Path $src 'pa-pc-worker\jarvis-worker.ps1'; $rev = (& git.exe @GitAuth -C $src rev-parse --short HEAD)
    if (-not (Test-Path $new)) { Fail "server-hub $rev has no pa-pc-worker\jarvis-worker.ps1" }
    $errs = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($new, [ref]$null, [ref]$errs)
    if ($errs -and $errs.Count) { Fail "server-hub $rev worker has syntax errors; kept the current one: $($errs[0].Message)" }
    $self = $PSCommandPath
    $norm = { param($f) ((Get-Content -Raw $f) -replace "`r`n", "`n").Trim() }
    # Codex desktop-session runner (Dec 1): copy it next to the worker and make sure its scheduled task exists.
    $runnerNew = Join-Path $src 'pa-pc-worker\codex-runner.ps1'; $runner = Join-Path (Split-Path $self) 'codex-runner.ps1'
    if (Test-Path $runnerNew) {
      $rerrs = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($runnerNew, [ref]$null, [ref]$rerrs)
      if (-not ($rerrs -and $rerrs.Count) -and (-not (Test-Path $runner) -or (& $norm $runnerNew) -ne (& $norm $runner))) { Copy-Item $runnerNew $runner -Force; Note "codex runner updated to server-hub $rev" }
      if ((Test-Path $runner) -and -not (Get-ScheduledTask -TaskName 'JarvisCodexRunner' -ErrorAction SilentlyContinue)) {
        try {
          $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$runner`""
          $pr = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
          $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances Queue -ExecutionTimeLimit (New-TimeSpan -Hours 2)
          # -ErrorAction Stop: over SSH Windows refuses this, and without it the refusal was silent (Dec 2: "registered"
          # was logged at every update while the task never existed, so Codex kept running blind in the SSH session).
          Register-ScheduledTask -TaskName 'JarvisCodexRunner' -Action $act -Principal $pr -Settings $set -Description 'Runs Jarvis Codex jobs in the logged-in desktop session (Codex sandbox needs it).' -ErrorAction Stop | Out-Null
          if (Get-ScheduledTask -TaskName 'JarvisCodexRunner' -ErrorAction SilentlyContinue) { Note 'codex runner task registered' } else { Note 'codex runner task: Windows did not keep it; register it from the desktop session' }
        } catch { Note "codex runner task: $($_.Exception.Message)" }
      }
    }
    if ((& $norm $new) -eq (& $norm $self)) { Write-Output "PA PC worker already current (server-hub $rev)."; exit 0 }
    Copy-Item $self "$self.prev" -Force; Copy-Item $new $self -Force
    Note "selfupdate to server-hub $rev"
    Write-Output "PA PC worker updated to server-hub $rev (previous copy kept as jarvis-worker.ps1.prev)."; exit 0
  }
  'tools' {
    $msgs = @()
    if (Get-Command claude -ErrorAction SilentlyContinue) { $o = & claude update 2>&1; $msgs += "Claude Code: $((($o | Select-Object -Last 1) -as [string]).Trim())" }
    if (Get-Command codex.cmd -ErrorAction SilentlyContinue) { $o = & npm.cmd install -g --silent '@openai/codex@latest' 2>&1; $msgs += "Codex: $((& codex.cmd --version 2>&1 | Select-Object -Last 1))" }
    Write-Output ("PA PC tools: " + ($msgs -join '; ')); exit 0
  }
  'poweroff' {
    # Owner-confirmed kill switch from Jarvis (Dec 3): the whole hub switches off. Someone presses the power button to
    # bring the PA PC back. 30 seconds' notice; `shutdown /a` at the PC cancels it.
    Note 'poweroff requested by Jarvis (kill switch)'
    & shutdown.exe /s /t 30 /c 'Jarvis kill switch: the owner confirmed a full hub shutdown.' 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "Windows refused the shutdown (code $LASTEXITCODE)." }
    Write-Output 'PA PC shutting down in 30 seconds.'; exit 0
  }
  'reboot' {
    # Owner-confirmed restart from Jarvis (Dec 1): gets the PA PC back to a signed-in desktop when it is stuck at the
    # sign-in screen (autologin signs in after a restart). One minute's notice; `shutdown /a` at the PC cancels it.
    Note 'reboot requested by Jarvis'
    & shutdown.exe /r /t 60 /c 'Jarvis: restart requested by the owner (autologin will sign back in).' 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Fail "Windows refused the restart (code $LASTEXITCODE)." }
    Write-Output 'Windows accepted the restart (60 seconds notice). Automatic sign-in is intended to restore desktop access; updates may take longer. Check `recovery check` after it returns.'; exit 0
  }
  'inventory' {
    # Read-only file sweep for Jarvis (Dec 16, owner: "a file sweep across the FL PC and PA PC to make sure information
    # is on Jarvis and organized"). Lists work files (documents, decks, sheets, media) and git repos with work not on
    # GitHub. Never opens, moves or changes a file. One JSON object per line: type file, repo or root.
    $skip = @('node_modules','.git','.venv','venv','__pycache__','.cache','.next','dist','obj','bin','.vs','.idea','Binaries','Intermediate',
      'DerivedDataCache','Saved','AppData','$RECYCLE.BIN','System Volume Information','Program Files','Program Files (x86)','Windows','ProgramData',
      'SteamLibrary','steamapps','Epic Games','XboxGames','Riot Games','Battle.net','WindowsApps','site-packages','.gradle','coverage','.wrangler',
      '.claude','.codex','.cursor','_jarvis-work')
    $kinds = @{ pdf='Documents';docx='Documents';doc='Documents';rtf='Documents';md='Documents';txt='Documents'
      pptx='Presentations';ppt='Presentations';key='Presentations';xlsx='Data';xls='Data';csv='Data'
      png='Images';jpg='Images';jpeg='Images';webp='Images';gif='Images';heic='Images';svg='Images'
      mp4='Videos';mov='Videos';mkv='Videos';webm='Videos';mp3='Audio';m4a='Audio';wav='Audio'
      psd='Design';ai='Design';blend='Design';fbx='Design';zip='Archives';'7z'='Archives';rar='Archives';html='Web pages' }
    $repoKinds = @('Presentations','Data','Videos','Audio','Design','Archives')
    $roots = @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Used -gt 0 -and $_.Root -ne 'C:\' } | ForEach-Object { $_.Root })
    foreach ($f in 'Desktop','Documents','Downloads','OneDrive\Desktop','OneDrive\Documents') { $p = Join-Path $env:USERPROFILE $f; if (Test-Path $p) { $roots += $p } }
    foreach ($root in $roots) {
      $listed = 0; $scanned = 0; $stack = New-Object System.Collections.Stack; $stack.Push(@($root, $null))
      while ($stack.Count -gt 0) {
        $dir, $inRepo = $stack.Pop()
        if (-not $inRepo -and (Test-Path -LiteralPath (Join-Path $dir '.git'))) {
          $inRepo = $dir
          $o = [ordered]@{ type='repo'; machine='pa-pc'; path=$dir; remote=(& git.exe -C $dir remote get-url origin 2>$null); branch=(& git.exe -C $dir rev-parse --abbrev-ref HEAD 2>$null)
            dirty=@(& git.exe -C $dir status --porcelain 2>$null).Count; ahead=(& git.exe -C $dir rev-list --count '@{u}..HEAD' 2>$null); last=(& git.exe -C $dir log -1 --format=%cI 2>$null) }
          Write-Output ($o | ConvertTo-Json -Compress)
        }
        try { $entries = [System.IO.Directory]::EnumerateFileSystemEntries($dir) } catch { continue }
        foreach ($p in $entries) {
          try { $attr = [System.IO.File]::GetAttributes($p) } catch { continue }
          $name = [System.IO.Path]::GetFileName($p)
          if ($attr -band [System.IO.FileAttributes]::Directory) {
            if ($skip -notcontains $name -and -not ($attr -band [System.IO.FileAttributes]::ReparsePoint)) { $stack.Push(@($p, $inRepo)) }
            continue
          }
          $scanned++
          $ext = [System.IO.Path]::GetExtension($name).TrimStart('.').ToLower(); $kind = $kinds[$ext]
          if (-not $kind -or ($inRepo -and $repoKinds -notcontains $kind) -or $listed -ge 25000) { continue }
          try { $fi = New-Object System.IO.FileInfo $p } catch { continue }
          if ($ext -eq 'txt' -and $fi.Length -gt 5MB) { continue }
          $listed++
          Write-Output ([ordered]@{ type='file'; machine='pa-pc'; root=$root; path=$p; name=$name; ext=$ext; kind=$kind; size=$fi.Length
            mtime=$fi.LastWriteTimeUtc.ToString('o'); repo=$inRepo } | ConvertTo-Json -Compress)
        }
      }
      Write-Output ([ordered]@{ type='root'; machine='pa-pc'; root=$root; listed=$listed; scanned=$scanned; truncated=($listed -ge 25000) } | ConvertTo-Json -Compress)
    }
    Note 'inventory listed'
    exit 0
  }
  'health' {
    # Read-only machine readings for Jarvis's health checks (Nov 29). One JSON line; every part is best-effort.
    $h = [ordered]@{ machine = 'PA PC' }
    try { $g = (& nvidia-smi --query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits 2>$null | Select-Object -First 1) -split ',\s*'
          if ($g.Count -ge 5) { $h.gpu = @{ name = $g[0]; temp = [double]$g[1]; util = [double]$g[2]; memUsed = [double]$g[3]; memTotal = [double]$g[4] } } } catch {}
    try { $h.board = @((Get-Counter '\Thermal Zone Information(*)\Temperature' -ErrorAction Stop).CounterSamples | ForEach-Object { [math]::Round($_.CookedValue - 273.15, 1) }) } catch {}
    try { $h.disks = @(Get-PhysicalDisk | ForEach-Object { $r = $_ | Get-StorageReliabilityCounter -ErrorAction SilentlyContinue
          @{ name = $_.FriendlyName; health = "$($_.HealthStatus)"; temp = $r.Temperature; wear = $r.Wear } }) } catch {}
    try { $h.volumes = @(Get-Volume | Where-Object { $_.DriveLetter -and $_.Size -gt 0 } | ForEach-Object { @{ drive = "$($_.DriveLetter):"; freeGB = [math]::Round($_.SizeRemaining / 1GB); sizeGB = [math]::Round($_.Size / 1GB) } }) } catch {}
    try { $os = Get-CimInstance Win32_OperatingSystem; $h.memFreeGB = [math]::Round($os.FreePhysicalMemory / 1MB, 1); $h.memTotalGB = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
          $h.uptimeMinutes = [math]::Floor(((Get-Date) - $os.LastBootUpTime).TotalMinutes)
          $h.uptimeHours = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours, 1)
          $h.bootTimeMs = ([DateTimeOffset]$os.LastBootUpTime).ToUnixTimeMilliseconds() } catch {}
    try { $h.cpuLoad = (Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average } catch {}
    # Who is signed in at the desktop: Codex jobs run there (codex-runner.ps1). Empty = sitting at the sign-in screen.
    try { $h.desktopUser = "$((Get-CimInstance Win32_ComputerSystem).UserName)" } catch {}
    $h.codexRunner = [bool](Get-ScheduledTask -TaskName 'JarvisCodexRunner' -ErrorAction SilentlyContinue)
    try { $h.codexRunnerState = [string](Get-ScheduledTask -TaskName 'JarvisCodexRunner' -ErrorAction Stop).State } catch {}
    # Read only the enable flag, never the stored automatic-login password.
    try { $h.autoLogonEnabled = (Get-ItemPropertyValue 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' -Name AutoAdminLogon -ErrorAction Stop) -eq '1' } catch {}
    try { $ss = Get-CimInstance Win32_Service -Filter "Name='sshd'" -ErrorAction Stop; if ($ss) { $h.sshStartMode = [string]$ss.StartMode; $h.sshState = [string]$ss.State } } catch {}
    # Dec 3: Codex is the main agent for Sixes and Crease; check it starts at all (Jarvis's own copies hung Dec 1-2).
    $probes = @{}
    foreach ($name in @('claude','codex')) {
      $tool = Resolve-JarvisAgent $name
      $h["$($name)Version"] = 'missing'
      if ($tool) {
        $probes[$name] = Start-Job -ScriptBlock {
          param($p)
          $line = (& $p --version 2>$null | Select-Object -First 1)
          if ($LASTEXITCODE -eq 0 -and "$line" -match '\b\d+\.\d+(?:\.\d+)?\b') { $Matches[0] } else { 'failed' }
        } -ArgumentList $tool.Source
      }
    }
    if ($probes.Count) {
      Wait-Job -Job @($probes.Values) -Timeout 20 | Out-Null
      foreach ($name in $probes.Keys) {
        $job = $probes[$name]
        $h["$($name)Version"] = if ($job.State -eq 'Completed') { "$(Receive-Job $job)" } else { 'HUNG' }
        Remove-Job $job -Force
      }
    }
    $h.rebootPending = Get-JarvisRestartState
    $h.restartSignals = $script:restartSignals
    Write-Output ('@@health ' + ($h | ConvertTo-Json -Compress -Depth 4)); exit 0
  }
  'status' {
    G fetch --quiet origin | Out-Null
    $b = (G rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()
    $ab = (G rev-list --left-right --count "HEAD...origin/$b" | Select-Object -Last 1).Trim() -split '\s+'
    $changed = @(& git.exe @GitAuth -C $repo status --porcelain).Count
    $last = (& git.exe @GitAuth -C $repo ls-remote --heads origin 'checkpoint/pa-*' | ForEach-Object { ($_ -split "`t")[1] -replace '^refs/heads/', '' } | Sort-Object | Select-Object -Last 1)
    Write-Output "$(@{ 'lax-sixes' = 'Sixes'; 'the-crease' = 'The Crease' }[$repoName]) on the PA PC: branch $b, $($ab[0]) ahead / $($ab[1]) behind GitHub, $changed changed or new files. Last checkpoint: $(if ($last) { $last } else { 'none yet' })."
    exit 0
  }
  'checkpoint' { $c = Checkpoint 'requested'; Write-Output "Backed up to GitHub branch $($c.Ref) ($($c.Commit.Substring(0,7))). The working folder was not changed."; exit 0 }
  # Training (owner, Dec 7): the text diff a `do` task saved (below), for Jarvis's local-model examples. Read-only.
  'diff' {
    $f = Join-Path $WorkRoot "diffs\$id.patch"
    if ($id -eq 'T0' -or -not (Test-Path -LiteralPath $f)) { Write-Output "No saved diff for $id."; exit 0 }
    [Console]::Out.Write([IO.File]::ReadAllText($f, [Text.UTF8Encoding]::new($false))); exit 0
  }
  # Owner commit from Discord (Dec 2). `changes` lists what a commit would include; `commit` (after the owner types
  # `confirm commit`) stages everything except .vsconfig/.slnx (owner rule: never commit them) and commits on the
  # current branch. Never pushes; `push sixes` is its own confirmed step.
  'changes' {
    $b = (G rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()
    $all = @(& git.exe @GitAuth -C $repo -c core.quotepath=off status --porcelain --untracked-files=all)
    $keep = @($all | Where-Object { $_ -notmatch '\.(vsconfig|slnx)"?$' }); $left = $all.Count - $keep.Count
    if (-not $keep.Count) { Write-Output "Nothing to commit on $b$(if ($left) { " ($left .vsconfig/.slnx file(s) left out, as always)" })."; exit 0 }
    Write-Output "Would commit $($keep.Count) file(s) on branch ${b}:"
    $keep | Select-Object -First 25 | ForEach-Object { $code = $_.Substring(0, 2).Trim(); $word = @{ M = 'changed'; A = 'added'; D = 'deleted'; R = 'renamed'; '??' = 'new' }[$code]; if (-not $word) { $word = $code }; Write-Output "- $word $($_.Substring(3).Trim('"'))" }
    if ($keep.Count -gt 25) { Write-Output "- and $($keep.Count - 25) more" }
    if ($left) { Write-Output "Left out: $left .vsconfig/.slnx file(s) (never committed)." }
    exit 0
  }
  'commit' {
    $b = (G rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()
    if ($b -notmatch '^[A-Za-z0-9._/-]+$' -or $b -eq 'HEAD') { Fail "Not on a named branch ($b); nothing committed." }
    G add -A -- . ':(glob,exclude)**/*.vsconfig' ':(glob,exclude)**/*.slnx' | Out-Null
    & git.exe @GitAuth -C $repo reset -q -- ':(glob)**/*.vsconfig' ':(glob)**/*.slnx' 2>&1 | Out-Null   # in case they were staged earlier
    & git.exe @GitAuth -C $repo diff --cached --quiet; if ($LASTEXITCODE -eq 0) { Write-Output "Nothing to commit on $b."; exit 0 }
    $msg = if ($id -ne 'T0') { "Owner commit from Discord (includes Jarvis $id)" } else { 'Owner commit from Discord' }
    $who = @(); if (-not "$(& git.exe -C $repo config user.email)".Trim()) { $who = @('-c', 'user.name=Jarvis', '-c', 'user.email=jarvis@localhost') }  # the owner's own identity when set
    G @who commit -q -m $msg | Out-Null
    $c = (G log -1 --format='%h' | Select-Object -Last 1).Trim()
    $stat = (G show --stat --format='' HEAD | Select-Object -Last 1).Trim()
    Note "commit $c on $b ($stat)"
    Write-Output "Committed $c on ${b}: $stat. Not pushed yet; send ``push $(@{ 'lax-sixes' = 'sixes'; 'the-crease' = 'crease' }[$repoName])`` to send it to GitHub."
    exit 0
  }
  'push' {
    $b = (G rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()
    if ($b -notmatch '^[A-Za-z0-9._/-]+$' -or $b -eq 'HEAD') { Fail "Not on a named branch ($b); nothing pushed." }
    $out = & git.exe @GitAuth -C $repo push origin "HEAD:refs/heads/$b" 2>&1   # never --force
    if ($LASTEXITCODE -ne 0) { Fail "Push refused (nothing overwritten). GitHub likely has newer commits on $b; sync the rigs first.`n$($out -join "`n")" 4 }
    Write-Output "Pushed $b to GitHub (fast-forward only). Uncommitted changes are not part of a push; checkpoints back those up."
    exit 0
  }
  'build' {
    if ($P.Test) {   # projects without a compile step: run the test suite
      $py = Join-Path $repo $P.Test
      if (-not (Test-Path $py)) { Fail "Test runner not found: $py" }
      $logFile = Join-Path $WorkRoot ("test-{0}-{1}.log" -f $repoName, (Get-Date -Format 'yyyyMMdd-HHmmss'))
      $start = Get-Date
      $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
      $testArgs = @($P.TestArgs); if ($isAdmin -and $P.AdminSkip) { $testArgs += $P.AdminSkip }
      Push-Location $repo; & $py @testArgs *> $logFile; $code = $LASTEXITCODE; Pop-Location
      $mins = [math]::Round(((Get-Date) - $start).TotalMinutes, 1)
      $lines = Get-Content $logFile
      $summary = ($lines | Where-Object { $_ -match '\b(passed|failed|error)\b.* in [0-9.]+s' } | Select-Object -Last 1)
      $failed = @($lines | Where-Object { $_ -match '^(FAILED|ERROR) ' } | ForEach-Object { ($_ -replace '^(FAILED|ERROR) ', '- ') -replace ' - .*$', '' })
      Note "test $repoName exit $code in $mins min ($logFile)"
      $label = @{ 'lax-sixes' = 'Sixes'; 'the-crease' = 'The Crease' }[$repoName]
      $skipNote = if ($isAdmin -and $P.AdminSkipNote) { "`nNote: $($P.AdminSkipNote)." } else { '' }
      if ($code -ne 0) {
        Write-Output "**$label tests: FAILED** ($(if ($summary) { $summary.Trim('= ') } else { "exit $code" }); $mins min)"
        if ($failed.Count) { Write-Output 'Failing:'; $failed | Select-Object -First 10 }
        Write-Output "Full log on the PA PC: $logFile$skipNote"; exit 5
      }
      Write-Output "**$label tests: passed** ($(if ($summary) { $summary.Trim('= ') } else { 'all' }); $mins min)$skipNote"
      exit 0
    }
    $bat = Join-Path $repo $P.Build
    if (-not (Test-Path $bat)) { Fail "Build script not found: $bat" }
    $logFile = Join-Path $WorkRoot ("build-{0}-{1}.log" -f $id, (Get-Date -Format 'yyyyMMdd-HHmmss'))
    $start = Get-Date
    & cmd.exe /c "`"$bat`"" *> $logFile
    $code = $LASTEXITCODE; $mins = [math]::Round(((Get-Date) - $start).TotalMinutes, 1)
    $tail = Get-Content $logFile -Tail 25 | Where-Object { $_.Trim() }
    $errors = Select-String -Path $logFile -Pattern 'error [A-Z]+\d+|: error|Error:' | Select-Object -First 8 | ForEach-Object { $_.Line.Trim() }
    Note "build $id exit $code in $mins min ($logFile)"
    if ($code -ne 0) { Write-Output "BUILD FAILED after $mins min. Log: $logFile"; if ($errors) { $errors }; $tail | Select-Object -Last 10; exit 5 }
    Write-Output "BUILD SUCCEEDED in $mins min (SixesGameEditor, Win64 Development). Log: $logFile"; $tail | Select-Object -Last 4
    exit 0
  }
  'discard' {
    $wt = Join-Path $WorkRoot $id
    if (Test-Path $wt) { & git.exe @GitAuth -C $repo worktree remove --force $wt 2>&1 | Out-Null }
    & git.exe @GitAuth -C $repo worktree prune 2>&1 | Out-Null; & git.exe @GitAuth -C $repo branch -D "jarvis/$id" 2>&1 | Out-Null
    Write-Output "Removed any old copy for $id. The working folder was not changed."; exit 0
  }
}

# plan / do: the agent works on the working folder itself
$prompt = [Console]::In.ReadToEnd()
if (-not $prompt.Trim()) { Fail 'No prompt on stdin' }
$agentCmd = Resolve-JarvisAgent $agent
if (-not $agentCmd) { Fail "$agent unavailable in the worker session. Check the desktop install and worker health." 3 }
Note "agent start $id $agent"
trap { Note "ERROR in $id at line $($_.InvocationInfo.ScriptLineNumber): $($_.Exception.Message)"; [Console]::Error.WriteLine("Worker error at line $($_.InvocationInfo.ScriptLineNumber): $($_.Exception.Message)"); exit 3 }
$readTools = @('Read', 'Glob', 'Grep')
$blocked = @('Bash', 'WebFetch', 'WebSearch', 'NotebookEdit')   # no shell at all: building, pushing and git are the worker's job
# Codex jobs go to the JarvisCodexRunner scheduled task (codex-runner.ps1), which runs in the owner's logged-in desktop
# session where Codex's Windows sandbox works. Returns $null when that isn't possible (no task, nobody logged on).
function CodexInDesktopSession($argList) {
  $task = Get-ScheduledTask -TaskName 'JarvisCodexRunner' -ErrorAction SilentlyContinue
  $user = (Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue).UserName
  if (-not $task -or -not $user) { return $null }
  $jobs = Join-Path $WorkRoot 'codex-jobs'; New-Item -ItemType Directory -Force -Path $jobs | Out-Null
  $base = Join-Path $jobs "$id-$([guid]::NewGuid().ToString('N').Substring(0, 8))"
  @{ cwd = $repo; args = @($argList); prompt = $prompt } | ConvertTo-Json -Depth 4 | Out-File -FilePath "$base.job.json" -Encoding utf8
  try { Start-ScheduledTask -TaskName 'JarvisCodexRunner' -ErrorAction Stop } catch { Remove-Item "$base.job.json" -Force -ErrorAction SilentlyContinue; Note "codex runner start failed: $($_.Exception.Message)"; return $null }
  $deadline = (Get-Date).AddMinutes(110)
  while ((Get-Date) -lt $deadline -and -not (Test-Path "$base.result.json")) { Start-Sleep -Seconds 2 }
  if (-not (Test-Path "$base.result.json")) { Remove-Item "$base.job.json" -Force -ErrorAction SilentlyContinue; return @{ code = 124; log = "Codex in the desktop session didn't finish in time (timed out)." } }
  $r = Get-Content "$base.result.json" -Raw -Encoding UTF8 | ConvertFrom-Json
  $log = if (Test-Path "$base.log") { Get-Content "$base.log" -Raw -Encoding UTF8 } else { '' }
  Remove-Item "$base.*" -Force -ErrorAction SilentlyContinue
  return @{ code = [int]$r.code; log = $log }
}
function RunAgent($write) {
  Push-Location $repo
  try {
    if ($agent -eq 'codex') {
      $cj = Join-Path $WorkRoot 'codex-jobs'; New-Item -ItemType Directory -Force -Path $cj | Out-Null
      $outFile = Join-Path $cj "out-$id-$([guid]::NewGuid().ToString('N')).txt"   # readable from both the SSH and the desktop session
      $script:AgentStart = Get-Date
      $effortArgs = if ($CodexEffort) { @('-c', "model_reasoning_effort=`"$CodexEffort`"") } else { @() }
      if ($NamedModel) { $effortArgs = @('-m', $NamedModel) + $effortArgs }
      $argList = @('exec', '--skip-git-repo-check', '-s', $(if ($write) { 'workspace-write' } else { 'read-only' })) + $effortArgs + @('-o', $outFile, '-')
      # Codex's sandbox can't start in this SSH session; run it in the owner's desktop session when that's possible.
      # The desktop session uses the owner's own sandbox setting ('elevated'): project folders grant write access to its
      # CodexSandboxUsers group. Forcing 'unelevated' there let Codex read but not save (T51, Dec 2).
      $viaDesk = CodexInDesktopSession $argList
      if ($viaDesk) { $res = $viaDesk.log; $code = $viaDesk.code; Note "codex $id ran in the desktop session" }
      else {
        # Over SSH the 'elevated' sandbox times out (T40, Nov 29); 'unelevated' at least reads there.
        $sshArgs = @($argList[0..3]) + @('-c', 'windows.sandbox="unelevated"') + @($argList[4..($argList.Count - 1)])
        $res = $prompt | & $agentCmd.Source @sshArgs 2>&1; $code = $LASTEXITCODE; Note "codex $id ran in the SSH session (desktop runner unavailable)"
      }
      $script:UsageLine = '@@usage ' + (@{ ms = [int]((Get-Date) - $script:AgentStart).TotalMilliseconds } | ConvertTo-Json -Compress)
      Note "codex $id exit $code, output file $(Test-Path $outFile)"
      $last = if (Test-Path $outFile) { Get-Content $outFile -Raw -Encoding UTF8; Remove-Item $outFile -Force } else { '' }
      if ($code -ne 0) { [Console]::Error.WriteLine(($res | Out-String)); exit 3 }
      if (-not "$last".Trim()) { [Console]::Error.WriteLine("Codex returned nothing (exit $code). $(($res | Out-String).Trim())"); exit 3 }
      return $last
    }
    $tools = if ($write) { $readTools + @('Edit', 'Write') } else { $readTools }
    $deny = if ($write) { $blocked } else { $blocked + @('Edit', 'Write') }
    $env:CLAUDE_CODE_USE_POWERSHELL_TOOL = '0'
    $script:AgentStart = Get-Date
    $modelArgs = if ($ClaudeModel) { @('--model', $ClaudeModel) } else { @() }
    $res = $prompt | & $agentCmd.Source -p @modelArgs --permission-mode $(if ($write) { 'acceptEdits' } else { 'default' }) --allowedTools @tools --disallowedTools @deny --output-format json 2>&1
    $code = $LASTEXITCODE
    if ($code -ne 0 -and $ClaudeModel) {   # the plan may not include that model: once more on the default
      Note "claude $id exit $code with --model $ClaudeModel; retrying on the default model"
      $ClaudeModel = $null
      $res = $prompt | & $agentCmd.Source -p --permission-mode $(if ($write) { 'acceptEdits' } else { 'default' }) --allowedTools @tools --disallowedTools @deny --output-format json 2>&1
      $code = $LASTEXITCODE
    }
    # Keep the answer (stdout) apart from warnings (stderr records), so an empty answer can't pass as a result.
    $raw = ($res | Where-Object { $_ -isnot [System.Management.Automation.ErrorRecord] } | Out-String).Trim()
    $errs = ($res | Where-Object { $_ -is [System.Management.Automation.ErrorRecord] } | ForEach-Object { $_.ToString() }) -join ' '
    $answer = $raw
    try {
      $j = $raw.Substring([Math]::Max(0, $raw.IndexOf('{'))) | ConvertFrom-Json
      if ($null -ne $j.result) {
        $answer = "$($j.result)".Trim()
        $u = $j.usage
        $in = 0; foreach ($k in 'input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens') { if ($u.$k) { $in += [int64]$u.$k } }
        $script:UsageLine = '@@usage ' + (@{ in = $in; out = [int64]$u.output_tokens; cost = $j.total_cost_usd; model = $(if ($ClaudeModel) { $ClaudeModel } else { 'default' }); ms = [int]((Get-Date) - $script:AgentStart).TotalMilliseconds } | ConvertTo-Json -Compress)
        if ($j.is_error) { [Console]::Error.WriteLine("Claude Code: $answer"); exit 3 }
      }
    } catch { }
    Note "claude $id exit $code, answer $($answer.Length) chars, prompt $($prompt.Length) chars$(if ($errs) { ', stderr: ' + $errs.Substring(0, [Math]::Min(300, $errs.Length)) })"
    if ($code -ne 0) { [Console]::Error.WriteLine("Claude Code failed (exit $code): $errs"); exit 3 }
    if (-not $answer) { [Console]::Error.WriteLine("Claude Code returned nothing (exit $code; prompt $($prompt.Length) chars). $errs"); exit 3 }
    return $answer
  } finally { Pop-Location }
}

if ($action -eq 'plan') { Write-Output (RunAgent $false); if ($script:UsageLine) { Write-Output $script:UsageLine }; exit 0 }

# do
$before = Checkpoint "before $id"
# Codex's sandbox can only write files that inherit the folder's permissions. Files saved by an admin-level program
# can have locked permissions (Dec 2, T51: three Sixes files, owner Administrators), and every write to them is
# refused. Replace each locked file with an identical copy (which inherits normally), verified by hash.
if ($agent -eq 'codex') {
  $skip = '\\(\.git|Intermediate|Binaries|DerivedDataCache|Saved|node_modules)\\'
  $locked = @(Get-ChildItem -LiteralPath $repo -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.FullName -notmatch $skip } |
    Where-Object { try { (Get-Acl -LiteralPath $_.FullName).AreAccessRulesProtected } catch { $false } })
  $fixed = @(); $stuck = @()
  foreach ($f in $locked) {
    $p = $f.FullName; $rel = $p.Substring($repo.Length).TrimStart('\')
    try {
      $h = (Get-FileHash -LiteralPath $p).Hash; $tmp = "$p.jarvis-acl-tmp"
      Copy-Item -LiteralPath $p -Destination $tmp -Force -ErrorAction Stop
      if ((Get-FileHash -LiteralPath $tmp).Hash -ne $h) { Remove-Item -LiteralPath $tmp -Force; throw 'copy differed' }
      Remove-Item -LiteralPath $p -Force -ErrorAction Stop; Rename-Item -LiteralPath $tmp -NewName $f.Name -ErrorAction Stop
      if ((Get-FileHash -LiteralPath $p).Hash -ne $h) { throw 'content changed' }
      $fixed += $rel
    } catch { $stuck += "$rel ($($_.Exception.Message))"; if (Test-Path -LiteralPath "$p.jarvis-acl-tmp") { if (-not (Test-Path -LiteralPath $p)) { Rename-Item -LiteralPath "$p.jarvis-acl-tmp" -NewName $f.Name } else { Remove-Item -LiteralPath "$p.jarvis-acl-tmp" -Force } } }
  }
  if ($fixed.Count) { Note "unlocked $($fixed.Count) file(s) for codex $id"; Write-Output "Unlocked $($fixed.Count) file(s) whose permissions blocked Codex (same content, normal permissions now): $(($fixed | Select-Object -First 8) -join ', ')$(if ($fixed.Count -gt 8) { ' and more' })" }
  if ($stuck.Count) { Write-Output "Couldn't unlock $($stuck.Count) file(s); Codex can't edit these: $(($stuck | Select-Object -First 5) -join '; ')" }
}
$summary = RunAgent $true
$after = Checkpoint "after $id"
Write-Output $summary
Write-Output '```'
& git.exe @GitAuth -C $repo diff --stat $before.Tree $after.Tree | Select-Object -Last 15
Write-Output '```'
if ($before.Tree -eq $after.Tree) { Write-Output 'No files changed.' }
else {
  # Keep this task's text diff (binary files show as one line) for Jarvis to fetch with `diff <id>`; newest 50 kept.
  try {
    $dd = Join-Path $WorkRoot 'diffs'; New-Item -ItemType Directory -Force $dd | Out-Null
    $tmpD = Join-Path $dd "$id.tmp"
    & cmd /c "git -C `"$repo`" -c core.quotepath=off diff --no-color --no-ext-diff $($before.Tree) $($after.Tree) > `"$tmpD`""
    if ((Get-Item -LiteralPath $tmpD).Length -gt 400KB) {
      $fs = [IO.File]::Open($tmpD, 'Open'); $fs.SetLength(400KB); $fs.Close(); Add-Content -LiteralPath $tmpD -Value "`n[diff cut at 400 KB]"
    }
    Move-Item -LiteralPath $tmpD -Destination (Join-Path $dd "$id.patch") -Force
    Get-ChildItem -LiteralPath $dd -Filter *.patch | Sort-Object LastWriteTime -Descending | Select-Object -Skip 50 | Remove-Item -Force -ErrorAction SilentlyContinue
  } catch { Note "diff save failed for ${id}: $($_.Exception.Message)" }
}
Write-Output "Backups on GitHub: before = $($before.Ref), after = $($after.Ref). To undo this task: git restore --source $($before.Commit.Substring(0,10)) --worktree -- ."
# Review branch (owner, Nov 28): ONLY this task's changes, applied on top of the current branch's last commit, pushed as
# jarvis/<id>. The working folder, its index and its branch are not touched; the owner's own uncommitted edits stay out.
if ($before.Tree -ne $after.Tree) {
  $tmpIndex = Join-Path $env:TEMP "jarvis-index-$([guid]::NewGuid().ToString('N'))"
  $patch = Join-Path $env:TEMP "jarvis-$id-$([guid]::NewGuid().ToString('N')).patch"
  try {
    & cmd /c "git -C `"$repo`" diff --binary $($before.Tree) $($after.Tree) > `"$patch`""   # raw bytes; PowerShell pipes would re-encode
    $env:GIT_INDEX_FILE = $tmpIndex
    G read-tree HEAD | Out-Null
    $ap = & git.exe -C $repo apply --cached --whitespace=nowarn $patch 2>&1; $apOk = ($LASTEXITCODE -eq 0)
    if ($apOk) { $tree = (G write-tree | Select-Object -Last 1).Trim() }
  } finally { Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue; Remove-Item $tmpIndex, $patch -Force -ErrorAction SilentlyContinue }
  if (-not $apOk) {
    # Native stderr in Windows PowerShell comes back as error records; keep only git's own words (Dec 2: the message
    # showed "At C:\ProgramData\...:337 char:11" noise).
    $apText = (($ap | ForEach-Object { "$_" }) -join ' ').Trim(); if ($apText.Length -gt 200) { $apText = $apText.Substring(0, 200) }
    Write-Output "No review branch this time: files this task changed already had your own uncommitted edits, so its changes can't be split onto their own GitHub branch ($apText). The changes are in the folder and in the backups above; commit them in the project when you're happy, then ``push sixes``."
  } else {
    $head = (G rev-parse HEAD | Select-Object -Last 1).Trim()
    $branchName = (G rev-parse --abbrev-ref HEAD | Select-Object -Last 1).Trim()
    $title = ($summary -split "`n" | Where-Object { $_.Trim() } | Select-Object -First 1); if (-not $title) { $title = 'agent task' }
    $title = ($title -replace '[*#`]', '').Trim(); if ($title.Length -gt 70) { $title = $title.Substring(0, 70) }
    $commit = (G -c user.name=Jarvis -c user.email=jarvis@localhost commit-tree $tree -p $head -m "Jarvis ${id}: $title" | Select-Object -Last 1).Trim()
    $ref = "jarvis/$id"
    if ($ref -notmatch '^jarvis/T\d+$') { Fail "refusing to push $ref" }
    G push --quiet origin "${commit}:refs/heads/$ref" | Out-Null
    $url = ((G remote get-url origin | Select-Object -Last 1).Trim() -replace '\.git$', '' -replace '^git@github\.com:', 'https://github.com/' -replace '^https://[^@/]+@', 'https://')
    Note "review branch $ref $commit on $branchName"
    Write-Output "Review branch on GitHub: ``$ref`` (only this task's changes, on top of ``$branchName``; your folder was not changed). Review and merge: $url/compare/$branchName...$($ref)?expand=1"
  }
}
Note "done $id"
if ($script:UsageLine) { Write-Output $script:UsageLine }
exit 0
