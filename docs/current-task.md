# Current Task

## Current Status

- Next.js + TypeScript + Tailwind scaffold is implemented.
- Supabase email auth, protected signed-in app shell, sign-out, middleware session refresh, and Home / Plants / Settings navigation are implemented.
- User-owned plant CRUD is implemented with persisted plant records, RLS ownership policies, and soft archive behavior.
- Plant detail/profile, watering state, mark-watered behavior, watering history, reminders, reminder-aware urgency, and one-way Google Calendar sync are implemented.
- Primary plant photo upload is implemented with private Supabase Storage and user-owned display/fallback behavior.
- AI-assisted plant identification is implemented as an optional Pl@ntNet-backed helper from owned plant photos and Add Plant transient photo uploads.
- Onboarding, rooms, Settings-managed Google Calendar setup, and photo-first Add Plant are implemented and merged to `main`.
- AI Care Setup is completed and merged to `main`, including internal care profiles, care profile aliases, validated seed fixtures, generated seed SQL, safer identification recommendations, Add/Edit Plant watering starting point suggestions, basic profile fallback selection, optional reminder handoff, and final pre-merge UX patches.

## Active Campaign

[Smart Watering Reminders & Mobile Notifications](campaigns/smart-watering-reminders.md).

Completed campaign archive: [AI Care Setup](campaigns/archived/ai-care-setup.md).

## Active Slice

