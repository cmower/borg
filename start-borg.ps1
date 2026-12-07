[CmdletBinding()]
param(
  [ValidateRange(1,65535)][int]$Port = 4318,
  [string]$DataDir = $(if ($env:BORG_HOME) { $env:BORG_HOME } else { Join-Path $env:USERPROFILE 'borg' }),
  [switch]$NoBrowser,
  [switch]$NoDialog
)
$ErrorActionPreference = 'Stop'
$launcherLock = $null
$lockHeld = $false
$startedServer = $null
$healthy = $false
function Get-BorgHealth {
  try { $result = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2; if ($result.app -eq 'borg') { return $result } } catch { }
  return $null
}
try {
  Set-Location -LiteralPath $PSScriptRoot
  $launcherLock = New-Object System.Threading.Mutex($false, "Local\BorgLauncher-$Port")
  try { $lockHeld = $launcherLock.WaitOne(30000) } catch [System.Threading.AbandonedMutexException] { $lockHeld = $true }
  if (-not $lockHeld) { throw 'Borg is already starting. Please try again in a moment.' }
  $health = Get-BorgHealth
  if ($health) {
    $config = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/config" -TimeoutSec 2
    if ([IO.Path]::GetFullPath($DataDir).TrimEnd('\') -ne $config.root.TrimEnd('\')) { throw "Borg is already serving $($config.root). Stop it with stop-borg.ps1 before choosing another folder, or select a different -Port." }
  } else {
    $connection = New-Object Net.Sockets.TcpClient
    try { $connecting = $connection.ConnectAsync('127.0.0.1',$Port); try { $null = $connecting.Wait(400) } catch { }; if ($connection.Connected) { throw "Port $Port is already in use. Start Borg with a different -Port." } } finally { $connection.Dispose() }
    $nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
    $nodePath = if ($nodeCommand) { $nodeCommand.Source } else { $null }
    if (-not $nodePath) {
      $runtime = Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1
      if ($runtime) { $candidate = Join-Path $runtime.InstallLocation 'dependencies\node\bin\node.exe'; if (Test-Path -LiteralPath $candidate) { $nodePath = $candidate } }
    }
    if (-not $nodePath) { throw 'Install Node.js 22 or newer, then open Borg again.' }
    $version = & $nodePath --version
    if ($LASTEXITCODE -ne 0 -or [int]($version.TrimStart('v').Split('.')[0]) -lt 22) { throw 'Borg requires Node.js 22 or newer.' }
    if (-not (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'dist\index.html'))) {
      $env:PATH = (Split-Path -Parent $nodePath) + [IO.Path]::PathSeparator + $env:PATH
      $bundledPnpm = Join-Path (Split-Path -Parent (Split-Path -Parent $nodePath)) 'node_modules\pnpm\bin\pnpm.mjs'
      if (Test-Path -LiteralPath $bundledPnpm) { & $nodePath $bundledPnpm install --frozen-lockfile --ignore-scripts }
      elseif (Get-Command pnpm -ErrorAction SilentlyContinue) { pnpm install --frozen-lockfile --ignore-scripts }
      elseif (Get-Command npm -ErrorAction SilentlyContinue) { npm install --ignore-scripts --package-lock=false }
      else { throw 'Install npm or pnpm to build Borg.' }
      if ($LASTEXITCODE -ne 0) { throw 'Borg dependency installation failed.' }
      & $nodePath (Join-Path $PSScriptRoot 'node_modules\vite\bin\vite.js') build
      if ($LASTEXITCODE -ne 0) { throw 'Borg could not build. See the launcher output.' }
    }
    $cache = Join-Path $PSScriptRoot '.cache'
    [IO.Directory]::CreateDirectory($cache) | Out-Null
    $run = [Guid]::NewGuid().ToString('N')
    $env:PORT = [string]$Port
    $env:BORG_HOME = [IO.Path]::GetFullPath($DataDir)
    $serverFile = Join-Path $PSScriptRoot 'server.mjs'
    $errorLog = Join-Path $cache "server-$run.stderr.log"
    $startedServer = Start-Process -FilePath $nodePath -ArgumentList ('"' + $serverFile + '"') -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $cache "server-$run.stdout.log") -RedirectStandardError $errorLog -PassThru
    for ($i = 0; $i -lt 50; $i++) {
      $health = Get-BorgHealth
      if ($health) { break }
      if ($startedServer.HasExited) { throw "Borg could not start. See $errorLog" }
      Start-Sleep -Milliseconds 200
    }
    if (-not $health -or [int]$health.pid -ne $startedServer.Id) { throw "Borg did not become ready. See $errorLog" }
    $healthy = $true
    [pscustomobject]@{ processId = $startedServer.Id; startedUtc = $startedServer.StartTime.ToUniversalTime().ToString('o'); serverFile = $serverFile; port = $Port } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $cache "server-$Port.json") -Encoding UTF8
  }
  if (-not $NoBrowser) {
    $chrome = @((Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),(Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),(Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($chrome) { Start-Process -FilePath $chrome -ArgumentList "http://127.0.0.1:$Port/" } else { Start-Process "http://127.0.0.1:$Port/" }
  }
  Write-Output "Borg is available at http://127.0.0.1:$Port/ (documents: $DataDir)."
} catch {
  if ($startedServer -and -not $healthy -and -not $startedServer.HasExited) { $startedServer.Kill() }
  $message = $_.Exception.Message
  if (-not $NoDialog) { try { Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show($message,'Borg could not start','OK','Error') | Out-Null } catch { } }
  Write-Error $message -ErrorAction Continue
  exit 1
} finally {
  if ($lockHeld) { $launcherLock.ReleaseMutex() }
  if ($launcherLock) { $launcherLock.Dispose() }
}
