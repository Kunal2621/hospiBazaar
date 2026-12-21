param(
  [string]$MySqlBinDir = "$env:TEMP\hbqa-1797335917850\mysql-8.4.13.1-winx64\bin",
  [string]$DbHost = '127.0.0.1',
  [int]$DbPort = 3306,
  [string]$DbUser = 'root',
  [string]$DbPassword = '',
  [Parameter(Mandatory = $true)][string]$DbName,
  [Parameter(Mandatory = $true)][string]$UploadsDir,
  [Parameter(Mandatory = $true)][string]$BackupRoot,
  [string]$Label = 'manual',
  [int]$RetentionDays = 0,
  [switch]$AllowNonLoopback
)

$ErrorActionPreference = 'Stop'
$env:TZ = 'UTC'

function Get-Sha256Hex([string]$Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::OpenRead($Path)
  try {
    return ([System.BitConverter]::ToString($sha.ComputeHash($stream))).Replace('-', '').ToLowerInvariant()
  } finally {
    $stream.Dispose()
    $sha.Dispose()
  }
}

$loopbackHosts = @('127.0.0.1', 'localhost', '::1')
if (-not $AllowNonLoopback -and $loopbackHosts -notcontains $DbHost.ToLowerInvariant()) {
  throw "Refusing non-loopback DB host '$DbHost' without -AllowNonLoopback."
}
if ($DbName -notmatch '^[A-Za-z0-9_]+$') {
  throw "Invalid database name '$DbName'."
}
if (-not (Test-Path "$MySqlBinDir\mysqldump.exe")) {
  throw "mysqldump.exe not found in $MySqlBinDir"
}
if (-not (Test-Path "$MySqlBinDir\mysql.exe")) {
  throw "mysql.exe not found in $MySqlBinDir"
}
if (-not (Test-Path $UploadsDir)) {
  throw "Uploads directory not found: $UploadsDir"
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
$resolvedBackupRoot = [System.IO.Path]::GetFullPath($BackupRoot)
if ($resolvedBackupRoot.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Refusing to write backups inside the git repository ($repoRoot). Choose an external directory."
}

$safeLabel = ($Label -replace '[^A-Za-z0-9._-]+', '-').Trim('-')
if (-not $safeLabel) { $safeLabel = 'manual' }
$stamp = (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$backupDir = Join-Path $resolvedBackupRoot "hb-backup-$stamp-$safeLabel"
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

$dumpFile = Join-Path $backupDir 'database.sql'
$uploadsZip = Join-Path $backupDir 'uploads.zip'
$manifestFile = Join-Path $backupDir 'manifest.json'
$checksumFile = Join-Path $backupDir 'SHA256SUMS.txt'

$swTotal = [System.Diagnostics.Stopwatch]::StartNew()
$prevMysqlPwd = $env:MYSQL_PWD
if ($DbPassword) { $env:MYSQL_PWD = $DbPassword }

try {
  # 1. Verify DB connectivity and capture server metadata + table row counts in UTC.
  $swDb = [System.Diagnostics.Stopwatch]::StartNew()
  $metaRaw = & "$MySqlBinDir\mysql.exe" --host=$DbHost --port=$DbPort --user=$DbUser --batch --skip-column-names `
    --init-command="SET time_zone = '+00:00'" $DbName -e "SELECT VERSION(), @@global.time_zone, DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%dT%H:%i:%sZ');"
  if ($LASTEXITCODE -ne 0) { throw "MySQL metadata query failed ($LASTEXITCODE)" }
  $metaParts = ($metaRaw | Select-Object -First 1) -split "`t"

  $tablesRaw = & "$MySqlBinDir\mysql.exe" --host=$DbHost --port=$DbPort --user=$DbUser --batch --skip-column-names `
    --init-command="SET time_zone = '+00:00'" $DbName -e "SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name;"
  if ($LASTEXITCODE -ne 0) { throw "Table inventory query failed ($LASTEXITCODE)" }
  $tables = @($tablesRaw | Where-Object { $_ -and $_.Trim() -ne '' })

  $tableCounts = [ordered]@{}
  if ($tables.Count -gt 0) {
    $unionParts = $tables | ForEach-Object { "SELECT '$_' AS tbl, COUNT(*) AS cnt FROM ``$_``" }
    $countSql = ($unionParts -join ' UNION ALL ') + ';'
    $countsRaw = & "$MySqlBinDir\mysql.exe" --host=$DbHost --port=$DbPort --user=$DbUser --batch --skip-column-names `
      --init-command="SET time_zone = '+00:00'" $DbName -e $countSql
    if ($LASTEXITCODE -ne 0) { throw "Table count query failed ($LASTEXITCODE)" }
    foreach ($line in $countsRaw) {
      $p = $line -split "`t"
      if ($p.Count -eq 2) { $tableCounts[$p[0]] = [int64]$p[1] }
    }
  }

  # 2. Consistent InnoDB logical dump (never embeds secrets).
  & "$MySqlBinDir\mysqldump.exe" `
    --host=$DbHost --port=$DbPort --user=$DbUser `
    --single-transaction --quick --routines --triggers --events `
    --set-gtid-purged=OFF --no-tablespaces --hex-blob `
    --default-character-set=utf8mb4 `
    --result-file=$dumpFile `
    $DbName
  if ($LASTEXITCODE -ne 0) { throw "mysqldump failed ($LASTEXITCODE)" }
  $swDb.Stop()

  # 3. Archive uploaded documents with exact per-file SHA-256 inventory.
  $swFiles = [System.Diagnostics.Stopwatch]::StartNew()
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $resolvedUploads = (Resolve-Path $UploadsDir).Path
  [System.IO.Compression.ZipFile]::CreateFromDirectory($resolvedUploads, $uploadsZip, [System.IO.Compression.CompressionLevel]::Optimal, $false)

  $fileEntries = @()
  $allFiles = Get-ChildItem -Path $resolvedUploads -Recurse -File | Sort-Object FullName
  foreach ($f in $allFiles) {
    $rel = $f.FullName.Substring($resolvedUploads.Length).TrimStart('\', '/').Replace('\', '/')
    $fh = Get-Sha256Hex $f.FullName
    $fileEntries += [ordered]@{
      path = $rel
      size_bytes = [int64]$f.Length
      sha256 = $fh
    }
  }
  $swFiles.Stop()

  # 4. Compute archive checksums & write manifest (zero secrets).
  $dumpHash = Get-Sha256Hex $dumpFile
  $zipHash = Get-Sha256Hex $uploadsZip
  $dumpBytes = (Get-Item $dumpFile).Length
  $zipBytes = (Get-Item $uploadsZip).Length
  $swTotal.Stop()

  $manifest = [ordered]@{
    format_version = 1
    created_at_utc = $metaParts[2]
    label = $safeLabel
    mysql_version = $metaParts[0]
    mysql_global_time_zone = $metaParts[1]
    source_database = $DbName
    table_count = $tables.Count
    table_counts = $tableCounts
    artifacts = [ordered]@{
      database = [ordered]@{
        file = 'database.sql'
        size_bytes = [int64]$dumpBytes
        sha256 = $dumpHash
      }
      uploads = [ordered]@{
        file = 'uploads.zip'
        size_bytes = [int64]$zipBytes
        sha256 = $zipHash
        file_count = $fileEntries.Count
      }
    }
    uploaded_files = $fileEntries
    timings_ms = [ordered]@{
      db_dump_ms = [int64]$swDb.ElapsedMilliseconds
      uploads_archive_ms = [int64]$swFiles.ElapsedMilliseconds
      total_ms = [int64]$swTotal.ElapsedMilliseconds
    }
  }
  $manifest | ConvertTo-Json -Depth 6 | Set-Content -Path $manifestFile -Encoding UTF8

  @(
    "$dumpHash  database.sql"
    "$zipHash  uploads.zip"
  ) | Set-Content -Path $checksumFile -Encoding ASCII

  # 5. Optional local retention pruning (only hb-backup-* directories older than RetentionDays).
  if ($RetentionDays -gt 0) {
    $cutoff = (Get-Date).ToUniversalTime().AddDays(-$RetentionDays)
    Get-ChildItem -Path $resolvedBackupRoot -Directory -Filter 'hb-backup-*' | Where-Object {
      $_.LastWriteTimeUtc -lt $cutoff
    } | ForEach-Object {
      Remove-Item -Path $_.FullName -Recurse -Force
    }
  }

  Write-Host "BACKUP_OK dir=$backupDir tables=$($tables.Count) dumpBytes=$dumpBytes files=$($fileEntries.Count) zipBytes=$zipBytes totalMs=$($swTotal.ElapsedMilliseconds)"
  Write-Output $backupDir
} finally {
  if ($null -eq $prevMysqlPwd) { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
  else { $env:MYSQL_PWD = $prevMysqlPwd }
}
