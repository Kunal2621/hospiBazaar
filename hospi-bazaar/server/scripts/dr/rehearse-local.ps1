param(
  [int]$Port = 3389,
  [string]$OutFile = "$env:TEMP\hb09-rehearsal-results.json"
)

$ErrorActionPreference = 'Stop'
$env:TZ = 'UTC'

$appRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..')).Path
$baseDir = "$env:TEMP\hbqa-1797335917850\mysql-8.4.13.1-winx64"
$binDir = "$baseDir\bin"
if (-not (Test-Path "$binDir\mysqld.exe")) { throw "mysqld.exe not found at $binDir" }

$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddHHmmss')
$workRoot = Join-Path $env:TEMP "hb09-dr-$stamp"
$dataDir = Join-Path $workRoot 'mysql-data'
$srcUploads = Join-Path $workRoot 'src-uploads'
$backupRoot = Join-Path $workRoot 'backups'
$restoredUploads = Join-Path $workRoot 'restored-uploads'
$badCopyDir = Join-Path $workRoot 'corrupted-backup'
$verifyJson = Join-Path $workRoot 'verify.json'
$srcDb = "hb09_src_$stamp"
$targetDb = "hb09_restore_$stamp"

New-Item -ItemType Directory -Path $dataDir, $srcUploads, $backupRoot, $workRoot -Force | Out-Null

