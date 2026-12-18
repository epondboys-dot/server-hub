# Exercise only the resolver, never the worker entry point or installed agents.
$ErrorActionPreference = 'Stop'
$source = Join-Path $PSScriptRoot 'jarvis-worker.ps1'
$errors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($source,[ref]$null,[ref]$errors)
if ($errors) { throw $errors[0] }
$fn = $ast.Find({param($n) $n -is [Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Resolve-JarvisAgent'},$true)
& {
  . ([scriptblock]::Create($fn.Extent.Text))
  $root = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
  $env:USERPROFILE = $root
  $NpmDir = Join-Path $root 'AppData\Roaming\npm'
  $env:Path = $NpmDir
  $native = Join-Path $root '.local\bin'
  New-Item -ItemType Directory -Path $native,$NpmDir -Force | Out-Null
  if (Resolve-JarvisAgent claude) { throw 'unexpected tool' }
  New-Item -ItemType File -Path (Join-Path $NpmDir 'claude.cmd') | Out-Null
  if ((Resolve-JarvisAgent claude).Name -ne 'claude.cmd') { throw 'npm shim missed' }
  New-Item -ItemType File -Path (Join-Path $native 'claude.exe') | Out-Null
  if ((Resolve-JarvisAgent claude).Name -ne 'claude.exe') { throw 'native binary missed' }
  'Worker syntax and agent resolver passed'
}
