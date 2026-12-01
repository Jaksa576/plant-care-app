# Architecture

This document describes implemented technical shape and architectural boundaries. Product direction lives in [Product](product.md). Proposed reminder changes and their approval gates live in the [Smart Watering Reminders campaign plan](campaigns/smart-watering-reminders.md).

## Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase Auth
- Supabase Postgres
- Supabase Storage
- Vercel

## Implemented App Shape

- `/` is a public landing page.
- `/login` provides Supabase email sign-in and sign-up.
- `/app` is the protected signed-in app area. The PWA manifest starts installed app launches at `/app?source=pwa`, so signed-in users open on the dashboard while signed-out users still pass through protected-route middleware to `/login`; ordinary browser visits to `/` remain the public landing page.
- `/app/onboarding` is the protected, skippable setup route for signed-in users who have no plants and have not completed onboarding. It can also be revisited from Settings.
- `/app/plants` is the protected redesigned Plants tab for browsing the full active collection by room.
- `/app/plants/[plantId]` is the protected redesigned plant detail/profile inspector for a single user-owned plant.
- `/app/plants/[plantId]/edit` is the protected plant edit route.
- `/app/settings` is a protected settings route for account and app-level controls, including setup review, room management, reminders, and Google Calendar connect/disconnect/status.
- The signed-in shell includes the Home / Plants / Settings bottom app bar, persistent Add Plant access, and sign-out where appropriate.
- Manual plant create, profile, edit, list, and archive flows are implemented.
- Add Plant is a sequential, skippable photo-first flow with progress through photo and plant name, room, watering basics, and review. Selected initial photos preview immediately, can be used for pre-save identification, and upload only after the owned plant record is created. Manual creation remains available by skipping the photo and identification controls.
- The Plants tab groups active plants by managed room name first, then legacy `location`, then `Unassigned`, and preserves user-owned collection scoping.
- Managed room records are implemented in `plant_rooms`; `plants.room_id` is nullable and legacy `plants.location` is preserved for compatibility.
- Settings room management can list, add, rename, and archive active rooms.
- Add/Edit Plant can assign an owned active managed room, leave the plant Unassigned, add a room inline, and keep a legacy location note for transition compatibility.
- Plant-profile watering state and mark-watered behavior are implemented.
- Plant-profile next watering status uses enabled app-owned reminder dates first, then falls back to watering interval calculations.
- The signed-in dashboard groups active plants by watering status: overdue, due today, upcoming, and recently watered.
- The signed-in Home route presents the redesigned Today surface with Needs water, By room, Recent care, and an optional state-derived Getting Started checklist when setup is incomplete.
- Dashboard urgency uses enabled app-owned reminder dates first, then falls back to watering interval calculations.
- Plant profiles show watering history from watering events.
- Plant profiles present a photo/identity hero, primary Water now action, secondary Snooze/Reminder actions, care basics rows, watering history, photo/identification, app reminder with compact Google Calendar status, edit, and archive surfaces.
- Plant profiles support one optional primary photo per owned plant.
- Dashboard cards show a small plant thumbnail or calm fallback.
- Plant profiles include an optional Pl@ntNet-backed identification helper when a primary photo exists.
- Plant identification uses an app-owned, plain-serializable provider result contract: success, no-candidates, or typed failure. The Pl@ntNet adapter treats provider/network/JSON/shape/candidate edge cases as non-throwing results and logs privacy-safe diagnostics with `[plant-identification]`, a correlation ID, flow, category, status when available, image MIME/size, result counts, and bounded payload structure only. Diagnostic categories are `invalid_input`, `missing_config`, `network_error`, `provider_auth`, `provider_rate_limit`, `provider_payload_too_large`, `provider_invalid_request`, `provider_unavailable`, `provider_non_json`, `provider_unexpected_shape`, `candidate_normalization_failed`, and `client_or_action_unexpected_error`; logs must not include API keys, user photos, user IDs, plant names, filenames, full provider payloads, or raw request URLs.
- Plant profiles include an app-owned watering reminder panel.
- Settings includes reminder default preference control plus Google Calendar connection status, last sync/status metadata where available, connect, and disconnect controls.
- Google Calendar sync is implemented as a one-way reflection of app-owned reminders; setup and disconnect are app-level Settings controls. New-plant setup can create an app-owned reminder when the user leaves reminders on, and connected Google Calendar follows the saved app reminder through the existing sync path.
- First-run onboarding is implemented with per-user completion state. Signed-in users with no plants and no completed onboarding state are routed from Today to onboarding; users with plants are not redirected, and Settings can revisit setup without creating a loop. Onboarding can optionally create initial user-owned rooms, then route to Today, manual Add Plant, or photo-first Add Plant.

