# Supabase migration baseline and reconciliation

[Issue #26](https://github.com/Jaksa576/plant-care-app/issues/26) defines a fresh baseline and a ledger-only adoption path for the existing Plant Care App database. The production migration ledger remains sparse until an owner approves and verifies the repair. [Issue #18](https://github.com/Jaksa576/plant-care-app/issues/18) stays blocked until this baseline is merged and the production repair is verified, or the owner approves an equivalent verified baseline.

## Canonical order and audit

The original files are in [the audited main snapshot](https://github.com/Jaksa576/plant-care-app/tree/e6cd40029b7f2c06a6b713c77097a4eff5bb9b71/supabase/migrations). SQL content is unchanged. The old version is the portion before the first underscore, so the room files both had version `20260512`. The nine unrecorded schema effects below were verified by comparison with the fresh local baseline. Keep both rows already in the production ledger.

| Historical filename | Canonical version | Verified effect and live ledger status |
| --- | --- | --- |
| `20260426_slice_2_1_plants.sql` | `20260426` | pgcrypto, plants and ownership, timestamp trigger, constraints and indexes. Recorded. |
| `20260503_slice_3_1_watering_events.sql` | `20260503000000` | Event timestamp, foreign keys, indexes and owner policies. Unrecorded. |
| `20260503_slice_4_1_plant_photos.sql` | `20260503000001` | Nullable photo fields, private bucket configuration, and all four Storage ownership policies. Unrecorded. |
| `20260504_slice_5_1_watering_reminders.sql` | `20260504000000` | Reminder enabled/date/time fields, owner/plant/type uniqueness and policies, indexes and trigger. Unrecorded. |
| `20260504_slice_5_2_google_calendar_sync.sql` | `20260504000001` | Connection and link tables, linkage and status constraints, owner policies, index and triggers. Unrecorded. |
| `20260505_slice_5_3_reminder_flexibility.sql` | `20260505000000` | Default after-watering mode and mode constraint. Unrecorded. |
| `20260511_slice_onboarding_user_preferences.sql` | `20260511000000` | Optional setup/checklist preferences, unique owner, owner policies and trigger. Unrecorded. |
| `20260512_01_slice_room_data_model.sql` | `20260512000000` | Rooms, owned active-room assignment, indexes, policies, validator and backfill. Current assignments verified, historical ordering rehearsed on synthetic data. Unrecorded. |
| `20260512_02_slice_room_archive_function.sql` | `20260512000001` | Invoker archive RPC follows its room return type and clears assignments. Unrecorded. |
| `20260518_slice_ai_care_setup_1_care_profiles.sql` | `20260518000000` | Reference tables, grants, constraints, authenticated reads and seven starter profiles with 16 aliases. Unrecorded. |
| `20260606_mobile_setup_reminder_default.sql` | `20261128231557` | Nullable boolean, no default, original preferences retained. Recorded under this canonical version. |

The target is Supabase project `fucpkqemmtoelmkdevhx`. On 2026-11-29, all 529 entries from [fingerprint.sql](../scripts/migrations/fingerprint.sql) matched the fresh database. These include granted privileges, FK and check definitions, index validity, RLS predicates, function signatures, bodies and security attributes, triggers, bucket configuration, and pgcrypto. The catalog digest was `cee5485c113eef0096cdf7ed91bbda95`. The three plants with nonblank legacy locations had matching active rooms owned by the same user. All historical starter field values matched, with zero missing or different rows. Current state establishes those effects. The exact historical order of inserts in production and subsequent user edits are unknown. If an assignment or seed comparison differs on the day of repair, stop for evidence and review. The broader care-profile seed refresh remains separate.

The read-only aggregate snapshot had 29 plants, 12 rooms, 37 watering events, 10 reminders, four preference rows, two Calendar connections, four Calendar links and 23 photo objects. Use fresh before/after counts in the approved repair window. These historical counts can change during normal app use.

## Isolated rehearsal

Run on Windows PowerShell 7 with Node, Docker Desktop, and Supabase CLI 2.98.2 on the local machine. The script uses unlinked temporary projects and stops them after the run. Add the Docker CLI directory to `PATH` if needed.

```powershell
.\scripts\test-supabase-migration-baseline.ps1 -SupabaseCli (Get-Command supabase.exe).Source
npm test
.\scripts\validate.ps1
```

On 2026-11-29, the complete rehearsal passed on local Supabase Postgres 17.6.1.106. An empty project with managed Auth and Storage applied all 11 versions. A second project applied the historical SQL once during fixture setup, including the room backfill on preexisting synthetic plants. It then started adoption with the same two ledger versions as production and added exactly the other nine using `migration repair`. Compensation returned the ledger to two rows while preserving both original row digests, and re-adoption returned it to 11. The post-adoption dry runs had no pending migrations. The disposable `20261129171046` probe was the only pending migration when added, applied successfully, and left the dry run empty again.

Before and after adoption, exact catalog and synthetic application-row digests matched across four plants, three rooms, four watering events, four reminders, two preferences, two Calendar connections, three links, two photo objects, seven starter profiles and 16 aliases. Fixtures included false and null defaults, enabled and disabled reminders, both modes, saved date/time, separate owners, and a timezone-bearing timestamp. Transactional checks under both authenticated subjects exercised same-owner access, blocked cross-owner reads and writes, rejected duplicate or invalid reminders, exercised the room archive RPC, and checked all four Storage RLS operations on object metadata. Storage tests ran against Postgres roles and policies. They did not transfer files or call the production app.

## Production runbook for separate approval

### Write quiescence

Before the window, the owner and operator must agree on a reversible traffic and job pause using existing operational controls. Record each writer, its pause control, who can restore it, and how the pause will be verified. Include every app origin or deployment pointing at this Supabase project, direct Supabase API and Storage writers (including existing sessions and signed upload URLs), background and integration jobs, and manual database or migration work. Keep the repair operator's approved ledger access and the read-only evidence connection available.

At the start of the window, block write-capable app traffic at its ingress, pause the other identified writers, and allow in-flight requests and transactions to drain. Verify restrictions for both the app and direct access paths and confirm there are no outstanding writer jobs or transactions using the available control status and observation signals. Record the controls, evidence, and time quiescence was confirmed. Abort before repair if any writer cannot be paused or the pause cannot be verified. An app ingress block leaves direct Supabase access paths to be verified separately.

Keep the verified pause through preflight, repair, and the final read-only evidence capture, including any approved compensation. If a writer resumes or the pause becomes uncertain after repair starts, stop and capture read-only evidence for the owner. Keep the controls in place pending a reviewed recovery decision. The owner restores traffic and jobs after signing off on the outcome.

### Preflight

1. Record the reviewed merged SHA, owner approval, operator, target project reference, repair window, and latest permitted repair start time. Confirm the official Database Backups dashboard has an accessible recovery point plus a tested restore path and named recovery owner. Record the recovery point and expected impact of restore on writes since that point. Database backups cover Storage metadata. Confirm the owner has a recovery plan for object bytes separately. Abort if the database recovery point, access, or restore path is unverified. Do not export private data for this repair. [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)
2. From the reviewed repository root, set up a clean CLI workspace that contains only the canonical files. Use CLI 2.98.2 for the exact flags below. Handle passwords via the approved credential mechanism and keep connection details out of logs and Git. Before linking, verify the CLI account can see the intended project in the dashboard. Verify the read-only PostgreSQL connection identifies the same project (check the direct host or the project-qualified pooler username). Confirm the linked project reference before every repair.

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$cli = (Get-Command supabase.exe).Source
if ((& $cli --version) -ne '2.98.2') { throw 'Use the rehearsed CLI version.' }
node scripts/check-supabase-migrations.mjs
$projectRef = 'fucpkqemmtoelmkdevhx'
$repairRoot = Join-Path ([IO.Path]::GetTempPath()) ('plant-care-repair-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $repairRoot | Out-Null
& $cli init --workdir $repairRoot
$migrationRoot = Join-Path $repairRoot 'supabase/migrations'
New-Item -ItemType Directory -Path $migrationRoot -Force | Out-Null
Copy-Item -Path 'supabase/migrations/*.sql' -Destination $migrationRoot
if (@(Get-ChildItem -LiteralPath $migrationRoot -Filter '*.sql').Count -ne 11) {
  throw 'The repair requires exactly the 11 reviewed canonical files.'
}
& $cli link --project-ref $projectRef --workdir $repairRoot
if ((Get-Content -Raw -LiteralPath (Join-Path $repairRoot 'supabase/.temp/project-ref')).Trim() -ne $projectRef) {
  throw 'Unexpected linked project.'
}
& $cli migration list --linked --workdir $repairRoot
```

3. Configure PostgreSQL client service `plant-care-production-readonly` for the previously verified target using read-only credentials and TLS. The following also sets read-only mode per transaction. Finish setup and backup verification before collecting evidence. Once quiescence is verified, run this block immediately before repair and timestamp the catalog digest, ledger summaries, and aggregate data evidence. Verify the two expected ledger rows, zero legacy-location or seed mismatches, and the expected catalog digest. Use these fresh aggregate values as the baseline for this window. The historical counts above are reference values from the earlier audit. If a schema, seed, assignment, version, or ledger digest differs, abort and have the owner review new evidence before any marking.

Proceed directly after reviewing the evidence, within the approved window and by the recorded repair start deadline. The evidence applies only to this project, reviewed SHA, exact nine versions, and uninterrupted verified pause. If execution is interrupted or delayed, the deadline or window expires, the target or inputs change, or the pause is lost or uncertain, stop before any write. Reconfirm the approvals and quiescence, and collect fresh evidence before proceeding.

```powershell
$env:PGSERVICE = 'plant-care-production-readonly'
$env:PGOPTIONS = '-c default_transaction_read_only=on'
psql -X -v ON_ERROR_STOP=1 -c '\conninfo'
$catalogSql = (Get-Content -Raw -LiteralPath 'scripts/migrations/fingerprint.sql').Trim().TrimEnd(';')
$catalogCheck = "select md5(fingerprint::text), (select count(*) from jsonb_object_keys(fingerprint)) from ($catalogSql) audited;"
$ledgerCheck = 'select version, name, cardinality(statements), md5(to_jsonb(m)::text) from supabase_migrations.schema_migrations m order by version;'
$catalogBefore = $catalogCheck | psql -XqAt -v ON_ERROR_STOP=1
$ledgerBefore = @($ledgerCheck | psql -XqAt -v ON_ERROR_STOP=1)
$dataBefore = node scripts/migrations/preflight-data.mjs | psql -XqAt -v ON_ERROR_STOP=1
$catalogBefore
$ledgerBefore
$dataBefore
$expectedLedger = @(
  '20260426|slice_2_1_plants|14|646d2b89d9eed6d92e888cb7ad2813aa',
  '20261128231557|mobile_setup_reminder_default|1|b2901e403e4147e50568a728c718c782'
)
if ($catalogBefore -cne 'cee5485c113eef0096cdf7ed91bbda95|529' -or
    ($ledgerBefore -join ',') -cne ($expectedLedger -join ',')) {
  throw 'The catalog or ledger differs from the reviewed baseline.'
}
$evidence = $dataBefore | ConvertFrom-Json -AsHashtable
foreach ($field in @('invalid_room_assignments', 'legacy_locations_without_matching_assignment',
    'missing_or_different_starter_profiles', 'missing_or_different_starter_aliases')) {
  if ($evidence[$field] -ne 0) { throw "Unverified historical effect in $field" }
}
```

Expected catalog output is `cee5485c113eef0096cdf7ed91bbda95|529`. Expected ledger output is:

```text
20260426|slice_2_1_plants|14|646d2b89d9eed6d92e888cb7ad2813aa
20261128231557|mobile_setup_reminder_default|1|b2901e403e4147e50568a728c718c782
```

### Approved execution and verification

Run the ledger-only repair during the approved window once the recovery prerequisites, fresh evidence, and exact version set have been approved. CLI logs saying `applied` describe a ledger entry. This command does not run the historical DDL or data statements. Recheck the linked project before the command. Never run a non-dry-run `db push` against the existing baseline. [Supabase CLI migration repair](https://supabase.com/docs/reference/cli/supabase-migration-repair) · [Supabase deployment guide](https://supabase.com/docs/guides/deployment/database-migrations)

```powershell
$missing = @(
  '20260503000000', '20260503000001', '20260504000000', '20260504000001',
  '20260505000000', '20260511000000', '20260512000000', '20260512000001',
  '20260518000000'
)
# PGOPTIONS above is for the separate psql audit, not the approved CLI writer.
Remove-Item Env:PGOPTIONS
& $cli migration repair --linked --status applied @missing --workdir $repairRoot
$env:PGOPTIONS = '-c default_transaction_read_only=on'
& $cli migration list --linked --workdir $repairRoot
& $cli db push --linked --dry-run --workdir $repairRoot
$catalogAfter = $catalogCheck | psql -XqAt -v ON_ERROR_STOP=1
$ledgerAfter = @($ledgerCheck | psql -XqAt -v ON_ERROR_STOP=1)
$dataAfter = node scripts/migrations/preflight-data.mjs | psql -XqAt -v ON_ERROR_STOP=1
$expectedVersions = @('20260426') + $missing + @('20261128231557')
$actualVersions = @($ledgerAfter | ForEach-Object { ($_ -split '\|', 2)[0] })
if (($actualVersions -join ',') -ne ($expectedVersions -join ',') -or
    $ledgerAfter[0] -ne $ledgerBefore[0] -or $ledgerAfter[-1] -ne $ledgerBefore[-1] -or
    $catalogAfter -cne $catalogBefore -or $dataAfter -cne $dataBefore) {
  throw 'Verification differs from the approved ledger-only repair. Stop and review.'
}
```

Require exactly 11 aligned entries, the original two rows unchanged, an empty dry run, unchanged catalog, and matching before/after aggregate results collected under the same verified pause. Any aggregate discrepancy requires investigation with the owner before sign-off. Production checks compare counts and targeted assertions. Equal results can miss individual row edits or offsetting changes and provide less coverage than the exact synthetic application-row digests used in the isolated rehearsal. Record the redacted evidence, obtain owner sign-off, restore traffic and jobs, then confirm expected app read paths with the approved owner account.

### Abort and compensation

If repair exits unexpectedly, query the ledger read-only before deciding what happened. Do not retry blindly. If some or all of the nine rows were inserted and compensating is approved, set `$inserted` to the intersection of the nine approved versions and the new rows verified in the failed window. Reconfirm target identity and that no other migration ran. Run the following only with a nonempty, independently reviewed subset. This reverses only the newly created history rows, leaving both original records and the application schema intact.

```powershell
if (@($inserted).Count -eq 0 -or @($inserted | Where-Object { $_ -notin $missing }).Count -ne 0) {
  throw 'Compensation requires a verified subset of the approved versions.'
}
Remove-Item Env:PGOPTIONS -ErrorAction SilentlyContinue
& $cli migration repair --linked --status reverted @inserted --workdir $repairRoot
$env:PGOPTIONS = '-c default_transaction_read_only=on'
$ledgerCheck | psql -XqAt -v ON_ERROR_STOP=1
$catalogCheck | psql -XqAt -v ON_ERROR_STOP=1
node scripts/migrations/preflight-data.mjs | psql -XqAt -v ON_ERROR_STOP=1
```

Verify the original two row digests, catalog, and aggregate evidence under the verified pause before closing compensation. If the pause was interrupted, record that limitation and have the owner review the new evidence before certifying recovery. If something outside the approved ledger set changed, or the catalog or data evidence shows unexpected changes, stop and escalate to the owner and backup operator. Any database restore is a separate owner-approved operation.
