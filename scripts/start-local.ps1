$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
$nodePath = (Get-Command node).Source
& $nodePath scripts/local-postgres.mjs start
if ($LASTEXITCODE -ne 0) { throw 'Local database startup failed.' }
$runtimeDir = Join-Path $projectRoot '.local-runtime'
foreach ($service in @(
    @{Name='api';Port=4000;Directory='apps/api';Entry='apps/api/src/server.js';Extra=''},
    @{Name='web';Port=5173;Directory='apps/web';Entry='node_modules/vite/bin/vite.js';Extra=' --host 127.0.0.1'}
)) {
    $listener = Get-NetTCPConnection -State Listen -LocalPort $service.Port -ErrorAction SilentlyContinue
    if ($listener) { Write-Host "$($service.Name) port $($service.Port) is already in use; existing process left unchanged."; continue }
    $entry = Join-Path $projectRoot $service.Entry
    $serviceArguments = ('"{0}"{1}' -f $entry, $service.Extra)
    $process = Start-Process -FilePath $nodePath -ArgumentList $serviceArguments -WorkingDirectory (Join-Path $projectRoot $service.Directory) -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir "$($service.Name).stdout.log") -RedirectStandardError (Join-Path $runtimeDir "$($service.Name).stderr.log") -PassThru
    Write-Host "$($service.Name) started (process $($process.Id)). Logs: .local-runtime"
}
Write-Host 'SkillBridge: http://localhost:5173'