## Auth And Session Pattern

- Client components use the browser Supabase helper for sign-in, sign-up, and sign-out.
- Middleware refreshes Supabase auth cookies for auth-sensitive routes before route decisions.
- Server components use the server Supabase helper plus `supabase.auth.getUser()` before rendering user-specific UI.
- Protected routes should keep middleware redirects plus server-side user checks.
- Missing client environment values should degrade to a guided setup state instead of a blank page or crash.

## Ownership And RLS Rules

- User-owned data must derive `user_id` from the authenticated Supabase user on the server.
- Client input must not be trusted for ownership.
- Plant profile fetches and plant mutations filter by the authenticated user's ID on the server.
- Watering event reads and inserts filter by the authenticated user's ID on the server and are backed by RLS policies.
- Plant photo upload, replace, remove, and display first verify the signed-in user's plant ownership on the server.
- Plant photo storage paths include the authenticated user ID and plant ID, and Storage RLS policies check that path against an owned plant.
- AI identification first verifies the signed-in user's ownership of the plant and primary photo before reading Storage or calling the provider.
- Watering reminder reads and mutations filter by the authenticated user's ID on the server and are backed by RLS policies tied to owned plants.
- Google Calendar connection and event-link reads/mutations filter by the authenticated user's ID on the server and are backed by RLS policies.
- User app preference reads and mutations filter by the authenticated user's ID on the server and are backed by RLS policies.
- Plant room reads and mutations filter by the authenticated user's ID on the server and are backed by RLS policies.
- Plant room assignment is enforced in the database: a plant can only reference an active room with the same `user_id`.
- Care profile reference data is app-owned, not user-owned. Authenticated users can read `care_profiles` and `care_profile_aliases`; browser clients do not have insert, update, or delete policies for these tables.
- RLS must stay enabled on user-owned tables.
- App queries and database policies should agree on ownership boundaries.
- Cross-user access checks are required whenever routes, queries, mutations, or schema touch user-owned data.

## Data Model Direction

### Users

- Account identity comes from Supabase Auth.
- Product data is scoped to the signed-in user.

### User App Preferences

Per-user setup state is implemented in `user_app_preferences`:

- `id`
- `user_id`
- optional `onboarding_completed_at`
- optional `setup_checklist_dismissed_at`
- optional `default_new_plant_reminders_enabled`
- optional `watering_timezone`, an IANA timezone confirmed in Settings
- `created_at`
- `updated_at`

Onboarding completion is optional and user-scoped. Existing users with plants are not redirected into onboarding when no preference row exists. Completing or skipping onboarding writes `onboarding_completed_at`; it does not require room setup, plant creation, photo upload, AI identification, reminders, or calendar sync. `default_new_plant_reminders_enabled` stores whether Add Plant should default the setup reminder choice on or off; users can still opt out per plant. If optional room names are submitted during onboarding, the server creates them for the signed-in user before marking onboarding complete; duplicate active room names are skipped.

### Plants

The implemented `plants` model stores:

