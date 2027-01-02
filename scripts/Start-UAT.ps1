# Run from the extracted source on a non-production Windows computer.
# Requires Node.js 22 and PostgreSQL 17 client/server binaries installed.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (Test-Path '.env') { throw 'Do not launch UAT from a real AMS checkout with .env. Use the extracted test package.' }
$node = Get-Command node -ErrorAction Stop
$version = & $node.Source --version
if ($version -notmatch '^v22\.') { throw 'Install or select Node.js 22 first.' }
if (-not $env:PG_TEST_BIN_DIR) {
  $candidate = Join-Path $env:ProgramFiles 'PostgreSQL\17\bin'
  if (Test-Path (Join-Path $candidate 'initdb.exe')) { $env:PG_TEST_BIN_DIR = $candidate }
  else { throw 'Set PG_TEST_BIN_DIR to the PostgreSQL 17 bin directory.' }
}
foreach ($binary in @('initdb.exe','postgres.exe','pg_ctl.exe')) {
  if (-not (Test-Path (Join-Path $env:PG_TEST_BIN_DIR $binary))) { throw "Missing $binary in PostgreSQL 17 bin directory." }
}
if (-not (Test-Path 'node_modules\tsx')) {
  Write-Host 'Installing locked project dependencies locally, no global installation.'
  npm.cmd ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
}
Write-Host 'Building the approved frontend for isolated UAT.'
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'UAT build failed.' }
Write-Host 'Starting a separate synthetic localhost UAT instance. No production data, URLs, provider keys or deployment.'
node scripts/uat-local.mjs
if ($LASTEXITCODE -ne 0) { throw 'UAT start failed. Review the private local logs.' }
