param(
  [Parameter(Mandatory)][string]$SupabaseCli,
  [int]$FreshPort = 56322,
  [int]$LegacyPort = 57322
)

$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$SupabaseCli = (Resolve-Path -LiteralPath $SupabaseCli).Path
$repo = Split-Path -Parent $PSScriptRoot
$sql = Join-Path $PSScriptRoot 'migrations'
$migrations = Get-ChildItem -LiteralPath (Join-Path $repo 'supabase/migrations') -Filter '*.sql' |
  Sort-Object Name
$versions = @($migrations | ForEach-Object { ($_.Name -split '_', 2)[0] })
$sparse = @('20260426', '20261128231557')
$missing = @($versions | Where-Object { $_ -notin $sparse })
if ($versions.Count -ne 11 -or $missing.Count -ne 9 -or $FreshPort -eq $LegacyPort) {
  throw 'Rehearsal expects the 11 issue #26 migrations and two distinct local ports.'
}
node (Join-Path $PSScriptRoot 'check-supabase-migrations.mjs')
$preflight = node (Join-Path $sql 'preflight-data.mjs') | Out-String

function Invoke-TestSql($workspace, $statement) {
  $statement | docker exec -i $workspace.container psql -XqAt -U postgres -d postgres -v ON_ERROR_STOP=1
}

function Invoke-TestSqlFile($workspace, $path) {
  Invoke-TestSql $workspace ([IO.File]::ReadAllText($path))
}

function Start-TestDatabase([int]$port) {
  $id = 'plant-care-migrations-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
  $path = Join-Path ([IO.Path]::GetTempPath()) $id
  New-Item -ItemType Directory -Path $path | Out-Null
  & $SupabaseCli init --workdir $path | Out-Host
  $configPath = Join-Path $path 'supabase/config.toml'
  $config = [IO.File]::ReadAllText($configPath)
  if (-not $config.Contains('port = 54322')) { throw 'Unexpected CLI config; cannot select a local port safely.' }
  [IO.File]::WriteAllText($configPath, $config.Replace('port = 54322', "port = $port"))
  & $SupabaseCli db start --workdir $path | Out-Host
  @{ path = $path; container = "supabase_db_$id" }
}

function Copy-TestMigrations($workspace) {
  $target = Join-Path $workspace.path 'supabase/migrations'
  New-Item -ItemType Directory -Path $target -Force | Out-Null
  foreach ($migration in $migrations) {
    Copy-Item -LiteralPath $migration.FullName -Destination $target
  }
}

function Assert-Ledger($workspace, [string[]]$expected) {
  $actual = @(Invoke-TestSql $workspace 'select version from supabase_migrations.schema_migrations order by version;')
  if (($actual -join ',') -ne ($expected -join ',')) {
    throw "Unexpected ledger in $($workspace.path) - $($actual -join ', ')"
  }
}

function Assert-DataEffects($workspace) {
  $evidence = Invoke-TestSql $workspace $preflight | ConvertFrom-Json -AsHashtable
  foreach ($property in @('legacy_locations_without_matching_assignment', 'invalid_room_assignments',
    'missing_or_different_starter_profiles', 'missing_or_different_starter_aliases')) {
    if ($evidence[$property] -ne 0) { throw "Data preflight failed for $property" }
  }
  if ($evidence.profile_count -ne 7 -or $evidence.alias_count -ne 16) {
    throw 'Starter seed counts differ from historical migration.'
  }
  Write-Host ($evidence | ConvertTo-Json -Compress)
}

function Get-SparseLedgerDigest($workspace) {
  Invoke-TestSql $workspace "select md5(jsonb_agg(to_jsonb(m) order by version)::text) from supabase_migrations.schema_migrations m where version in ('20260426','20261128231557');"
}

