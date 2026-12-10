[CmdletBinding()]
param([string]$Installer = (Join-Path $PSScriptRoot '..\release\Assimilate-win32-x64.exe'),[string]$AppName = 'Borg')
$ErrorActionPreference = 'Stop'
# Run only on disposable CI hosts: the test exercises the real Start menu and registry entries.
if ($env:CI -ne 'true') { throw 'Run this installation test on a disposable CI host.' }
$scratch = Join-Path ([IO.Path]::GetTempPath()) ('borg-installer-' + [guid]::NewGuid())
$appFolder = Join-Path $scratch 'Installed Borg'
$dataFolder = Join-Path $scratch 'My notes'
$env:BORG_SETTINGS_DIR = Join-Path $scratch 'settings'
New-Item -ItemType Directory -Force $dataFolder | Out-Null
[IO.File]::WriteAllText((Join-Path $dataFolder 'keep.txt'), 'Preserve existing files')
$desktop = Join-Path ([Environment]::GetFolderPath('Desktop')) ($AppName + '.lnk')
function Run-Setup([string]$extra) {
    $arguments = '/S ' + $extra + ' /D=' + $appFolder
    $process = Start-Process -FilePath $Installer -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "Installer failed: $($process.ExitCode)" }
}
Run-Setup ('/DATADIR="' + $dataFolder + '"')
if (-not (Test-Path -LiteralPath $desktop)) { throw 'Desktop shortcut was not created.' }
$settings = Get-Content (Join-Path $env:BORG_SETTINGS_DIR 'settings.json') -Raw | ConvertFrom-Json
if ($settings.root -ne $dataFolder) { throw 'Custom document folder was not saved.' }
$runtime = Join-Path $appFolder 'runtime\node.exe'
$launcher = Join-Path $appFolder 'launcher.mjs'
& $runtime $launcher --launch --no-browser
if ($LASTEXITCODE -ne 0) { throw 'Installed app did not start.' }
Run-Setup '/NODESKTOP'
if (Test-Path -LiteralPath $desktop) { throw 'Desktop shortcut choice was not applied on upgrade.' }
$settings = Get-Content (Join-Path $env:BORG_SETTINGS_DIR 'settings.json') -Raw | ConvertFrom-Json
if ($settings.root -ne $dataFolder) { throw 'Upgrade forgot the document folder.' }
if ([IO.File]::ReadAllText((Join-Path $dataFolder 'keep.txt')) -ne 'Preserve existing files') { throw 'Upgrade altered user files.' }
$key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\' + $AppName
$installedVersion = (Get-ItemProperty -LiteralPath $key).DisplayVersion
Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value '99.0.0'
try {
    $older = Start-Process -FilePath $Installer -ArgumentList ('/S /D='+$appFolder) -WindowStyle Hidden -Wait -PassThru
    if ($older.ExitCode -ne 2) { throw 'Installer did not reject an older version.' }
} finally { Set-ItemProperty -LiteralPath $key -Name DisplayVersion -Value $installedVersion }
& $runtime $launcher --launch --no-browser
$stop = Start-Process -FilePath (Join-Path $appFolder 'Borg.exe') -ArgumentList '--stop' -WindowStyle Hidden -Wait -PassThru
if ($stop.ExitCode -ne 0) { throw 'Native launcher could not stop Borg.' }
Start-Process -FilePath (Join-Path $appFolder 'Uninstall.exe') -ArgumentList '/S' -WindowStyle Hidden -Wait
for ($i=0; $i -lt 100 -and (Test-Path (Join-Path $appFolder 'Borg.exe')); $i++) { Start-Sleep -Milliseconds 200 }
if (Test-Path (Join-Path $appFolder 'Borg.exe')) { throw 'Uninstall did not remove the app.' }
if ([IO.File]::ReadAllText((Join-Path $dataFolder 'keep.txt')) -ne 'Preserve existing files') { throw 'Uninstall altered user files.' }
if (-not (Test-Path (Join-Path $env:BORG_SETTINGS_DIR 'settings.json'))) { throw 'Uninstall removed saved preferences.' }
Write-Output 'Installer passed: folder selection, desktop option, launch, upgrade, native launcher and uninstall preserving notes.'