- `id`
- `user_id`
- `nickname`
- `common_name`
- optional `scientific_name`
- optional `location`
- optional `room_id`
- optional `notes`
- optional `watering_interval_days`
- optional `watering_guidance`
- optional `primary_photo_path`
- optional `primary_photo_uploaded_at`
- optional `archived_at`
- `created_at`
- `updated_at`

Application validation requires `nickname` for Add/Edit Plant. `common_name` and `scientific_name` remain optional editable fields. The existing database check still accepts `nickname` or `common_name` for backward compatibility with older data.

Watering interval and watering guidance are user-entered guidance only. The interval drives app date calculations, but it must not be treated as botanical truth.

Archived plants are soft-hidden from the default collection by filtering `archived_at is null`. Restore UX is not implemented.

`plants.location` remains in place for compatibility. Room migration backfills managed rooms from distinct non-empty legacy location values per user, then assigns matching `plants.room_id` values without clearing or rewriting `plants.location`.

Add/Edit Plant writes nullable `plants.room_id` from a room choice step after server-side ownership verification. The room step lets the user leave a plant Unassigned, choose an existing room, or add a new room without showing all room controls at once. Inline room creation derives `user_id` from the signed-in session and uses the newly created room id for the plant save. `plants.location` is not user-facing in Add/Edit Plant, but existing legacy values are submitted as hidden state so editing does not clear them accidentally. Display and grouping use this precedence during the transition: active managed room name, then non-empty legacy `plants.location`, then `Unassigned`.

### Care Profiles

Internal care profile reference data is implemented in `care_profiles` and `care_profile_aliases`.

`care_profiles` stores app-owned watering starting-point metadata:

- `id`
- `profile_key`
- `profile_level`, constrained to `species`, `genus`, `care_group`, or `fallback`
- `display_name`
- optional `accepted_scientific_name`
- `accepted_common_name`
- optional `taxon_rank`
- default and optional min/max watering check cadence fields
- controlled `dryness_preference`
- concise `watering_guidance`
- optional light, soil/pot/drainage, humidity, seasonal, beginner, and toxicity notes
- `match_confidence`, constrained to `high`, `medium`, or `low`
- `review_status`, constrained to `draft`, `reviewed`, or `needs_review`
- optional source/review metadata
- `created_at`
- `updated_at`

`care_profile_aliases` stores auditable names used for matching:

- `id`
- `care_profile_id`
- `alias`
- `normalized_alias`
- `alias_type`, constrained to `scientific`, `synonym`, `common`, `normalized_common`, `genus`, or `group`
- `priority`
- `created_at`

Aliases are unique per profile, normalized alias, and alias type. The same normalized alias may intentionally appear on multiple profiles so the app can return an ambiguous match instead of choosing an unsafe care profile.

Care profile helpers live in `src/lib/care-profiles`. They normalize names, derive safe scientific-name candidates for hybrid markers and binomial forms, derive genus fallback keys, load profile records with aliases, and match accepted identity in a conservative order: exact scientific name, scientific alias, synonym, common-name alias, genus profile, and explicit care-group alias. Ambiguous aliases return an `ambiguous` result and no plant fields are changed. Scientific-name hardening does not add broad fuzzy lookup, similarity scoring, or fuzzy common-name matching.

Add/Edit Plant can request an optional form-time care profile preview from a server action once reviewed common or scientific names are known. The client sends only the editable names or a selected basic-profile answer to the server action; browser code does not read care profile tables directly. A matched preview can appear in the Watering basics step with profile name, check cadence, optional range, dryness preference, watering guidance, and a home-conditions caveat. Users can explicitly apply the suggestion into the controlled `wateringIntervalDays` and `wateringGuidance` form fields or skip it before saving; no plant record, reminder, or calendar event is created by this preview.

When no form-time name match exists, Add/Edit Plant can offer a basic profile selection that maps to reviewed care-group or fallback profiles on the server. The basic profile flow does not identify the plant; it only returns the same optional watering starting point UI inside the form.