$mysqldProc = $null
try {
  $swInit = [System.Diagnostics.Stopwatch]::StartNew()
  & "$binDir\mysqld.exe" --initialize-insecure --basedir="$baseDir" --datadir="$dataDir" --log-error="$workRoot\mysqld.log"
  if ($LASTEXITCODE -ne 0) { throw "mysqld initialize-insecure failed ($LASTEXITCODE)" }

  $baseSlash = $baseDir.Replace('\', '/')
  $dataSlash = $dataDir.Replace('\', '/')
  $logSlash = "$workRoot\mysqld.log".Replace('\', '/')
  $myIni = Join-Path $workRoot 'my.ini'
  @"
[mysqld]
basedir=$baseSlash
datadir=$dataSlash
bind-address=127.0.0.1
port=$Port
mysqlx=0
default-time-zone=+00:00
innodb_buffer_pool_size=128M
log-error=$logSlash
"@ | Set-Content -Path $myIni -Encoding ASCII

  $mysqldProc = Start-Process -FilePath "$binDir\mysqld.exe" -ArgumentList "--defaults-file=`"$myIni`"" -WindowStyle Hidden -PassThru
  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & "$binDir\mysqladmin.exe" --host=127.0.0.1 --port=$Port --user=root ping 2>$null | Out-Null
    $rc = $LASTEXITCODE
    $ErrorActionPreference = $prevEap
    if ($rc -eq 0) { $ready = $true; break }
  }
  if (-not $ready) { throw "Isolated MySQL 8.4 did not become ready on 127.0.0.1:$Port" }
  $swInit.Stop()

  $mysqlMeta = & "$binDir\mysql.exe" --host=127.0.0.1 --port=$Port --user=root --batch --skip-column-names `
    -e "SELECT VERSION(), @@global.time_zone, @@session.time_zone;"

  # Migrate fresh source schema
  $env:DB_HOST = '127.0.0.1'
  $env:DB_PORT = "$Port"
  $env:DB_USER = 'root'
  $env:DB_PASSWORD = ''
  $env:DB_NAME = $srcDb
  $env:PAYMENT_MODE = 'mock'
  $env:SMTP_HOST = ''

  Push-Location $appRoot
  try {
    node db/migrate.js
    if ($LASTEXITCODE -ne 0) { throw "db/migrate.js failed ($LASTEXITCODE)" }
  } finally {
    Pop-Location
  }

  # Seed synthetic data + synthetic uploaded files
  node (Join-Path $PSScriptRoot 'seed-synthetic.js') "--host=127.0.0.1" "--port=$Port" "--user=root" "--db=$srcDb" "--uploads=$srcUploads"
  if ($LASTEXITCODE -ne 0) { throw "seed-synthetic.js failed ($LASTEXITCODE)" }

  # 1. Run repeatable backup
  $swBackup = [System.Diagnostics.Stopwatch]::StartNew()
  $backupDir = & (Join-Path $PSScriptRoot 'backup.ps1') `
    -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
    -DbName $srcDb -UploadsDir $srcUploads -BackupRoot $backupRoot -Label 'hb09-rehearsal' | Select-Object -Last 1
  $swBackup.Stop()
  $backupDir = "$backupDir".Trim()
  $manifest = Get-Content -Path (Join-Path $backupDir 'manifest.json') -Raw | ConvertFrom-Json

  # 2. Negative test: tampered dump checksum MUST abort restore BEFORE creating target schema or uploads dir
  Copy-Item -Path $backupDir -Destination $badCopyDir -Recurse -Force
  Add-Content -Path (Join-Path $badCopyDir 'database.sql') -Value "`n-- tampered"
  $tamperRejected = $false
  $tamperError = ''
  $tamperUploads = Join-Path $workRoot 'should-not-exist'
  try {
    & (Join-Path $PSScriptRoot 'restore.ps1') `
      -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
      -BackupDir $badCopyDir -TargetDb "hb09_should_not_exist_$stamp" -TargetUploadsDir $tamperUploads
  } catch {
    $tamperRejected = $true
    $tamperError = $_.Exception.Message
  }
  if (-not $tamperRejected) { throw "Negative test failed: corrupted backup was NOT rejected!" }
  $phantomCount = & "$binDir\mysql.exe" --host=127.0.0.1 --port=$Port --user=root --batch --skip-column-names `
    -e "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = 'hb09_should_not_exist_$stamp';"
  if ([int64]($phantomCount | Select-Object -First 1) -ne 0 -or (Test-Path -LiteralPath $tamperUploads)) {
    throw "Negative test failed: target schema or uploads dir was created despite checksum mismatch!"
  }

  # 2b. Negative test: non-allowlisted entry in SHA256SUMS.txt MUST abort BEFORE any writes
  $allowCopyDir = Join-Path $workRoot 'allowlist-bad-backup'
  Copy-Item -Path $backupDir -Destination $allowCopyDir -Recurse -Force
  Add-Content -Path (Join-Path $allowCopyDir 'SHA256SUMS.txt') -Value ("0" * 64 + "  ../evil.txt")
  $allowlistRejected = $false
  $allowlistError = ''
  $allowUploads = Join-Path $workRoot 'should-not-exist-allow'
  try {
    & (Join-Path $PSScriptRoot 'restore.ps1') `
      -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
      -BackupDir $allowCopyDir -TargetDb "hb09_should_not_exist_allow_$stamp" -TargetUploadsDir $allowUploads
  } catch {
    $allowlistRejected = $true
    $allowlistError = $_.Exception.Message
  }
  if (-not $allowlistRejected) { throw "Negative test failed: non-allowlisted SHA256SUMS entry was NOT rejected!" }
  $phantomAllow = & "$binDir\mysql.exe" --host=127.0.0.1 --port=$Port --user=root --batch --skip-column-names `
    -e "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = 'hb09_should_not_exist_allow_$stamp';"
  if ([int64]($phantomAllow | Select-Object -First 1) -ne 0 -or (Test-Path -LiteralPath $allowUploads)) {
    throw "Negative test failed: target was touched despite SHA256SUMS allowlist rejection!"
  }

  # 2c. Negative test: missing required entry in SHA256SUMS.txt MUST abort BEFORE any writes
  $missCopyDir = Join-Path $workRoot 'missing-sum-backup'
  Copy-Item -Path $backupDir -Destination $missCopyDir -Recurse -Force
  (Get-Content -LiteralPath (Join-Path $missCopyDir 'SHA256SUMS.txt') | Where-Object { $_ -notmatch 'uploads\.zip' }) |
    Set-Content -LiteralPath (Join-Path $missCopyDir 'SHA256SUMS.txt') -Encoding ASCII
  $missingSumRejected = $false
  try {
    & (Join-Path $PSScriptRoot 'restore.ps1') `
      -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
      -BackupDir $missCopyDir -TargetDb "hb09_should_not_exist_miss_$stamp" -TargetUploadsDir (Join-Path $workRoot 'should-not-exist-miss')
  } catch {
    $missingSumRejected = $true
  }
  if (-not $missingSumRejected) { throw "Negative test failed: missing required SHA256SUMS entry was NOT rejected!" }

  # 2d. Negative test: non-empty TargetUploadsDir MUST abort BEFORE creating TargetDb
  $nonEmptyUploads = Join-Path $workRoot 'non-empty-uploads'
  New-Item -ItemType Directory -Path $nonEmptyUploads -Force | Out-Null
  Set-Content -LiteralPath (Join-Path $nonEmptyUploads 'existing.txt') -Value 'keep'
  $nonEmptyUploadsRejected = $false
  $noDbName = "hb09_preflight_db_$stamp"
  try {
    & (Join-Path $PSScriptRoot 'restore.ps1') `
      -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
      -BackupDir $backupDir -TargetDb $noDbName -TargetUploadsDir $nonEmptyUploads
  } catch {
    $nonEmptyUploadsRejected = $true
  }
  if (-not $nonEmptyUploadsRejected) { throw "Negative test failed: non-empty uploads dir was NOT rejected!" }
  $phantomPreflightDb = & "$binDir\mysql.exe" --host=127.0.0.1 --port=$Port --user=root --batch --skip-column-names `
    -e "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = '$noDbName';"
  if ([int64]($phantomPreflightDb | Select-Object -First 1) -ne 0) {
    throw "Negative test failed: TargetDb was created even though TargetUploadsDir was non-empty!"
  }

  # 3. Positive test: copy backup to path with spaces & '&' (proves zero shell interpolation) and restore to fresh schema + uploads dir
  $specialBackupDir = Join-Path $workRoot 'backup with spaces & ampersand'
  Copy-Item -Path $backupDir -Destination $specialBackupDir -Recurse -Force
  $swRestore = [System.Diagnostics.Stopwatch]::StartNew()
  & (Join-Path $PSScriptRoot 'restore.ps1') `
    -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
    -BackupDir $specialBackupDir -TargetDb $targetDb -TargetUploadsDir $restoredUploads -VerifyReportOut $verifyJson
  $swRestore.Stop()

  $verifyReport = Get-Content -Path $verifyJson -Raw | ConvertFrom-Json

  # 4. Negative test: restore refuses to overwrite non-empty target schema BEFORE creating TargetUploadsDir
  $overwriteUploads = Join-Path $workRoot 'should-not-exist-2'
  $overwriteRejected = $false
  try {
    & (Join-Path $PSScriptRoot 'restore.ps1') `
      -MySqlBinDir $binDir -DbHost '127.0.0.1' -DbPort $Port -DbUser 'root' `
      -BackupDir $backupDir -TargetDb $targetDb -TargetUploadsDir $overwriteUploads
  } catch {
    $overwriteRejected = $true
  }
  if (-not $overwriteRejected) { throw "Negative test failed: restore allowed overwriting non-empty schema!" }
  if (Test-Path -LiteralPath $overwriteUploads) {
    throw "Negative test failed: TargetUploadsDir was created despite non-empty TargetDb!"
  }

  $summary = [ordered]@{
    ok = [bool]$verifyReport.ok -and $tamperRejected -and $allowlistRejected -and $missingSumRejected -and $nonEmptyUploadsRejected -and $overwriteRejected
    rehearsed_at_utc = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ssZ')
    mysql_meta = "$mysqlMeta".Trim()
    source_db = $srcDb
    target_db = $targetDb
    table_count = $manifest.table_count
    uploaded_file_count = $manifest.artifacts.uploads.file_count
    backup_artifacts = $manifest.artifacts
    backup_timings_ms = $manifest.timings_ms
    timings_ms = [ordered]@{
      mysql_init_and_boot_ms = [int64]$swInit.ElapsedMilliseconds
      backup_script_total_ms = [int64]$swBackup.ElapsedMilliseconds
      restore_and_verify_total_ms = [int64]$swRestore.ElapsedMilliseconds
      verify_only_ms = [int64]$verifyReport.verify_ms
    }
    negative_tests = [ordered]@{
      tampered_checksum_rejected = $tamperRejected
      tampered_error = $tamperError
      allowlist_traversal_rejected = $allowlistRejected
      allowlist_error = $allowlistError
      missing_checksum_entry_rejected = $missingSumRejected
      non_empty_uploads_rejected_before_db = $nonEmptyUploadsRejected
      non_empty_schema_overwrite_rejected_before_uploads = $overwriteRejected
    }
    verify_summary = [ordered]@{
      ok = $verifyReport.ok
      total_checks = $verifyReport.total_checks
      failed_count = $verifyReport.failed_count
      pending_migrations = $verifyReport.pending_migrations
      job_queues = $verifyReport.job_queues
    }
    table_counts = $verifyReport.table_counts
  }
  $summary | ConvertTo-Json -Depth 6 | Set-Content -Path $OutFile -Encoding UTF8
  Write-Host "REHEARSAL_OK out=$OutFile tables=$($summary.table_count) files=$($summary.uploaded_file_count) backupMs=$($summary.timings_ms.backup_script_total_ms) restoreVerifyMs=$($summary.timings_ms.restore_and_verify_total_ms)"
} finally {
  if ($mysqldProc -and -not $mysqldProc.HasExited) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & "$binDir\mysqladmin.exe" --host=127.0.0.1 --port=$Port --user=root shutdown 2>$null | Out-Null
    $ErrorActionPreference = $prevEap
    for ($i = 0; $i -lt 20; $i++) {
      if ($mysqldProc.HasExited) { break }
      Start-Sleep -Milliseconds 250
    }
    if (-not $mysqldProc.HasExited) { Stop-Process -Id $mysqldProc.Id -Force -ErrorAction SilentlyContinue }
  }
  if (Test-Path $workRoot) {
    Remove-Item -Path $workRoot -Recurse -Force -ErrorAction SilentlyContinue
  }
}
