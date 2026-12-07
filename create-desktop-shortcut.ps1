[CmdletBinding()]
param([string]$DataDir = (Join-Path $env:USERPROFILE 'borg'))
$ErrorActionPreference = 'Stop'
$desktop = [Environment]::GetFolderPath('Desktop')
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $desktop 'Borg.lnk'))
$shortcut.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$shortcut.Arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $PSScriptRoot 'start-borg.ps1') + '" -DataDir "' + $DataDir + '"'
$shortcut.WorkingDirectory = $PSScriptRoot
$shortcut.IconLocation = (Join-Path $PSScriptRoot 'public\borg.ico') + ',0'
$shortcut.Description = 'Borg - your notes, plans, and next steps.'
$shortcut.WindowStyle = 7
$shortcut.Save()
Write-Output "Created $desktop\Borg.lnk"
