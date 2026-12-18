# Pure fixtures. No worker entry point, COM sessions, real scheduler or package manager.
$ErrorActionPreference = 'Stop'
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'jarvis-worker.ps1'),[ref]$null,[ref]$errors)
if ($errors) { throw $errors[0] }
foreach ($name in 'Get-JarvisAppResult','Test-JarvisPatch','Invoke-JarvisPatch','Install-JarvisUpdate','Start-JarvisPatch') {
  $fn = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq $name},$true)
  . ([scriptblock]::Create($fn.Extent.Text))
}
function New-ScheduledTaskAction($Execute,$Argument) {
  $text = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String(($Argument -split ' ')[-1]))
  $null = [scriptblock]::Create($text)
  if ($text -notmatch 'CreateUpdateInstaller' -or !$text.Contains($item.uid)) { throw 'wrong payload' }
  'fixture'
}
function New-ScheduledTaskPrincipal { 'fixture' }
function Register-ScheduledTask { $script:registered = $true }
function Start-ScheduledTask { $script:started = 1 }
function Get-ScheduledTaskInfo { @{ LastRunTime=[int]$script:started; LastTaskResult=10 } }
function Get-ScheduledTask { @{ State='Ready' } }
function Unregister-ScheduledTask { $script:removed = $true }
function Start-Sleep {}
$item = @{id='KB1234567';uid='11223344-abcd-abcd-1234-112233445566';rev=2}
$scan = @{rebootPending=$false;wu=@(@{kb='1234567';uid=$item.uid;rev=1;eligible=$true})}
if ((Install-JarvisUpdate $item $scan) -ne 'blocked' -or $registered) { throw 'stale patch' }
$scan.wu[0].rev=2
if ((Install-JarvisUpdate $item $scan) -ne 'restart' -or !$registered -or !$removed) { throw 'task simulation' }
$scan.apps=@(@{id='7zip.7zip';version='1.0';available='2.1';source='winget'})
if ((Install-JarvisUpdate @{id='7zip.7zip';from='1.0';to='2.0'} $scan) -ne 'blocked') { throw 'version changed' }
'Simulated patch checks passed'

$app = @{id='7zip.7zip';from='19.00.00.0';to='26.06'}
foreach ($v in '26.06','26.06.00.0') {
  if ((Get-JarvisAppResult $app @("7-Zip 7zip.7zip $v winget")) -ne 'installed') { throw 'verified version' }
}
if ((Get-JarvisAppResult $app @('7-Zip 7zip.7zip 19.00.00.0 26.06 winget')) -ne 'unchanged') { throw 'old version' }
if ((Get-JarvisAppResult $app @('7-Zip 7zip.7zip 26.06.01 winget')) -ne 'unknown') { throw 'wrong version' }
if ((Get-JarvisAppResult $app @('7-Zip 7zip.7zip 26.06','7-Zip 7zip.7zip 19.00')) -ne 'unknown') { throw 'ambiguous version' }
