$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
& (Get-Command node).Source scripts/start-local-services.mjs
if ($LASTEXITCODE -ne 0) { throw 'Local startup failed. Inspect .local-runtime logs.' }
