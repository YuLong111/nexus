[CmdletBinding()]
param([switch]$Demo, [switch]$Personal, [ValidateRange(0,0)][int]$Port = 0)
$ErrorActionPreference = 'Stop'
if ($Demo -and $Personal) { throw 'Choose one data set.' }
$node = Join-Path $HOME '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) { throw 'Bundled Node unavailable. See README.md.' }
$mode = if ($Personal) { '--personal' } else { '--demo' }
& $node (Join-Path $PSScriptRoot 'src\server.mjs') $mode --port "$Port"
if ($LASTEXITCODE -ne 0) { throw 'Life stopped unexpectedly. Check the terminal message before retrying.' }