After a user explicitly saves a reviewed identification suggestion from the plant profile, the server attempts a care profile lookup using the saved scientific and common names. That profile identification panel can show matched, ambiguous, or no-match care states as immediate feedback from the explicit identification action. The normal plant profile does not show a persistent duplicate care setup panel after Add Plant save; care setup belongs in Add/Edit Plant watering basics. Matched care suggestions show the profile name, check cadence, optional range, dryness preference, watering guidance, and a home-conditions caveat. Users can explicitly use the suggested care basics, edit first, or skip for now. If the app-owned care profile tables are empty, unavailable, or stale compared with the validated in-app fixture coverage, the server logs a care-profile diagnostic and falls back to the validated fixtures instead of silently disabling suggestions.

Applying a care suggestion updates only `plants.watering_interval_days` and `plants.watering_guidance`. Existing user-entered watering basics are protected by a required confirmation before replacement. Applying care basics does not create reminders, calendar events, or new plant truth outside the editable plant fields.

After care basics are applied, the plant profile may show an optional handoff link to the existing watering reminder panel. If no reminder exists, the handoff invites setup; if a reminder exists, it invites review. The care suggestion action does not create or overwrite reminders, and Google Calendar remains a one-way reflection of saved app reminders.

When no internal care profile matches an accepted identity, the plant profile can offer lightweight fallback watering questions. The fallback form asks for the closest visible watering trait, maps that answer on the server to reviewed care-group or fallback profiles, and returns the same reviewable care suggestion UI. Fallback suggestions do not identify the plant and remain optional; users can keep setup manual.

Wave 1, Wave 2, Wave 3, the follow-up library expansion, the gap-first alias/profile patch, and the QA scientific-name patch seed coverage is represented as typed fixtures in `src/lib/care-profiles/fixtures.ts`. `npm run validate:care-profiles` validates required fields, cadence ranges, duplicate aliases, and intentionally ambiguous aliases. `npm run generate:care-profile-seed` regenerates `supabase/seed_care_profiles.sql` from those fixtures. Current coverage includes 123 profiles and 411 aliases, including common retail aliases, additional species profiles, genus-level fallbacks, orchid starters, and intentional ambiguous aliases for unsafe common-name collisions.

The care profile foundation, Wave 1 seed workflow, and matched care suggestion flow do not call a live care provider in the setup path. Ambiguous and no-match states do not change `plants`.

### Rooms

Managed rooms are implemented in `plant_rooms`:

- `id`
- `user_id`
- `name`
- optional `sort_order`
- optional `archived_at`
- `created_at`
- `updated_at`

Active room names are unique per user using case-insensitive trimmed comparison. Rooms are user-owned and protected by RLS. A database trigger on `plants` prevents cross-user room assignment and prevents assignment to archived rooms.

Renaming a room preserves plant assignments because plants reference the room id. Archiving a room soft-archives the room record with `archived_at` and moves assigned plants to Unassigned by setting `plants.room_id` to null. Plant records and legacy `plants.location` values are preserved.

Rooms can be created from Settings, inline Add Plant, or optional onboarding room setup. All room creation derives `user_id` from the signed-in server session.

### Care Events

Watering events retain their original `watered_at` timestamp. The watering RPC derives `watered_on` from `watered_at` in the confirmed account IANA timezone. For unconfirmed accounts, it uses the date supplied by the app server's legacy local calendar. Older events keep a null recorded date and display from their timestamp in the active calendar context. Confirming or changing a timezone leaves stored due dates, timestamps and recorded local dates intact. The Settings form proposes the device zone and persists it after confirmation.

The dashboard, Plants list and profile derive due and overdue status with the same date-only helpers. The active reminder's effective date drives urgency. Without an active reminder date, the latest recorded watering and the plant's editable interval can supply care guidance. Upcoming and recently watered sections use a seven-day window.

### Reminders

