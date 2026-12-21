param(
  [string]$MySqlBinDir = "$env:TEMP\hbqa-1797335917850\mysql-8.4.13.1-winx64\bin",
  [string]$DbHost = '127.0.0.1',
  [int]$DbPort = 3306,
  [string]$DbUser = 'root',
  [string]$DbPassword = '',
  [Parameter(Mandatory = $true)][string]$BackupDir,
  [Parameter(Mandatory = $true)][string]$TargetDb,
  [Parameter(Mandatory = $true)][string]$TargetUploadsDir,
  [string]$VerifyReportOut = '',
  [switch]$SkipVerify,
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

# Quote one argument per Windows CreateProcessW CommandLineToArgvW rules (no shell invoked).
function Format-ProcessArg([string]$Arg) {
  if ($null -eq $Arg -or $Arg.Length -eq 0) { return '""' }
  if ($Arg -notmatch '[\s"]') { return $Arg }
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  $bsCount = 0
  foreach ($ch in $Arg.ToCharArray()) {
    if ($ch -eq '\') {
      $bsCount += 1
    } elseif ($ch -eq '"') {
      [void]$sb.Append(('\' * ($bsCount * 2 + 1)) + '"')
      $bsCount = 0
    } else {
      if ($bsCount -gt 0) {
        [void]$sb.Append('\' * $bsCount)
        $bsCount = 0
      }
      [void]$sb.Append($ch)
    }
  }
  if ($bsCount -gt 0) { [void]$sb.Append('\' * ($bsCount * 2)) }
  [void]$sb.Append('"')
  return $sb.ToString()
}

function Invoke-MySqlSqlImport {
  param(
    [string]$MysqlExe,
    [string[]]$MysqlArgs,
    [string]$SqlFilePath
  )
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $MysqlExe
  $psi.Arguments = ($MysqlArgs | ForEach-Object { Format-ProcessArg $_ }) -join ' '
  $psi.UseShellExecute = $false
  $psi.RedirectStandardInput = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true

  $proc = New-Object System.Diagnostics.Process
  $proc.StartInfo = $psi
  try {
    if (-not $proc.Start()) {
      throw 'Failed to start mysql.exe for SQL import.'
    }
    $stdoutTask = $proc.StandardOutput.ReadToEndAsync()
    $stderrTask = $proc.StandardError.ReadToEndAsync()

    # Stream raw UTF-8/binary bytes directly to mysql.exe stdin (no shell, no PS re-encoding).
    $fs = [System.IO.File]::OpenRead($SqlFilePath)
    try {
      $fs.CopyTo($proc.StandardInput.BaseStream)
      $proc.StandardInput.BaseStream.Flush()
    } finally {
      $fs.Dispose()
      $proc.StandardInput.Close()
    }

    $proc.WaitForExit()
    $stderrText = $stderrTask.GetAwaiter().GetResult()
    [void]$stdoutTask.GetAwaiter().GetResult()
    if ($proc.ExitCode -ne 0) {
      $msg = ($stderrText -replace '[\r\n]+', ' ').Trim()
      if ($msg.Length -gt 400) { $msg = $msg.Substring(0, 400) }
      throw "Database import failed (exit $($proc.ExitCode)): $msg"
    }
  } finally {
    $proc.Dispose()
  }
}

# ==============================================================================
# PREFLIGHT (read-only: NO database creation, NO directory creation, NO writes)
# ==============================================================================

if ($DbHost -match '[\r\n\0]' -or $DbUser -match '[\r\n\0]') {
  throw 'Invalid control character in DB connection parameter.'
}
$loopbackHosts = @('127.0.0.1', 'localhost', '::1')
if (-not $AllowNonLoopback -and $loopbackHosts -notcontains $DbHost.ToLowerInvariant()) {
  throw "Refusing non-loopback DB host '$DbHost' without -AllowNonLoopback."
}
if ($TargetDb -notmatch '^[A-Za-z0-9_]+$') {
  throw "Invalid target database name '$TargetDb'."
}
$mysqlExe = Join-Path $MySqlBinDir 'mysql.exe'
if (-not (Test-Path -LiteralPath $mysqlExe -PathType Leaf)) {
  throw "mysql.exe not found in $MySqlBinDir"
}

$manifestFile = Join-Path $BackupDir 'manifest.json'
$checksumFile = Join-Path $BackupDir 'SHA256SUMS.txt'
$dumpFile = Join-Path $BackupDir 'database.sql'
$uploadsZip = Join-Path $BackupDir 'uploads.zip'

foreach ($p in @($manifestFile, $checksumFile, $dumpFile, $uploadsZip)) {
  if (-not (Test-Path -LiteralPath $p -PathType Leaf)) {
    throw "Required backup artifact missing: $p"
  }
}

$swTotal = [System.Diagnostics.Stopwatch]::StartNew()
$manifest = Get-Content -LiteralPath $manifestFile -Raw | ConvertFrom-Json

# 1. Validate manifest artifact metadata strictly against allowlist.
$allowedArtifacts = @('database.sql', 'uploads.zip')
if ($manifest.artifacts.database.file -ne 'database.sql') {
  throw "MANIFEST_INVALID database artifact file must be 'database.sql'."
}
if ($manifest.artifacts.uploads.file -ne 'uploads.zip') {
  throw "MANIFEST_INVALID uploads artifact file must be 'uploads.zip'."
}
$expectedDump = "$($manifest.artifacts.database.sha256)".Trim().ToLowerInvariant()
$expectedZip = "$($manifest.artifacts.uploads.sha256)".Trim().ToLowerInvariant()
if ($expectedDump -notmatch '^[a-f0-9]{64}$' -or $expectedZip -notmatch '^[a-f0-9]{64}$') {
  throw 'MANIFEST_INVALID expected SHA-256 checksums must be 64 lowercase hex characters.'
}

# 2. Verify SHA-256 checksums of artifacts and enforce strict SHA256SUMS.txt allowlist.
$actualDump = Get-Sha256Hex $dumpFile
$actualZip = Get-Sha256Hex $uploadsZip

if ($actualDump -ne $expectedDump) {
  throw "CHECKSUM_MISMATCH database.sql (expected=$expectedDump actual=$actualDump). Restore aborted before touching targets."
}
if ($actualZip -ne $expectedZip) {
  throw "CHECKSUM_MISMATCH uploads.zip (expected=$expectedZip actual=$actualZip). Restore aborted before touching targets."
}

$expectedByFile = @{
  'database.sql' = $expectedDump
  'uploads.zip'  = $expectedZip
}
$actualByFile = @{
  'database.sql' = $actualDump
  'uploads.zip'  = $actualZip
}
$seenChecksumFiles = @{}
$rawChecksumLines = Get-Content -LiteralPath $checksumFile
foreach ($line in $rawChecksumLines) {
  $trimmed = "$line".Trim()
  if ($trimmed -eq '') { continue }
  if ($trimmed -notmatch '^([a-fA-F0-9]{64})\s+(.+)$') {
    throw "SHA256SUMS_INVALID malformed line rejected before restore."
  }
  $want = $Matches[1].ToLowerInvariant()
  $fname = $Matches[2].Trim()
  if ($allowedArtifacts -notcontains $fname) {
    throw "SHA256SUMS_DISALLOWED_ENTRY '$fname' is not in the allowed artifact list (database.sql, uploads.zip)."
  }
  if ($seenChecksumFiles.ContainsKey($fname)) {
    throw "SHA256SUMS_DUPLICATE_ENTRY '$fname' appears more than once."
  }
  $seenChecksumFiles[$fname] = $true
  if ($want -ne $expectedByFile[$fname]) {
    throw "SHA256SUMS_MANIFEST_MISMATCH $fname (sums=$want manifest=$($expectedByFile[$fname]))."
  }
  if ($actualByFile[$fname] -ne $want) {
    throw "SHA256SUMS_MISMATCH $fname (expected=$want actual=$($actualByFile[$fname])). Restore aborted."
  }
}
foreach ($reqName in $allowedArtifacts) {
  if (-not $seenChecksumFiles.ContainsKey($reqName)) {
    throw "SHA256SUMS_MISSING_ENTRY required entry '$reqName' missing from SHA256SUMS.txt."
  }
}

# 3. Preflight uploads destination & zip entries BEFORE touching DB or filesystem.
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..\..\..')).Path
$resolvedUploads = [System.IO.Path]::GetFullPath($TargetUploadsDir)
if ($resolvedUploads.StartsWith($repoRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw "Refusing to restore uploads inside the git repository ($repoRoot). Choose an external directory."
}
if (Test-Path -LiteralPath $resolvedUploads -PathType Leaf) {
  throw "Refusing to restore uploads: target path '$resolvedUploads' is a file, not a directory."
}
if (Test-Path -LiteralPath $resolvedUploads -PathType Container) {
  $existingItems = @(Get-ChildItem -LiteralPath $resolvedUploads -Force)
  if ($existingItems.Count -gt 0) {
    throw "Refusing to restore uploads into non-empty directory '$resolvedUploads'."
  }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$uploadsPrefix = $resolvedUploads.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
$zipArchive = [System.IO.Compression.ZipFile]::OpenRead($uploadsZip)
try {
  foreach ($entry in $zipArchive.Entries) {
    $entryName = $entry.FullName
    if ([string]::IsNullOrEmpty($entryName)) { continue }
    if ([System.IO.Path]::IsPathRooted($entryName) -or $entryName -match '^[A-Za-z]:' -or $entryName -match '(^|[\\/])\.\.([\\/]|$)') {
      throw "ZIP_PATH_REJECTED unsafe archive entry path '$entryName'."
    }
    $destPath = [System.IO.Path]::GetFullPath((Join-Path $resolvedUploads $entryName))
    if (-not ($destPath.StartsWith($uploadsPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or $destPath.Equals($resolvedUploads, [System.StringComparison]::OrdinalIgnoreCase))) {
      throw "ZIP_PATH_ESCAPE archive entry '$entryName' resolves outside target directory."
    }
  }
} finally {
  $zipArchive.Dispose()
}

# 4. Preflight DB destination BEFORE any writes (check tables, views, routines, and events).
$prevMysqlPwd = $env:MYSQL_PWD
if ($DbPassword) { $env:MYSQL_PWD = $DbPassword }

try {
  $preflightSql = "SELECT (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '$TargetDb') + (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema = '$TargetDb') + (SELECT COUNT(*) FROM information_schema.events WHERE event_schema = '$TargetDb');"
  $existingObjects = & $mysqlExe --host=$DbHost --port=$DbPort --user=$DbUser --batch --skip-column-names `
    --init-command="SET time_zone = '+00:00'" -e $preflightSql
  if ($LASTEXITCODE -ne 0) { throw "Failed to inspect target schema ($LASTEXITCODE)" }
  if ([int64]($existingObjects | Select-Object -First 1) -gt 0) {
    throw "Refusing to restore into non-empty schema '$TargetDb'. Create or specify a fresh disposable schema."
  }

  # ============================================================================
  # RESTORE (all preflight checks for BOTH destinations succeeded)
  # ============================================================================

  $swDb = [System.Diagnostics.Stopwatch]::StartNew()
  & $mysqlExe --host=$DbHost --port=$DbPort --user=$DbUser --init-command="SET time_zone = '+00:00'" `
    -e "CREATE DATABASE IF NOT EXISTS ``$TargetDb`` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
  if ($LASTEXITCODE -ne 0) { throw "Failed to create target database '$TargetDb' ($LASTEXITCODE)" }

  $importArgs = @(
    "--host=$DbHost",
    "--port=$DbPort",
    "--user=$DbUser",
    '--default-character-set=utf8mb4',
    '--init-command=SET time_zone = ''+00:00''',
    $TargetDb
  )
  Invoke-MySqlSqlImport -MysqlExe $mysqlExe -MysqlArgs $importArgs -SqlFilePath $dumpFile
  $swDb.Stop()

  $swFiles = [System.Diagnostics.Stopwatch]::StartNew()
  if (-not (Test-Path -LiteralPath $resolvedUploads -PathType Container)) {
    New-Item -ItemType Directory -Path $resolvedUploads -Force | Out-Null
  }
  [System.IO.Compression.ZipFile]::ExtractToDirectory($uploadsZip, $resolvedUploads)
  $swFiles.Stop()

  $swVerify = [System.Diagnostics.Stopwatch]::StartNew()
  if (-not $SkipVerify) {
    $verifyArgs = @(
      (Join-Path $PSScriptRoot 'verify.js'),
      "--manifest=$manifestFile",
      "--host=$DbHost",
      "--port=$DbPort",
      "--user=$DbUser",
      "--db=$TargetDb",
      "--uploads=$resolvedUploads"
    )
    if ($VerifyReportOut) { $verifyArgs += "--out=$VerifyReportOut" }
    node @verifyArgs
    if ($LASTEXITCODE -ne 0) { throw "Post-restore verification FAILED ($LASTEXITCODE)" }
  }
  $swVerify.Stop()
  $swTotal.Stop()

  Write-Host "RESTORE_OK targetDb=$TargetDb dbRestoreMs=$($swDb.ElapsedMilliseconds) uploadsRestoreMs=$($swFiles.ElapsedMilliseconds) verifyMs=$($swVerify.ElapsedMilliseconds) totalMs=$($swTotal.ElapsedMilliseconds)"
} finally {
  if ($null -eq $prevMysqlPwd) { Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue }
  else { $env:MYSQL_PWD = $prevMysqlPwd }
}
