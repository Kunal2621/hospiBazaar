param(
  [string]$Phase = 'all',
  [string]$Tag = 'baseline',
  [int]$PoolLimit = 10,
  [int]$QueueLimit = 100,
  [int]$ActiveMs = 35000,
  [int]$StressActiveMs = 20000,
  [int]$SessionsCount = 200,
  [int]$SessionsRatePerMin = 240,
  [int]$SessionsWarmupMs = 15000,
  [int]$SessionsSteadyMs = 60000,
  [string]$Nat = 'both',
  [string]$OutFile = '',
  [string]$MySqlRunDir = ''
)

$ErrorActionPreference = 'Continue'
$env:TZ = 'UTC'
$env:NODE_ENV = 'development'
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '3388'
$env:DB_USER = 'root'
$env:DB_PASSWORD = ''
$env:DB_NAME = 'hb08_load_test'
$env:PAYMENT_MODE = 'mock'
$env:SMTP_HOST = ''

$appRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
$baseDir = "$env:TEMP\hbqa-1797335917850\mysql-8.4.13.1-winx64"
$binDir = "$baseDir\bin"

if (-not $OutFile) {
  $OutFile = Join-Path $env:TEMP "hb08-results-$Tag.json"
}

$startedHere = $false
$runDir = $MySqlRunDir
if (-not $runDir -and (Test-Path "$env:TEMP\hb08-current-run-dir.txt")) {
  $runDir = (Get-Content "$env:TEMP\hb08-current-run-dir.txt" -Raw).Trim()
}

$portUp = $null -ne (Get-NetTCPConnection -LocalPort 3388 -State Listen -ErrorAction SilentlyContinue)
if (-not $portUp) {
  if (-not $runDir -or -not (Test-Path "$runDir\data\mysql")) {
    $runDir = "$env:TEMP\hb08-mysql-$(Get-Date -Format 'yyyyMMddHHmmss')"
    New-Item -ItemType Directory -Path "$runDir\data" -Force | Out-Null
    & "$binDir\mysqld.exe" --initialize-insecure --basedir="$baseDir" --datadir="$runDir\data" --log-error="$runDir\mysqld.log"
    if ($LASTEXITCODE -ne 0) { throw "mysqld init failed" }
    Set-Content -Path "$env:TEMP\hb08-current-run-dir.txt" -Value $runDir -NoNewline
  }
  $baseSlash = $baseDir.Replace('\', '/')
  $dataSlash = "$runDir\data".Replace('\', '/')
  $logSlash = "$runDir\mysqld.log".Replace('\', '/')
  $slowSlash = "$runDir\slow.log".Replace('\', '/')
  @"
[mysqld]
basedir=$baseSlash
datadir=$dataSlash
bind-address=127.0.0.1
port=3388
mysqlx=0
default-time-zone=+00:00
max_connections=300
innodb_buffer_pool_size=256M
slow_query_log=1
slow_query_log_file=$slowSlash
long_query_time=0.25
log-error=$logSlash
"@ | Set-Content -Path "$runDir\my.ini" -Encoding ASCII

  $proc = Start-Process -FilePath "$binDir\mysqld.exe" -ArgumentList "--defaults-file=`"$runDir\my.ini`"" -WindowStyle Hidden -PassThru
  Set-Content -Path "$env:TEMP\hb08-mysqld-pid.txt" -Value $proc.Id -NoNewline
  $startedHere = $true

  $ready = $false
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    & "$binDir\mysqladmin.exe" --host=127.0.0.1 --port=3388 --user=root ping 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { $ready = $true; break }
  }
  if (-not $ready) { throw "MySQL 8.4 did not become ready on 127.0.0.1:3388" }
  Write-Host "MySQL started detached pid=$($proc.Id) runDir=$runDir"
} else {
  Write-Host "Reusing existing MySQL on 127.0.0.1:3388"
}

$exitCode = 0
try {
  $tzInfo = & "$binDir\mysql.exe" --host=127.0.0.1 --port=3388 --user=root -N -e "SELECT VERSION(), @@global.time_zone, @@max_connections, @@innodb_buffer_pool_size;"
  Write-Host "MYSQL_INFO: $tzInfo"

  Push-Location $appRoot
  try {
    node db/migrate.js
    if ($LASTEXITCODE -ne 0) { throw "db/migrate.js failed ($LASTEXITCODE)" }

    node server/scripts/load/seed.js
    if ($LASTEXITCODE -ne 0) { throw "seed.js failed ($LASTEXITCODE)" }

    node server/scripts/load/runner.js "--phase=$Phase" "--tag=$Tag" "--poolLimit=$PoolLimit" "--queueLimit=$QueueLimit" "--activeMs=$ActiveMs" "--stressActiveMs=$StressActiveMs" "--sessionsCount=$SessionsCount" "--sessionsRatePerMin=$SessionsRatePerMin" "--sessionsWarmupMs=$SessionsWarmupMs" "--sessionsSteadyMs=$SessionsSteadyMs" "--nat=$Nat" "--out=$OutFile"
    $exitCode = $LASTEXITCODE
  } finally {
    Pop-Location
  }

  if (Test-Path "$runDir\slow.log") {
    $slowLines = (Get-Content "$runDir\slow.log" | Measure-Object -Line).Lines
    Write-Host "SLOW_LOG_LINES=$slowLines path=$runDir\slow.log"
  }
} finally {
  if ($startedHere) {
    & "$binDir\mysqladmin.exe" --host=127.0.0.1 --port=3388 --user=root shutdown 2>$null | Out-Null
    Write-Host "MySQL stopped cleanly."
  }
}
exit $exitCode
