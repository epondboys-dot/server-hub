# Pure fixtures. No worker entry point, COM sessions, real scheduler or package manager.
$ErrorActionPreference = 'Stop'
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'jarvis-worker.ps1'),[ref]$null,[ref]$errors)
if ($errors) { throw $errors[0] }
foreach ($name in 'Get-JarvisIdleApps','Get-JarvisDesktopRestart','Get-JarvisRestartState','Test-JarvisInstalledUpdate','Get-JarvisAppResult','Test-JarvisPatch','Invoke-JarvisPatch','Install-JarvisUpdate','Start-JarvisPatch') {
  $fn = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
  . ([scriptblock]::Create($fn.Extent.Text))
}
function New-ScheduledTaskAction($Execute,$Argument) {
  $text = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String(($Argument -split ' ')[-1]))
  $null = [scriptblock]::Create($text)
  if ($text.Contains('Microsoft.Update.SystemInfo')) {
    if ($text -match 'shutdown|Restart-Computer|Install|Update.Session' -or $Argument -notmatch 'WindowStyle Hidden') { throw 'unexpected restart probe' }
    return 'probe'
  }
  if ($text -notmatch 'CreateUpdateInstaller' -or !$text.Contains($item.uid)) { throw 'wrong payload' }
  'fixture'
}
function New-ScheduledTaskPrincipal($RunLevel) { $script:probeLevel=$RunLevel; 'fixture' }
function New-ScheduledTaskSettingsSet { 'fixture' }
function Register-ScheduledTask { $script:registered = $true }
function Start-ScheduledTask { if (!$script:stale) { $script:started = 1 } }
function Get-ScheduledTaskInfo { @{ LastRunTime=[int]$script:started; LastTaskResult=$script:exitCode } }
function Get-ScheduledTask { @{ State='Ready' } }
function Unregister-ScheduledTask { $script:removed = $true }
function Start-Sleep {}
$script:exitCode=10
$item = @{id='KB1234567';uid='11223344-abcd-abcd-1234-112233445566';rev=2}
$scan = @{rebootPending=$false;wu=@(@{kb='1234567';uid=$item.uid;rev=1;eligible=$true})}
if ((Install-JarvisUpdate $item $scan) -ne 'blocked' -or $registered) { throw 'stale patch' }
$scan.wu[0].rev=2
if ((Install-JarvisUpdate $item $scan) -ne 'restart' -or !$registered -or !$removed) { throw 'task simulation' }
$scan.apps=@(@{id='7zip.7zip';version='1.0';available='2.1';source='winget'})
function Get-Process { @([pscustomobject]@{ProcessName='7zFM'},[pscustomobject]@{ProcessName='notepad++'}) }
if ((@(Get-JarvisIdleApps) -join ',') -ne 'VideoLAN.VLC') { throw 'running apps' }
$scan.idleApps=@('7zip.7zip')
if ((Install-JarvisUpdate @{id='7zip.7zip';from='1.0';to='2.1'} $scan) -ne 'blocked') { throw 'app opened after preview' }
function Get-Process { throw 'unavailable' }
if (@(Get-JarvisIdleApps).Count) { throw 'missing process inventory' }
function Get-Process { [pscustomobject]@{ProcessName='explorer'} }
function Test-Path($LiteralPath) { throw 'blocked cases must not reach winget' }
$batch = @{maintenance=@{id='7zip.7zip';from='1.0';to='2.1'};until=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()+60000}
if ((Install-JarvisUpdate $batch $scan) -ne 'blocked') { throw 'major version upgrade' }
$batch.maintenance.from=$scan.apps[0].version='2.2'
if ((Install-JarvisUpdate $batch $scan) -ne 'blocked') { throw 'downgrade' }
$batch.maintenance.from=$scan.apps[0].version='2.0'
$batch.until=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-1
if ((Install-JarvisUpdate $batch $scan) -ne 'blocked') { throw 'expired' }
$batch.until=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()+60000
$script:reached=$false
function Test-Path($LiteralPath) { $script:reached=$true; return $false }
if ((Install-JarvisUpdate $batch $scan) -ne 'blocked' -or !$script:reached) { throw 'valid maintenance upgrade failed preflight' }
if ((Install-JarvisUpdate @{id='7zip.7zip';from='1.0';to='2.0'} $scan) -ne 'blocked') { throw 'version changed' }
'Simulated patch checks passed'

