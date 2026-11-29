# Roadmap

This document tracks product sequencing and slice status. Stable product direction lives in [Product](product.md).

## Status Legend

- **implemented**: present in the repo and intended to work now.
- **active**: the current implementation slice or immediate planning target.
- **planned**: agreed and sequenced, but not built yet.
- **deferred**: intentionally postponed until a later phase.
- **out of scope for v1**: not part of the first usable version.

## Current Implementation State

### Implemented

- Next.js + TypeScript + Tailwind scaffold.
- Public landing page at `/`.
- Supabase email auth at `/login`.
- Protected `/app` route and signed-in shell.
- Protected `/app/plants` redesigned collection tab and `/app/settings` utility route stub.
- Sign-out flow.
- Supabase environment handling.
- Browser and server Supabase helpers.
- Middleware-based Supabase session refresh.
- User-owned plant collection with manual add, edit, and archive flows.
- Persisted `plants` table with RLS ownership policies and soft archive support.
- Dedicated protected plant detail/profile view for user-owned plant records.
- Plant-level watering state and mark-watered behavior backed by durable watering events.
- Watering dashboard basics with overdue, due today, upcoming, and recently watered sections.
- Plant-level watering history timeline.
- Primary plant photo upload with private Supabase Storage, profile display, dashboard thumbnails, replace/remove actions, and calm no-photo fallbacks.
- AI-assisted plant identification with Pl@ntNet, transient names-only suggestions, user review/edit/reject flow, and accepted updates to normal plant fields.
- App-owned watering reminders with watering-only reminder records, enabled/disabled state, date-first next reminder, profile panel, owner-scoped RLS, and mark-watered date updates when an interval exists.
- Google Calendar sync with server-side OAuth, encrypted refresh-token storage, primary-calendar event creation/update, app-owned reminder linkage, disconnect cleanup, and one-way app-to-calendar behavior.
- Reminder flexibility with after-watering mode, fixed schedule mode, snooze controls, reminder-aware dashboard urgency, plain-language next reminder previews, and calendar sync updates from app reminder changes.
- UI redesign shell foundation with warm design tokens, Nunito Sans font loading, local SVG icon primitives, persistent Add Plant access, and Home / Plants / Settings bottom app bar.
- UI redesign Home / Today surface with Needs water, By room, Recent care, icon-led Water, and secondary Snooze where app reminder state supports it.
- UI redesign Plants tab with full active collection browsing, room chapters, Unassigned grouping, Add Plant access, plant detail links, and reminder-aware watering status labels.
- UI redesign Plant Detail inspector with large photo/fallback, identity/status, Water now, Snooze, Reminder, care basics rows, care history, photo/identification, reminder, Google Calendar, edit, and archive access.
- UI redesign Add/Edit Plant form polish with grouped identity, room, watering guidance, notes, photo-after-save affordance, and softened review step.
- UI redesign supporting feature polish for reminders, Google Calendar sync, photo upload, identification helper, loading states, tap targets, and conservative AI/calendar copy.
- Skippable first-run onboarding shell with per-user completion state and a Settings revisit entry point.
- User-owned room data model with nullable plant room assignments and safe legacy location backfill.
- Settings room management with list, add, rename, and safe archive behavior.
- Room dropdown in Add/Edit Plant with Unassigned, inline Add room, legacy location fallback, and room-aware Home/Plants grouping.
- Settings-managed Google Calendar integration with connect/disconnect/status controls and lightweight plant-detail calendar status.
- Photo-first Add Plant foundation with optional pre-save photo selection, post-create owner-scoped upload, and preserved manual entry path.
- Pre-save Pl@ntNet identification from the selected Add Plant photo with transient names-only suggestions, uncertainty labels, explicit user review, and no AI care guidance.
- Onboarding room/photo integration polish with optional room collection, manual/photo-first Add Plant routing, Settings setup checklist, and calm empty-state entry points.
- Pre-merge campaign QA patch with deterministic room migration ordering, required plant nicknames, mobile-friendlier photo limit/body size, immediate photo preview, one-photo identify/save persistence, clearer Add Plant review copy, and Today-centered setup checklist.
- Onboarding, Rooms, Settings, and Photo-First Add Plant Foundation campaign merged to `main`.
- AI Care Setup Slice 0 campaign source-of-truth alignment.
- AI Care Setup Slice 1 care profile data foundation with app-owned `care_profiles`, `care_profile_aliases`, minimal seed data, and ambiguity-safe lookup helpers.
- AI Care Setup Slice 2 seed workflow and Coverage Wave 1 with validated typed fixtures, generated Supabase seed SQL, 29 practical profiles, 60 aliases, and duplicate/ambiguous alias detection.
- AI Care Setup Slice 3 identification confidence and grouped recommendations with Pl@ntNet percentages, conservative labels, same-common-name grouping, alternate scientific details, and clearer retry/manual copy.
- AI Care Setup Slice 4 care profile matching after reviewed identity save with exact/synonym/common/genus/ambiguous/no-match preview states.
- AI Care Setup Slice 5 reviewable watering starting point UI with explicit apply/edit/skip actions, overwrite confirmation for existing watering basics, and updates limited to editable plant watering fields.
- AI Care Setup Slice 6 fallback watering setup questions for no-match identity cases, mapped to reviewed care-group or conservative fallback profiles.
- AI Care Setup Slice 7 optional reminder handoff after applying care basics, using the existing app-owned reminder panel without auto-creating reminders.
- AI Care Setup Slice 8 Add Plant/photo-first integration that carries reviewed names into care profile review without making AI, care suggestions, reminders, or photo upload required. The latest pre-merge UX patch moves normal Add Plant care review into the Watering basics step before save.
- AI Care Setup Slice 9 Coverage Wave 2 expansion with 41 profiles, 101 aliases, additional common retail plants, messy aliases, genus fallbacks, and validated ambiguous aliases.
- AI Care Setup Slice 10 Coverage Wave 3 expansion and QA hardening with 56 profiles, 146 aliases, additional common retail coverage, and campaign docs finalized for manual QA.
- Internal care profile library follow-up expansion with 111 profiles, 344 aliases, broader practical houseplant coverage, regenerated seed SQL, and validated intentional ambiguity warnings.
- Internal care profile gap-first patch with 123 profiles, 407 aliases, stronger spider plant aliases, broader orchid starters, explicit corn plant/mass cane coverage, additional common-name profiles, regenerated seed SQL, and validated intentional ambiguity warnings.
- Internal care profile QA scientific-name patch with 123 profiles, 411 aliases, exact aliases for Chlorophytum capense and Phalaenopsis singuliflora variants, conservative scientific-name candidate matching, regenerated seed SQL, and targeted verification for spider plant, moth orchid, and corn plant misses.
- AI Care Setup pre-merge QA patch for safer identification diagnostics/messages, mobile library photo selection, care suggestion discoverability for named plants without watering basics, empty care-profile-table fixture fallback, and compact calendar status inside the watering reminder panel.
- AI Care Setup follow-up pre-merge QA patch for intentional JPG/PNG-only photo support and pre-save Add Plant watering recommendations from reviewed common/scientific names.
- AI Care Setup second follow-up pre-merge UX patch moving care recommendations into Add/Edit Plant watering basics, adding basic profile fallback selection before save, and removing the normal post-save duplicate care setup panel.
- AI Care Setup final pre-merge UX patch for Add/Edit Plant step navigation that scrolls back to the form header on step changes.
- Internal care profile database with `care_profiles`, `care_profile_aliases`, species/genus/care-group/fallback levels, ambiguity-safe lookup, validated seed fixtures, generated seed SQL, and 123 reviewed practical profiles with 411 aliases.
- Care profile matching by exact species, synonym, common-name alias, genus, explicit care group, and conservative fallback/basic profile selection.
- Add/Edit Plant watering starting point suggestions that apply only editable `plants.watering_interval_days` and `plants.watering_guidance` after user review.
- Clearer Pl@ntNet confidence and grouping with match percentages, conservative labels, grouped same-common-name recommendations, compact alternate scientific details, and safer low-confidence/manual copy.
- AI Care Setup campaign merged to `main`.