The app keeps one `watering_reminders` row per owner, plant and reminder type. Its stable `id` continues to link Google Calendar. The separate `occurrence_id` and `original_due_date` identify the current occurrence, `next_reminder_date` is its effective date, and `occurrence_completed_at` records resolution when the row has no replacement. `revision` fences stale schedule mutations.

- Recurring (`after_watering`) watering opens the next occurrence from the recorded local date plus the interval. It resolves early, due, overdue and snoozed occurrences. Interval-only edits preserve the open date. Missing intervals hold eligibility and preserve saved dates for review. After watering closes a dated occurrence without an interval, its original due date is retained in the watering transition. Restoring the interval preserves any unresolved schedule. For a closed or undated recurring reminder, the profile offers an editable replacement date and an explicit resume action.
- One-time (`fixed_schedule`) watering preserves the occurrence before its original due date and completes it on or after that date, including during a snooze. Explicitly saving a new date or mode can open another occurrence.
- Snooze adds one or three days to the latest of today, original due date and effective date. It retains the occurrence ID and updates only the effective date. Disable retains the saved date and requires review on re-enable. Archive removes delivery eligibility.
- In-app interval guidance carries no external eligibility. A future scheduled push also requires a confirmed timezone, an effective date reached in that timezone, and the separate device and consent gates planned in later slices.

`record_plant_watering` and `change_watering_reminder` are authenticated security-invoker functions. They derive the owner from `auth.uid()`, keep RLS in force and lock the owned active plant row before reading or updating the reminder. Interval and archive updates share that row lock. One transaction records watering with its local date and applicable transition. An owner-scoped unique request identifier returns the stored event and outcome on retry. Water now keeps the pending identifier and observed occurrence in browser session storage until success, allowing retries across views and reloads in the same tab. In-memory retry remains available when session storage is blocked. A distinct stale watering submission records its own history and leaves a newer occurrence intact. Schedule edits and snoozes reject stale revisions. Calendar calls run after commit and can fail independently.

Migration `20261129215119` extends the reconciled ledger without editing historical SQL. It backfills active dated reminders with a new occurrence ID and copies the current saved date into the original date. It preserves disabled records, timestamps, reminder IDs and times, modes, Calendar links and preference values. No historical timezone or snooze is inferred. Route the new app to a migrated database. Previous app writes bypass the new transition contract, so coordinate the app rollout and production migration with the owner.

Local validation uses two disposable Supabase databases. Push the complete sequence to a fresh one. For the legacy case, push the first 11 migrations, seed [watering-reminder-fixtures.sql](../scripts/migrations/watering-reminder-fixtures.sql) through local Docker `psql`, push the additive migration and pipe [test-watering-reminder-occurrences.sql](../scripts/migrations/test-watering-reminder-occurrences.sql) through the same connection with `ON_ERROR_STOP=1`. Run `node scripts/migrations/test-watering-reminder-concurrency.mjs <container-name>` to verify duplicate and distinct requests using simultaneous authenticated transactions. The repo's `npm test` covers the shared calendar and dashboard calculations.


Add Plant redirects to the saved plant when its requested reminder cannot be confirmed. The profile links to the reminder controls for recovery if a reminder is still missing.

### Calendar Linkage

Google Calendar sync is implemented for active watering reminders as a one-way reflection from Plant Care to Google Calendar. App reminders remain the source of truth. Google Calendar events do not define reminder state, watering state, or care guidance.

Google OAuth routes:

- `/app/integrations/google-calendar/connect`
- `/app/integrations/google-calendar/callback`

OAuth success, cancellation, missing-config, and error statuses redirect back to `/app/settings` because calendar setup is account/app-level behavior.

Server-only Google configuration:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_CALENDAR_REDIRECT_URI`
- `GOOGLE_TOKEN_ENCRYPTION_KEY`

The OAuth scope is `https://www.googleapis.com/auth/calendar.events`. V1 uses the user's primary calendar and stores `calendar_id` as `primary`.

