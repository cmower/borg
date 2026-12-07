[CmdletBinding()]
param([ValidateRange(1,65535)][int]$Port = 4318)
$ErrorActionPreference = 'Stop'
$recordPath = Join-Path $PSScriptRoot ".cache\server-$Port.json"
if (-not (Test-Path -LiteralPath $recordPath)) { Write-Output 'No Borg launcher process is recorded.'; exit 0 }
$record = Get-Content -LiteralPath $recordPath -Raw | ConvertFrom-Json
$process = Get-Process -Id $record.processId -ErrorAction SilentlyContinue
if (-not $process) { Write-Output 'Borg is already stopped.'; exit 0 }
if ($process.StartTime.ToUniversalTime().ToString('o') -ne $record.startedUtc -or $record.serverFile -ne (Join-Path $PSScriptRoot 'server.mjs')) { throw 'The recorded process no longer matches this Borg installation. It was left running.' }
$health = Invoke-RestMethod "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
if ($health.app -ne 'borg' -or $health.pid -ne $process.Id) { throw 'This port no longer belongs to the recorded Borg process.' }
Stop-Process -Id $process.Id
Write-Output 'Borg stopped. Open the desktop shortcut to start it again.'