### Active

- Smart Watering Reminders & Mobile Notifications Slice 0 ([#17](https://github.com/Jaksa576/plant-care-app/issues/17)) merged the owner-approved product decisions in [PR #24](https://github.com/Jaksa576/plant-care-app/pull/24).

### Planned

- The Nunito Sans fix passed the Vercel check and merged in [PR #25](https://github.com/Jaksa576/plant-care-app/pull/25).
- [Supabase migration reconciliation (#26)](https://github.com/Jaksa576/plant-care-app/issues/26) has a rehearsed [migration baseline](supabase-migration-reconciliation.md). PR #27 merged the baseline, PR #28 recorded all 11 aligned production versions, and #26 is closed. The migration prerequisite for the [completion-based reminder engine (#18)](https://github.com/Jaksa576/plant-care-app/issues/18) is satisfied. The campaign tracks Calendar reconciliation, Web Push, settings and staged release.
- [Issue #13](https://github.com/Jaksa576/plant-care-app/issues/13) production identification QA remains an independent release gate after merged PRs #14 and #16.

### Deferred

- Outlook Calendar sync.
- Plant health support and issue suggestions.
- Richer plant knowledge beyond watering-first v1.
- Adaptive watering adjustments and seasonal automation.

## Campaigns

Merged campaign:

- [Onboarding, Rooms, Settings, and Photo-First Add Plant](campaigns/archived/onboarding-rooms-settings-photo-first-ai.md)
- [AI Care Setup](campaigns/archived/ai-care-setup.md)

Completed campaigns:

- [UI Redesign UX Overhaul Campaign](campaigns/archived/ui-redesign-ux-overhaul.md)
- [Plant Profile + Watering Foundation Campaign](campaigns/archived/plant-profile-watering-foundation.md)
- [Photo Identification + Reminder Sync Campaign](campaigns/archived/photo-identification-reminder-sync.md)

Active campaign:

- [Smart Watering Reminders & Mobile Notifications](campaigns/smart-watering-reminders.md)

## Phase 0: Foundation

**Status:** implemented.

**Goal:** Establish the initial repo, docs, Next.js app shell, TypeScript, Tailwind, placeholder pages, and Supabase-ready helper structure.

**Slice:** Slice 0.1: App Scaffold And Docs.

**Non-goals:** Real auth, persistent product data, watering workflow, photos, AI, reminders, and calendar sync.

## Phase 1: Auth And Signed-In Shell

**Status:** implemented.

**Goal:** Make the app usable as a real signed-in product shell.

**Slice:** Slice 1.1: Real Auth + Protected App Shell.

**Scope completed:** Supabase email sign-up/sign-in, sign-out, protected `/app`, signed-out redirects, middleware session refresh, and minimal signed-in shell.

**Non-goals:** Plant CRUD, image upload, AI identification, watering workflow, reminders, and calendar sync.

## Phase 2: Core Plant Records And Plant Profiles

**Status:** implemented.

**Goal:** Let a signed-in user create, manage, and review plant records without AI dependency.

**Why it matters:** User-owned plant records must be trustworthy before watering state, photos, AI, or reminders attach to them.

### Slice 2.1: Manual Plant CRUD

**Status:** implemented.

**Scope completed:** Manual create/edit/archive flows, protected collection view, empty collection state, persisted `plants` table, RLS ownership policies, and soft archive support.

**Non-goals:** Photos, AI identification, watering events, next watering calculations, reminders, dashboard due logic, and calendar sync.

### Slice 2.2: Plant Detail/Profile View

**Status:** implemented.

**Scope completed:** Dedicated protected plant detail/profile page, collection-to-profile navigation, clear display of existing plant fields, coherent edit/archive paths, missing-field presentation, and mobile-friendly presentation.

**Non-goals:** Photo upload, AI identification, watering tasks, last watered state, next watering calculations, reminders, dashboard due logic, and calendar sync.

**Acceptance criteria:** A signed-in user can open a dedicated plant detail/profile view from the collection; the view presents existing plant fields clearly on mobile; edit and archive behavior remains coherent; user ownership remains protected.

## Phase 3: Watering Workflow And Dashboard

**Status:** implemented.

**Goal:** Make the app genuinely useful for keeping plants alive.

### Slice 3.1: Watering State And Actions

**Status:** implemented.

**Scope completed:** Durable watering events, plant-profile watering state, last-watered display, derived next-watering display, mark-watered action, early watering support, and missing interval handling.

**Non-goals:** Dashboard grouping, full care history timeline, reminders, calendar sync, AI recommendations, and non-watering task types.

### Slice 3.2: Watering Dashboard Basics

**Status:** implemented.

**Scope completed:** Dashboard sections for overdue, due today, upcoming, and recently watered plants; empty states; mobile-first cards; profile links; and mark-watered access for actionable sections.

**Non-goals:** Calendar sync, notification delivery, AI-generated scheduling, and generalized task management.

### Slice 3.3: Watering Care History Timeline

**Status:** implemented.

**Scope completed:** Plant-level watering history display from durable watering events, newest-first ordering, empty history state, and consistency with mark-watered/dashboard state.

**Non-goals:** Treatment history, repotting history, diagnosis records, analytics, streaks, and broad activity feeds.

## Phase 4: Photo Support And AI-Assisted Identification

**Status:** implemented.

**Goal:** Make plant setup more visual and convenient after the manual plant/watering loop is useful.

### Slice 4.1: Plant Photo Upload

**Status:** implemented.

**Scope completed:** Upload or capture plant image where supported by the browser/device, store one primary photo in private Supabase Storage, keep a durable plant photo reference, display photos on plant profile and dashboard cards, provide calm no-photo fallbacks, and support replace/remove actions with ownership checks.

### Slice 4.2: AI-Assisted Plant Identification

**Status:** implemented.

**Scope completed:** Submit an owned primary plant photo to Pl@ntNet from a deliberate profile action, show up to three uncertainty-labeled names-only suggestions, allow review/edit/reject/manual override, and save only accepted common/scientific names into normal editable plant fields.

**Guardrail:** AI supports setup but does not become authoritative plant truth.

## Phase 5: Reminders And Google Calendar Sync

**Status:** implemented.

**Goal:** Help users remember watering outside the app without letting calendar sync define the core model.

### Slice 5.1: Internal Reminder Model

**Status:** implemented.

**Scope completed:** App-owned watering reminder state tied to signed-in user and owned plant, watering-only type constraint, enabled/disabled state, date-first next reminder, plant profile panel, owner-scoped RLS policies, and mark-watered updates when an interval exists.

### Slice 5.2: Google Calendar Sync

**Status:** implemented.

**Scope completed:** Google Calendar connect/callback routes, server-only OAuth token exchange, encrypted refresh-token storage, primary calendar event create/update, reminder-to-event linkage, compact sync status panel, disconnect cleanup, and sync failure behavior that preserves app reminders.

### Slice 5.3: Reminder Flexibility

**Status:** implemented.

**Scope completed:** Plain-language after-watering and fixed schedule modes, snooze by 1 or 3 days, watered-early behavior that resets after-watering reminders but leaves fixed schedule reminders unchanged, dashboard grouping that uses enabled reminder dates before interval fallback, next reminder preview copy, and Google Calendar sync updates from app reminder changes.

### Outlook Sync

**Status:** deferred.

Outlook support comes after Google Calendar and the in-app reminder model are stable.

## Later Phases

### Phase 6: Plant Health Support

**Status:** deferred.

Health support can help users respond to problems later, but it must not distort watering-first v1 or overclaim diagnosis certainty.

### Phase 7: Richer Plant Knowledge

**Status:** deferred.

Care knowledge may expand later, but it should support action, stay editable, and avoid encyclopedia drift.

### Phase 8: Smarter Automation

**Status:** deferred.

Automation can reduce friction after the app has reliable user behavior and care history. It should not hide important care decisions or let AI control schedules without review.

## Recommended Implementation Order

1. Review the #18 reminder engine on an isolated, migrated preview and schedule the separately approved production migration.
2. After #18 acceptance, implement #19 Calendar reconciliation, followed by campaign slices #20 through #23.
3. Later: health support, richer knowledge, smarter automation, and Outlook sync.

This order keeps future work grounded in the implemented watering-first loop instead of adding unapproved scope.
