[CmdletBinding()]
param(
    [switch]$Fake,
    [ValidateRange(0, 65535)][int]$Port = 4317,
    [switch]$Open,
    [switch]$Temporary
)

$ErrorActionPreference = 'Stop'
$node = Join-Path $HOME '.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe'
if (-not (Test-Path -LiteralPath $node -PathType Leaf)) {
    throw 'Bundled Node.js not found. Check the Codex primary runtime installation.'
}

$arguments = @((Join-Path $PSScriptRoot 'server.mjs'), '--port', "$Port")
if ($Fake) { $arguments += '--fake' }
if ($Temporary) { $arguments += '--temporary' }
# Only an interactive launcher may display a one-time Life code.
if ([Environment]::UserInteractive -and -not [Console]::IsOutputRedirected) {
    $arguments += '--life-console'
}
if (-not $Fake -and -not (Get-Command codex.exe -ErrorAction SilentlyContinue)) {
    Write-Warning 'Codex CLI unavailable. Local tools and manual Gemini handoff still work.'
}

# Keep Node attached to this console. Open only the loopback address printed
# after a successful bind, including when Windows assigns the port (-Port 0).
& $node @arguments | ForEach-Object {
    if ($_ -match '^http://127\.0\.0\.1:\d{1,5}$') {
        $url = $_
        Write-Host "Nexus: $url  |  Press Ctrl+C here to stop."
        if ($Open) {
            try { Start-Process -FilePath $url }
            catch { Write-Warning "Open $url in your browser." }
        }
    } elseif ($_ -match '^Life (demo|personal) pairing code \(2 min\)  [0-9a-f]{32}$') {
        Write-Host $_ -ForegroundColor Cyan
    }
}
if ($LASTEXITCODE -ne 0) {
    Write-Error 'Nexus failed to start or stopped unexpectedly. If the port is in use, try -Port 0.'
    exit 1
}
