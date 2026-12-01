# Jarvis Codex runner (Dec 1). Runs Codex jobs inside the owner's logged-in desktop session on the PA PC.
#
# Why: Codex's Windows sandbox cannot start in the SSH session the worker runs in ("windows sandbox failed: timed out
# connecting runner pipe", T40 and T47), so every file read failed and plans were made blind. It works in the desktop
# session, which autologin keeps running. The worker writes a job file and starts the "JarvisCodexRunner" scheduled
# task (interactive, owner's account, normal rights); this script runs the job and writes the result next to it.
#
# Limits: only Codex from the owner's npm folder; only `exec` with a read-only or workspace-write sandbox; only inside
# G:\AI-Projects; never a "dangerously" / sandbox-bypass flag. Anything else is refused and reported back.
$ErrorActionPreference = 'Continue'
$OutputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$Jobs = 'G:\AI-Projects\_jarvis-work\codex-jobs'
$Codex = Join-Path $env:APPDATA 'npm\codex.cmd'
if (-not (Test-Path $Jobs)) { exit 0 }

function Done($base, $code, $text) {
  if ($text) { $text | Out-File -FilePath "$base.log" -Encoding utf8 -Append }
  @{ code = $code; finished = (Get-Date).ToString('o') } | ConvertTo-Json -Compress | Out-File -FilePath "$base.result.json" -Encoding utf8
}

for ($pass = 0; $pass -lt 50; $pass++) {
  $next = Get-ChildItem -LiteralPath $Jobs -Filter '*.job.json' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime | Select-Object -First 1
  if (-not $next) { break }
  $base = $next.FullName -replace '\.job\.json$', ''
  try { Rename-Item -LiteralPath $next.FullName -NewName ((Split-Path $base -Leaf) + '.running.json') -ErrorAction Stop } catch { continue }  # another run took it
  $running = "$base.running.json"
  try {
    $j = Get-Content -LiteralPath $running -Raw -Encoding UTF8 | ConvertFrom-Json
    $argList = @($j.args | ForEach-Object { [string]$_ })
    $cwd = [IO.Path]::GetFullPath([string]$j.cwd)
    $bad = $null
    if (-not (Test-Path $Codex)) { $bad = "codex.cmd not found in $Codex" }
    elseif ($argList.Count -lt 1 -or $argList[0] -ne 'exec') { $bad = 'only "codex exec" jobs are allowed' }
    elseif (-not $cwd.StartsWith('G:\AI-Projects\', [StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path -LiteralPath $cwd)) { $bad = "folder not allowed: $cwd" }
    elseif ($argList | Where-Object { $_ -match 'dangerous|bypass|danger-full-access|--yolo' }) { $bad = 'sandbox-bypass flags are not allowed' }
    else {
      $i = [array]::IndexOf($argList, '-s'); $mode = if ($i -ge 0 -and $i + 1 -lt $argList.Count) { $argList[$i + 1] } else { '' }
      if ($mode -notin @('read-only', 'workspace-write')) { $bad = "sandbox mode must be read-only or workspace-write (got '$mode')" }
    }
    if ($bad) { Done $base 2 "Runner refused the job: $bad"; continue }
    Push-Location -LiteralPath $cwd
    try { [string]$j.prompt | & $Codex @argList 2>&1 | Out-File -FilePath "$base.log" -Encoding utf8; $code = $LASTEXITCODE }
    finally { Pop-Location }
    Done $base $code $null
  } catch {
    Done $base 3 "Runner error: $($_.Exception.Message)"
  } finally {
    Remove-Item -LiteralPath $running -Force -ErrorAction SilentlyContinue
  }
}