The [#17 planning slice](https://github.com/Jaksa576/plant-care-app/issues/17) and the local Nunito Sans fix merged in [PR #24](https://github.com/Jaksa576/plant-care-app/pull/24) and [PR #25](https://github.com/Jaksa576/plant-care-app/pull/25). The [#26 Supabase migration baseline](https://github.com/Jaksa576/plant-care-app/issues/26) passed fresh and representative legacy rehearsals and merged in [PR #27](https://github.com/Jaksa576/plant-care-app/pull/27). [#26](https://github.com/Jaksa576/plant-care-app/issues/26) is closed. [PR #28](https://github.com/Jaksa576/plant-care-app/pull/28) merged the verified production reconciliation. A focused read-only check for [#18](https://github.com/Jaksa576/plant-care-app/issues/18) matched all 11 canonical versions, both original ledger digests, and catalog fingerprint `cee5485c113eef0096cdf7ed91bbda95` with 529 entries.

[Issue #18](https://github.com/Jaksa576/plant-care-app/issues/18) is in implementation review. The branch implements atomic watering and occurrence transitions, explicit account timezone confirmation, and shared Today and profile urgency. Local validation passed typecheck, lint, the production build, and `npm test`. Supabase validation covered the fresh 12-migration chain, the populated upgrade from the reconciled 11-entry baseline, real concurrent transactions, and authenticated REST signup, reminder save, watering and replay. The PR review corrections preserve pending watering requests across reload in the same tab, provide explicit interval recovery, derive confirmed-zone dates inside the RPC, and show a recovery link after an unconfirmed setup reminder. The amended migration and review regression tests passed on isolated Supabase with synthetic legacy records. The owner-approved production migration `20261129215119` was applied on 2026-11-30. All 12 versions aligned and no migrations remained pending. Before-and-after comparisons matched existing application data and the 11 prior ledger rows. Six eligible reminders received distinct occurrence IDs with their saved dates as original due dates. The #18 app remains in draft review. The owner passed core watering and reminder QA. Final review added the interval field shortcut and Calendar recovery feedback. A preview sync failed while opening a stored Calendar token, before any Google request. The connection had a prior successful event sync. Access to the Vercel key values was unavailable, so live Calendar QA remains pending a production retest or preview configuration correction.

**Separate release gate:** [Issue #13](https://github.com/Jaksa576/plant-care-app/issues/13) remains open for production photo QA. [PR #14](https://github.com/Jaksa576/plant-care-app/pull/14) and [PR #16](https://github.com/Jaksa576/plant-care-app/pull/16) are merged to main.

## Completed Work

- Patched Add Plant photo-first setup to offer explicit JPG/PNG `Choose from library` and `Take a photo` choices while preserving one selected photo, one preview, optional pre-save identification, and final primary-photo save behavior.
- Patched plant profile photo replace to offer the same explicit library/camera choices without submitting two same-name file inputs.
- Kept the user-facing photo max at 12 MB and raised the Next server action/proxy body limit to 16 MB for multipart overhead.
- Hardened profile and Add Plant identification so storage/download/provider surprises return calm inline errors instead of hard page failures, with safe diagnostics only.
- Hardened the Pl@ntNet boundary around multipart construction, provider fetch, JSON parsing, response shape, and PNG/JPG filename selection.
- Added app-owned `care_profiles` and `care_profile_aliases` reference tables with RLS read policies for authenticated users.
- Added care profile levels: `species`, `genus`, `care_group`, and `fallback`.
- Added care profile normalization, alias lookup, ambiguity-safe matching helpers, typed fixtures, seed validation, seed SQL generation, and `supabase/seed_care_profiles.sql`.
- Expanded coverage through Waves 1, 2, and 3 to 56 profiles and 146 aliases, with intentional ambiguity warnings for unsafe common-name collisions.
- Expanded the internal care profile library to 111 profiles and 344 aliases, adding practical common houseplant coverage across aroids, hoyas, peperomias, succulents, ferns, palms, upright foliage, flowering plants, and conservative special-medium carnivorous plants.
- Regenerated `supabase/seed_care_profiles.sql` from `src/lib/care-profiles/fixtures.ts`.
- Expanded gap-first coverage to 123 profiles and 407 aliases.
- Added spider plant aliases to the existing `Chlorophytum comosum` profile, including airplane plant, ribbon plant, spider ivy, variegated spider plant, Bonnie spider plant, and common cultivar names.
- Strengthened orchid matching by keeping Phalaenopsis as the beginner/default orchid profile, adding grocery/supermarket orchid aliases, and adding conservative special-medium starters for Dendrobium, Oncidium, Cattleya, Paphiopedilum, and Cymbidium.
- Strengthened corn plant coverage on the existing `Dracaena fragrans` profile with cornstalk dracaena, mass cane, cane plant, happy plant, and Massangeana aliases plus more cautious cane/root sogginess guidance.
- Added missing common profiles for money tree, lucky bamboo, Norfolk Island pine, Triostar stromanthe, Ctenanthe, Ming aralia, and false aralia.
- Patched three failed QA care-profile cases: spider plant / `Chlorophytum capense`, moth orchid / `Phalaenopsis x singuliflora`, and corn plant / `Dracaena fragrans`.
- Added exact scientific aliases for `Chlorophytum capense`, `Phalaenopsis × singuliflora`, `Phalaenopsis x singuliflora`, and `Phalaenopsis singuliflora`.
- Hardened scientific-name matching by deriving safe normalized candidates for full scientific names, hybrid-marker-cleaned names, and genus/species binomials before falling back to genus matching; no broad fuzzy lookup or common-name similarity matching was added.
- Final care profile coverage is 123 profiles and 411 aliases.
- Diagnosed the app/fixture mismatch: local lookup verification used validated fixture data, while the actual app runtime prefers Supabase-backed care profiles whenever database coverage is non-empty.
- Added runtime stale-seed hardening so empty or stale Supabase care-profile coverage logs a diagnostic and falls back to the validated fixture library rather than silently returning no match.
- Added `scripts/verify-care-profile-runtime-matches.mjs` to query configured Supabase care-profile tables, compare DB coverage with fixture coverage, and verify the three QA cases against both direct DB data and the effective runtime source.
- Improved Pl@ntNet identification clarity with percentages, conservative confidence labels, same-common-name grouping, alternate scientific details, and safer retry/manual copy.
- Added reviewed-identity care matching for exact species, synonym, common name, genus, care group, ambiguous, and no-match states.
- Added Add/Edit Plant watering setup suggestions from matched care profiles or basic profile fallback selection before save.
- Applying a suggestion updates only `plants.watering_interval_days` and `plants.watering_guidance`, with overwrite confirmation for existing user-entered watering basics.
- Added optional reminder handoff after applying care basics without auto-creating reminders or changing Google Calendar source-of-truth behavior.
- Preserved manual setup, optional photo/AI/care/reminder paths, private photo handling, route protection, and user-owned data boundaries.
- Merged final pre-merge QA patches for safer identification diagnostics, JPG/PNG photo format clarity, mobile library photo selection, no duplicate profile care setup after Add Plant save, compact calendar status placement, and Add/Edit stepped-form scroll-to-top behavior.

Mobile plant setup + reminders polish patch on `codex/mobile-setup-reminders-polish`:

- Fixed Add Plant keyboard/form-submit continuity so mobile/iPhone-style submit on the first setup step advances through setup instead of creating the plant early.
- Added a compact three-stage setup progress indicator for photo/name, room, and watering while preserving the existing final review-before-save step.
- Simplified Add Plant photo input to two accessible icon choices: `Choose from library` and `Take photo`.
- Auto-fills an empty editable nickname from accepted identification results while preserving user-entered nicknames and separate common/scientific fields.
- Shortened setup and identification copy while keeping conservative, names-only AI language.
- Added a setup reminder on/off choice in the watering step, defaulted from `user_app_preferences.default_new_plant_reminders_enabled` or Google Calendar connection state when no explicit preference exists.
- Added Settings control for the new default reminder preference.
- Creates an app-owned watering reminder during plant creation only when the user leaves setup reminders on; per-plant opt-out remains available.
- Kept Google Calendar as a one-way reflection of saved app reminders; no separate calendar-sync behavior was added.
- Hardened reminder mode UI so after-watering is selectable when a watering interval exists and clearly disabled with fixed-schedule fallback when interval data is missing.
- Added scoped pressed/loading/disabled/success feedback and result scrolling in setup, photo identification, and reminder panels.


Pl@ntNet reliability patch merged in PR #14:

- Hardened the Pl@ntNet adapter into a non-throwing app-owned result contract for success, no-candidates, and typed failures.
- Added bounded, privacy-safe `[plant-identification]` diagnostics with correlation IDs, flow, category, provider project, HTTP status, image MIME/size, result counts, normalized candidate counts, sanitized exception metadata, and structural payload summaries only.
- Covered network failures, non-2xx provider responses, non-JSON bodies, primitive or malformed payloads, missing/non-array/null `results`, malformed candidates/species/common names, invalid scores, duplicate grouping, and grouping exceptions without exposing raw provider payloads or secrets.
- Kept Add Plant and plant-profile identification mapped to calm inline fallback messages while preserving manual setup/editing paths.
- The user-reported wide flower JPEG was not available in this environment, so reproduction could not confirm the exact payload shape; the patch is evidence-backed defensive coverage around the unsafe provider parsing/normalization boundary.

## Operational Deployment Notes

- The reminder-default migration is applied to the configured Supabase project under `20261128231557_mobile_setup_reminder_default`. Read-only verification confirmed the nullable boolean, no forced default, four retained preference rows and enabled RLS. The canonical filename uses this recorded version. See the [migration audit and runbook](supabase-migration-reconciliation.md) for the historical ledger discrepancy and verified production reconciliation.
- The live care-profile tables contain 7 profiles and 16 aliases versus the expected 123 and 411. Track seed reconciliation separately for owner approval.
- The [PR #24 preview for `45fc7d8`](https://vercel.com/jw88/plant-care-app/13pPhF57eZCRh8HCGygeeWBTJbsQ) failed at the existing Nunito Sans import in `src/app/layout.tsx` under Next.js 16.2.4 Turbopack. The [preview for `858172f`](https://vercel.com/jw88/plant-care-app/FVLag7SFia7TXALdBfwLQZP7VE4i) reached Ready with the same app source.
- Run `npm run validate:care-profiles` before changing care profile fixtures or regenerating seed SQL.
- Verify production Add/Edit Plant care suggestion flow after deployment, including matched names, no-match basic profile fallback, no-name basic profile fallback, apply/skip, overwrite confirmation, and manual setup.

## Validation Results

- #26 passed the fresh and legacy database rehearsals, ownership and Storage policy tests, ledger compensation, and future migration check. The [migration baseline](supabase-migration-reconciliation.md) records the comparison, fixture scope, and repeatable commands.

Mobile photo identification patch validation:

- `npm run validate:care-profiles`: passed with intentional `money plant`, `prayer plant`, and `elephant ear` ambiguity warnings.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed via `npm run check` and `.\scripts\validate.ps1`.
- `npm run check`: passed.
- `.\scripts\validate.ps1`: passed.
- No test script was defined at the time of this historical check.
- Targeted source checks confirmed explicit Add Plant/profile `Choose from library` and `Take a photo` controls, `capture="environment"` only on camera inputs, no duplicate same-name file inputs in the patched forms, and 16 MB Next body/proxy limits.

Final merged `main` validation:

- `npm run validate:care-profiles`: passed with intentional `money plant`, `prayer plant`, and `elephant ear` ambiguity warnings.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run check`: passed.
- `.\scripts\validate.ps1`: passed.

Care profile library expansion validation on `codex/care-profile-library-expansion`:

- `npm run validate:care-profiles`: passed with intentional `money plant`, `prayer plant`, `angel wing begonia`, `elephant ear`, and `zebra plant` ambiguity warnings.
- `npm run generate:care-profile-seed`: passed and regenerated `supabase/seed_care_profiles.sql`.
- Second `npm run validate:care-profiles`: passed with the same intentional ambiguity warnings.
- `.\scripts\validate.ps1`: passed, including `npm run typecheck`, `npm run lint`, and `npm run build`.
- No test script was defined at the time of this historical check.

Care profile gap-first patch validation on `codex/care-profile-gap-patch`:

- Baseline `npm run validate:care-profiles`: passed at 111 profiles / 344 aliases with intentional `money plant`, `prayer plant`, `angel wing begonia`, `elephant ear`, and `zebra plant` ambiguity warnings.
- `npm run validate:care-profiles`: passed at 123 profiles / 407 aliases with intentional `money plant`, `prayer plant`, `angel wing begonia`, `elephant ear`, and `zebra plant` ambiguity warnings.
- `npm run generate:care-profile-seed`: passed and regenerated `supabase/seed_care_profiles.sql`.
- Second `npm run validate:care-profiles`: passed with the same intentional ambiguity warnings.
- `.\scripts\validate.ps1`: passed, including `npm run typecheck`, `npm run lint`, and `npm run build`.
- No test script was defined at the time of this historical check.

Care profile QA scientific-name patch validation on `codex/care-profile-qa-scientific-fix`:

- `npm run validate:care-profiles`: passed at 123 profiles / 411 aliases with intentional `money plant`, `prayer plant`, `angel wing begonia`, `elephant ear`, and `zebra plant` ambiguity warnings.
- Targeted local verification passed: spider plant / `Chlorophytum capense` matched `species-chlorophytum-comosum`; moth orchid / `Phalaenopsis × singuliflora` matched `genus-phalaenopsis`; corn plant / `Dracaena fragrans` matched `species-dracaena-fragrans`.
- `npm run generate:care-profile-seed`: passed and regenerated `supabase/seed_care_profiles.sql`.
- Second `npm run validate:care-profiles`: passed with the same intentional ambiguity warnings.
- `.\scripts\validate.ps1`: passed, including `npm run typecheck`, `npm run lint`, and `npm run build`.
- No test script was defined at the time of this historical check.

Care profile runtime DB verification and stale-seed hardening patch on `codex/care-profile-qa-scientific-fix`:

- Confirmed `getCareProfilePreview` previously used Supabase-backed profiles whenever `listCareProfiles` returned any database profiles.
- Confirmed previous targeted verification used the fixture-backed `MINIMAL_CARE_PROFILES` path, not Supabase-backed runtime data.
- `npm run validate:care-profiles`: passed at 123 profiles / 411 aliases with the existing intentional ambiguity warnings.
- `npm run generate:care-profile-seed`: passed and regenerated `supabase/seed_care_profiles.sql`.
- Second `npm run validate:care-profiles`: passed with the same intentional ambiguity warnings.
- `node scripts/verify-care-profile-runtime-matches.mjs`: passed for the effective runtime source. Observed DB coverage was 0 profiles / 0 aliases with no `SUPABASE_SERVICE_ROLE_KEY` configured, so the direct DB match checks returned no match and the effective runtime source was `validated-fixtures`.
- `.\scripts\validate.ps1`: passed, including `npm run typecheck`, `npm run lint`, and `npm run build`.
- No test script was defined at the time of this historical check.
- Fixture coverage remains 123 profiles / 411 aliases.
- The configured QA/preview database still needs `supabase/seed_care_profiles.sql` applied or verified with service-role access so authenticated runtime DB coverage reaches 123 profiles / 411 aliases.

Most recent reviewed branch validation before merge:

- `npm run validate:care-profiles`: passed with intentional `money plant`, `prayer plant`, and `elephant ear` ambiguity warnings.
- `npm run typecheck`: passed.
- `npm run lint`: passed.
- `npm run build`: passed.
- `npm run check`: passed.
- `.\scripts\validate.ps1`: passed.
- `.\scripts\verify-branch-pushed.ps1`: passed on `codex/ai-care-setup-premerge-qa`.

## Manual QA Needed

- Android Pixel / real mobile browser QA remains needed for OS camera/library picker behavior because local Browser plugin automation failed in this Windows sandbox and the protected app requires an authenticated browser session.
- Local dev server smoke check: `http://localhost:3000/login` returned 200 OK, and protected Add Plant route redirected to login when unauthenticated.
- Required real-device checks: Add Plant library photo preview, Add Plant camera photo preview, Identify from photo for both paths, save plant for both paths, existing profile replace from library, existing profile replace from camera, profile identification from each replaced photo, unsupported type, oversized file, provider unavailable/missing config, and missing profile photo.
- Add Plant with matching name shows watering suggestion during watering step.
- Add Plant with no match offers basic plant profile fallback during watering step.
- Add Plant with no common/scientific name offers basic plant profile fallback.
- Edit Plant shows matched/basic profile options during care basics.
- Saving a plant does not show duplicate optional care setup on the profile.
- Profile identification still works when explicitly triggered from plant profile.
- Applying suggestions updates watering interval/guidance only.
- Manual setup still works.
- Reminder handoff remains optional.
- Dashboard next-date uses applied interval.

## Next Recommended Action

Review #18 on a Vercel preview connected to the migrated database. Use an isolated database and synthetic accounts for fault-injection QA. Verify mobile Water now and snooze, a response lost after commit and retried after reload, interval removal and recovery, Add Plant with an unconfirmed reminder save, desktop schedule replacement and timezone confirmation, and a dedicated Google test Calendar if configured. After #18 acceptance, proceed with [#19](https://github.com/Jaksa576/plant-care-app/issues/19). Complete #13 production photo QA independently.

## Issue #13 Production QA

The merged follow-up adds action-level catches, result normalization and client rejection handling with a focused identification test script. Its recorded local validation passed typecheck and the identification tests. The exact crash and provider response remain unverified. Record production results for a normal centered plant, cropped flower, original wide flower if available, arbitrary non-plant JPG, and Add Plant and profile flows. In isolated preview, also force provider and action failures and verify inline handling, state preservation, retry and manual continuation. Keep the issue open pending evidence, including redacted diagnostic correlation if the original failure recurs.