$fresh = $null
$legacy = $null
try {
  $fresh = Start-TestDatabase $FreshPort
  Copy-TestMigrations $fresh
  & $SupabaseCli db push --local --dry-run --workdir $fresh.path
  & $SupabaseCli db push --local --yes --workdir $fresh.path
  & $SupabaseCli migration list --local --workdir $fresh.path
  Assert-Ledger $fresh $versions
  Assert-DataEffects $fresh
  $freshSchema = Invoke-TestSqlFile $fresh (Join-Path $sql 'fingerprint.sql')
  Write-Host 'Fresh migration and seed assertions passed.'

  $legacy = Start-TestDatabase $LegacyPort
  foreach ($migration in $migrations) {
    Invoke-TestSqlFile $legacy $migration.FullName | Out-Null
    if ($migration.Name -eq '20260426_slice_2_1_plants.sql') {
      Invoke-TestSqlFile $legacy (Join-Path $sql 'synthetic-legacy-plants.sql') | Out-Null
    }
  }
  Invoke-TestSqlFile $legacy (Join-Path $sql 'synthetic-legacy-data.sql') | Out-Null
  Assert-DataEffects $legacy
  $legacySchema = Invoke-TestSqlFile $legacy (Join-Path $sql 'fingerprint.sql')
  if ($legacySchema -cne $freshSchema) { throw 'Fresh and representative legacy catalog fingerprints differ.' }
  Invoke-TestSqlFile $legacy (Join-Path $sql 'synthetic-ownership.sql') | Out-Null
  $dataBefore = Invoke-TestSqlFile $legacy (Join-Path $sql 'synthetic-data-digest.sql')
  Copy-TestMigrations $legacy

  & $SupabaseCli migration repair --local --status applied @sparse --workdir $legacy.path
  Assert-Ledger $legacy $sparse
  $sparseBefore = Get-SparseLedgerDigest $legacy
  & $SupabaseCli migration list --local --workdir $legacy.path
  & $SupabaseCli db push --local --include-all --dry-run --workdir $legacy.path
  Assert-Ledger $legacy $sparse

  & $SupabaseCli migration repair --local --status applied @missing --workdir $legacy.path
  Assert-Ledger $legacy $versions
  & $SupabaseCli migration list --local --workdir $legacy.path
  & $SupabaseCli db push --local --dry-run --workdir $legacy.path
  if ((Get-SparseLedgerDigest $legacy) -ne $sparseBefore) { throw 'Original ledger rows changed.' }

  & $SupabaseCli migration repair --local --status reverted @missing --workdir $legacy.path
  Assert-Ledger $legacy $sparse
  if ((Get-SparseLedgerDigest $legacy) -ne $sparseBefore) { throw 'Compensation changed original ledger rows.' }
  & $SupabaseCli migration repair --local --status applied @missing --workdir $legacy.path
  Assert-Ledger $legacy $versions
  & $SupabaseCli db push --local --dry-run --workdir $legacy.path

  Invoke-TestSqlFile $legacy (Join-Path $sql 'synthetic-ownership.sql') | Out-Null
  if ((Invoke-TestSqlFile $legacy (Join-Path $sql 'fingerprint.sql')) -cne $legacySchema) {
    throw 'Ledger adoption changed the application catalog.'
  }
  if ((Invoke-TestSqlFile $legacy (Join-Path $sql 'synthetic-data-digest.sql')) -cne $dataBefore) {
    throw 'Ledger adoption changed synthetic application data.'
  }
  Write-Host 'Legacy adoption, compensation, ownership, Storage policies and data preservation passed.'

  & $SupabaseCli migration new issue_26_sequence_probe --workdir $legacy.path
  $probe = Get-ChildItem -LiteralPath (Join-Path $legacy.path 'supabase/migrations') -Filter '*_issue_26_sequence_probe.sql'
  $probeVersion = ($probe.Name -split '_', 2)[0]
  if ($probeVersion -le $versions[-1]) { throw 'Future probe does not sort after the canonical baseline.' }
  [IO.File]::WriteAllText($probe.FullName, 'create table public.issue_26_sequence_probe (id integer primary key);')
  & $SupabaseCli db push --local --dry-run --workdir $legacy.path
  & $SupabaseCli db push --local --yes --workdir $legacy.path
  Assert-Ledger $legacy ($versions + $probeVersion)
  if ((Invoke-TestSql $legacy "select to_regclass('public.issue_26_sequence_probe') is not null;") -ne 't') {
    throw 'Future migration did not create its test table.'
  }
  & $SupabaseCli db push --local --dry-run --workdir $legacy.path
  Write-Host 'Future migration and repeat no-op dry run passed.'
} finally {
  foreach ($workspace in @($fresh, $legacy)) {
    if ($null -ne $workspace) {
      & $SupabaseCli stop --workdir $workspace.path
    }
  }
}