Google refresh tokens are encrypted with AES-256-GCM before storage in `google_calendar_connections`. Tokens, client secret, and refresh token values are never exposed to browser code or stored in browser storage. Provider connection records are scoped to `user_id`.

Reminder-to-event linkage lives in `google_calendar_event_links`:

- `user_id`
- `reminder_id`
- `google_event_id`
- `calendar_id`
- sync status/error/timestamp metadata

The request-time sync path attempts to create or update an all-day Google Calendar event at the effective date of an eligible occurrence. Explicit disable, archive and occurrence completion can remove the owned linked event. It has no durable retry or connect-time reconciliation. The manifest and icons support installed launch, and the app has no service worker or scheduled push delivery. The event title uses `Water [plant label]`, and the description says it was created from Plant Care and that Plant Care remains the source of truth. Recurring Google events, bidirectional sync, Outlook sync, and non-watering calendar events are not implemented.

If Google sync fails, the Plant Care reminder remains saved and authoritative. Disconnecting Google preserves app reminders, stops future sync, and attempts to delete known app-managed Google Calendar events. If provider cleanup fails, the app still attempts local disconnect and may report that events need manual cleanup.

The plant reminder panel links to Settings and indicates when Google Calendar sync needs attention. Settings offers an in-place OAuth reconnect for an unreadable token. Reconnecting with the same Google account updates the existing connection and keeps linked reminders. For a preview backed by production data, verify the preview uses a key compatible with the production connection before changing credentials. The recurring reminder controls link directly to the existing watering interval field in Edit Plant.

### Photos And AI

Plant photos use a private Supabase Storage bucket named `plant-photos`. V1 supports one primary photo per plant by storing a durable object path on `plants.primary_photo_path`; `primary_photo_uploaded_at` records when the current reference was saved. User-facing photo validation allows JPG/PNG images under 12 MB; the Next server action/proxy body limit keeps a 16 MB buffer for multipart overhead.

Photo object paths use `{user_id}/{plant_id}/primary-{uuid}.{extension}`. Storage policies allow select, insert, update, and delete only when the first path segment matches `auth.uid()` and the second path segment maps to a plant owned by that user. Inserts and updates require the plant to be active. Server actions still verify plant ownership before upload, replace, or remove.

The bucket is private. Server-rendered app surfaces create short-lived signed URLs for display on plant profiles and dashboard cards. Missing or unavailable photos fall back to calm local UI; photos are optional and user-owned. Plant profile photo replace offers explicit JPG/PNG library and camera choices, uses camera capture where the browser supports it, and submits only the selected file as the primary photo.

Photo-first Add Plant does not use public storage or staged photo records. The user may choose a JPG/PNG library photo or take a new JPG/PNG photo where the OS offers it before save and sees an immediate browser-local preview. WebP is intentionally not advertised or accepted because the Pl@ntNet identification provider accepts JPG/PNG input. The same selected file can be sent to Pl@ntNet for optional pre-save identification and is reattached to the final plant save, avoiding a second upload. The server first creates an owned plant record, then uploads the optional photo to the existing owner-scoped `{user_id}/{plant_id}/...` private Storage path and stores it as the primary photo. If the optional photo upload fails, the plant remains saved and the user can add the photo from the plant profile. Abandoning Add Plant before save leaves no staged object to clean up.

When a new plant is saved with reviewed common or scientific names, Add Plant redirects to the owned plant profile with an optional care review state only when still useful. The Add Plant Watering basics step can already show and apply a matched internal care profile before save, so users do not have to wait for the profile page to see a recommended starting cadence. This care step is optional: plant creation does not require AI, care suggestions, reminders, or successful photo upload.

AI-assisted identification uses Pl@ntNet for optional plant name suggestions. Required server-only environment:

- `PLANTNET_API_KEY`
- optional `PLANTNET_PROJECT`, defaulting to `all`

