$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root ".agents\skills"
$dst = Join-Path $root ".claude\skills"

if (-not (Test-Path -LiteralPath $src)) {
    throw "Source skills not found: $src"
}

New-Item -ItemType Directory -Force -Path $dst | Out-Null
Copy-Item -Path (Join-Path $src "*") -Destination $dst -Recurse -Force

Write-Host "Synced skills: $src -> $dst"