$app = @{id='7zip.7zip';from='19.00.00.0';to='26.06'}
foreach ($v in '26.06','26.06.00.0') {
  if ((Get-JarvisAppResult $app @("7-Zip 7zip.7zip $v winget")) -ne 'installed') { throw 'verified version' }
}
if ((Get-JarvisAppResult $app @('7-Zip 7zip.7zip 19.00.00.0 26.06 winget')) -ne 'unchanged') { throw 'old version' }
if ((Get-JarvisAppResult $app @('7-Zip 7zip.7zip 26.06.01 winget')) -ne 'unknown') { throw 'wrong version' }
if ((Get-JarvisAppResult $app @('7-Zip 7zip.7zip 26.06','7-Zip 7zip.7zip 19.00')) -ne 'unknown') { throw 'ambiguous version' }

function Test-Path($Path,$ErrorAction) {
  if ($Path -match 'RebootRequired' -and $script:noRegistry) { throw 'unavailable' }
  return ($Path -match 'RebootPending' -and $script:pending)
}
function New-Object($ComObject,$ErrorAction) {
  if ($ComObject -ne 'Microsoft.Update.SystemInfo') { throw 'Unexpected COM request' }
  if ($script:failOnce) { $script:failOnce=$false; throw 'transient' }
  if ($script:noCom) { throw 'offline' }
  return @{RebootRequired=$false}
}
if ((Get-JarvisRestartState) -ne $false) { throw 'known clear' }
$script:failOnce=$true
if ((Get-JarvisRestartState) -ne $false) { throw 'transient COM retry failed' }
$script:noCom=$true
if ($null -ne (Get-JarvisRestartState)) { throw 'missing restart source' }
foreach ($code in 7311,7312,7313,0,1) {
  $script:started=0
  $script:removed=$false
  $script:exitCode=$code
  $reading=Get-JarvisRestartState
  if (!$removed -or $probeLevel -ne 'Limited') { throw 'probe lifecycle' }
  if ($code -eq 7311 -and $reading -ne $true) { throw 'missed reboot request' }
  if ($code -eq 7312 -and $reading -ne $false) { throw 'missed desktop clear' }
  if ($code -notin 7311,7312 -and $null -ne $reading) { throw 'unverified reading' }
}
$script:exitCode=7312
$script:stale=$true
$script:removed=$false
if ($null -ne (Get-JarvisRestartState) -or !$removed) { throw 'stale desktop result' }
$script:stale=$false
$script:noRegistry=$true
$script:started=0
if ($null -ne (Get-JarvisRestartState)) { throw 'missing registry evidence' }
$script:pending=$true
if ((Get-JarvisRestartState) -ne $true) { throw 'pending flag lost' }
if ((Test-JarvisInstalledUpdate @{id='KB1234567';uid='bad';rev=2}) -ne 'unknown') { throw 'invalid identity' }
if ((Test-JarvisInstalledUpdate @{id='Other.App'}) -ne 'unknown') { throw 'unexpected app' }
'Read-only verification checks passed'

function Get-JarvisSevenZip { '26.06' }
if ((Test-JarvisInstalledUpdate $app) -ne 'installed') { throw '7-Zip executable evidence' }
function New-Object($ComObject) {
  if ($ComObject -ne 'Microsoft.Update.Session') { throw 'unexpected request' }
  $session = [pscustomobject]@{}
  $session | Add-Member ScriptMethod CreateUpdateSearcher {
    $search = [pscustomobject]@{ Online=$true }
    $search | Add-Member ScriptMethod Search {
      param($query)
      if ($this.Online -or $query -ne "IsInstalled=1 and UpdateID='11223344-abcd-abcd-1234-112233445566' and RevisionNumber=2") { throw 'wrong lookup' }
      $updates = [pscustomobject]@{Count=1}
      $updates | Add-Member ScriptMethod Item { param($i) @{KBArticleIDs=@('1234567')} }
      return @{ ResultCode=2;Updates=$updates }
    }
    return $search
  }
  return $session
}
if ((Test-JarvisInstalledUpdate $item) -ne 'installed') { throw 'missing verified patch' }
$item.id='KB9999999'
if ((Test-JarvisInstalledUpdate $item) -ne 'unknown') { throw 'wrong KB' }
