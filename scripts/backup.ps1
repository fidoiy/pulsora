# A copy of the live database, made every day by the Task Scheduler of Windows, outside the repository.
#   Now:             powershell -ExecutionPolicy Bypass -File scripts\backup.ps1
#   Every day:       ... scripts\backup.ps1 -Install
#   Stop doing that: ... scripts\backup.ps1 -Uninstall
# The copies hold data of people: they stay on this computer and are deleted after 30 days, as the privacy policy says.
param([switch]$Install, [switch]$Uninstall, [string]$Folder)
$ErrorActionPreference = 'Stop'

$root = Split-Path $PSScriptRoot -Parent
if (-not $Folder) { $Folder = Join-Path (Split-Path $root -Parent) 'backups' }
$task = 'Pulsora backup'
$days = 30

if ($Uninstall) {
  Unregister-ScheduledTask -TaskName $task -Confirm:$false
  return
}
if ($Install) {
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $root `
    -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`""
  # A computer that was off at this hour makes the copy when it is on again.
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 20) -ExecutionTimeLimit (New-TimeSpan -Minutes 15)
  Register-ScheduledTask -TaskName $task -Action $action -Trigger (New-ScheduledTaskTrigger -Daily -At '13:00') -Settings $settings -Force `
    -Description 'Saves a copy of the live database of Pulsora (scripts/backup.ps1).' | Select-Object TaskName, State
  return
}

New-Item -ItemType Directory -Force $Folder | Out-Null
$log = Join-Path $Folder 'backup.log'
$name = "pulsora-$(Get-Date -Format 'yyyy-MM-dd-HHmmss')"
$sql = Join-Path $Folder "$name.sql"
$zip = Join-Path $Folder "$name.zip"
function Write-Log([string]$text) { Add-Content -Path $log -Encoding utf8 -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $text" }

try {
  Set-Location $root
  # Through cmd, because PowerShell 5 takes every line a program writes to its error stream for a failure.
  cmd /c "npx --no-install wrangler d1 export pulsora --remote --output `"$sql`" < nul > `"$Folder\last-export.txt`" 2>&1"
  if ($LASTEXITCODE -ne 0) { throw "wrangler ended with $LASTEXITCODE, see last-export.txt" }
  # A file that was cut off is no copy.
  foreach ($table in 'users', 'transactions', 'transfers', 'wallets', 'categories') {
    if (-not (Select-String -Path $sql -Pattern "CREATE TABLE.*\b$table\b" -Quiet)) { throw "the copy has no table $table" }
  }
  if (-not (Select-String -Path $sql -Pattern 'INSERT INTO "?users"?' -Quiet)) { throw 'the copy has no people' }
  Compress-Archive -Path $sql -DestinationPath $zip
  # It holds an address the copy could be downloaded from for an hour.
  Remove-Item (Join-Path $Folder 'last-export.txt') -Confirm:$false
  Write-Log "saved $name.zip, $([math]::Round((Get-Item $zip).Length / 1KB)) KB"
} catch {
  Write-Log "FAILED: $_"
  # Windows Home has no msg.exe: there the log alone tells it.
  if (Get-Command msg.exe -ErrorAction SilentlyContinue) { msg.exe $env:USERNAME "Pulsora: the backup failed. See $log" }
  exit 1
} finally {
  if (Test-Path $sql) { Remove-Item $sql -Confirm:$false }
  Get-ChildItem $Folder -Filter 'pulsora-*.zip' | Where-Object LastWriteTime -lt (Get-Date).AddDays(-$days) | Remove-Item -Confirm:$false
}