The provider boundary lives in `src/lib/plant-identification/plantnet.ts`. Server actions verify plant ownership, download the owned private photo bytes from Supabase Storage, and send those bytes to `POST /v2/identify/{project}` as multipart form data with `images` and `organs=auto`. The app does not expose the API key to browser code and does not send Pl@ntNet public or signed Supabase URLs. Identification failures return safe, more specific messages for missing config, invalid/empty images, storage download failures, provider response failures, and provider request failures where possible. Server-side diagnostics log failure category, flow, status, file type/size, or storage/provider error text without logging provider secrets or raw image bytes.

Add Plant also supports optional pre-save Pl@ntNet identification from the selected initial photo. That flow verifies a signed-in user, validates the submitted JPG/PNG image, sends the transient file bytes to Pl@ntNet server-side, and returns only normalized candidate names to the client. It does not upload a staged object, create a draft plant, persist raw provider responses, or expose provider credentials. A user must choose a suggestion before common/scientific name fields are filled, and those fields remain editable before final plant save. On mobile, successful identification smooth-scrolls/focuses the result region, accepted names smooth-scroll/focus the editable names region, and applied care basics smooth-scroll/focus the editable watering interval/guidance region without trapping keyboard focus. Accepted or manually entered reviewed names can trigger optional internal care profile matching before save.

Pl@ntNet responses are normalized into transient candidates with:

- provider
- scientific name
- optional common name
- confidence score
- conservative confidence label: `strong`, `possible`, or `low`
- grouped alternate scientific names when candidates share a normalized common name

The UI displays up to three names-only suggestions with match percentages, labels of `Strong match`, `Possible match`, or `Low-confidence match`, and the note `Plant suggestions powered by Pl@ntNet.` Similar candidates with the same normalized common name are grouped under the highest-scoring scientific name with compact alternate scientific details. Raw provider responses are not persisted by default. Unreviewed suggestions are not plant truth. A user must review and save a candidate before accepted common/scientific names update the existing editable `plants` fields. Care basics, watering intervals, diagnosis, disease, pest, toxicity, and treatment suggestions remain excluded from this identification flow.

## Integration Boundaries

- Calendar sync follows the in-app reminder model; it does not define the core data model.
- AI suggestions are assistive and editable.
- Health diagnosis is a later phase and should not influence v1 data shape unless explicitly scoped.
- Avoid premature generalization into an encyclopedia, generic task engine, or automation platform.

## Implementation Guidance

- Prefer additive, migration-safe schema changes. Use unique migration versions and run the migration guard in `npm test`. The [Supabase migration baseline](supabase-migration-reconciliation.md) defines the fresh install sequence and the approved-review path for adopting the existing schema.
- Keep slices small and reviewable.
- Keep auth/session concerns separate from plant-domain changes where practical.
- Preserve route protection and RLS together.
- Keep mobile-first watering workflows fast and clear as product complexity grows.
- UI redesign foundation uses CSS custom properties for warm natural palette roles, Nunito Sans through `next/font/local`, and local inline SVG icon primitives rather than adding an icon dependency.
- [The bundled Nunito Sans WOFF2](../src/app/fonts/nunito-sans.woff2) comes from the [Nunito Sans project at `058bd7a`](https://github.com/googlefonts/NunitoSans/tree/058bd7a2f33d6ad5ef1df985b3db403622016a8c), the same source revision listed by Google Fonts. FontTools 4.62.1 pins `YTLC=500`, `opsz=12`, and `wdth=100` to match the previous Google Fonts build, retains the weight axis and full glyph coverage, and encodes the result as WOFF2. The [SIL Open Font License 1.1 and copyright notice](../src/app/fonts/OFL-NunitoSans.txt) are bundled alongside it. The root layout still exposes `--font-body` at weights 400, 500, 600, and 700 with `swap`, a metric-adjusted Arial fallback, and the existing CSS `sans-serif` fallback. Builds read the font from the repository.
