import { readFileSync } from "node:fs";

const migration = new URL(
  "../../supabase/migrations/20260518000000_slice_ai_care_setup_1_care_profiles.sql",
  import.meta.url,
);
const sql = readFileSync(migration, "utf8");
const profiles = sql.match(/insert into public\.care_profiles \(([\s\S]*?)\)\s*values([\s\S]*?)\s*on conflict/i);
const aliases = sql.match(/with alias_seed\(([\s\S]*?)\) as \(\s*values([\s\S]*?)\n\)\s*insert/i);
if (!profiles || !aliases) throw new Error("Historical care seed format changed");
const profileColumns = profiles[1].split(",").map((column) => `p.${column.trim()}`).join(", ");

process.stdout.write(`
with expected_profiles(${profiles[1]}) as (values ${profiles[2]}),
expected_aliases(${aliases[1]}) as (values ${aliases[2]})
select jsonb_build_object(
  'plant_count', (select count(*) from public.plants),
  'room_count', (select count(*) from public.plant_rooms),
  'event_count', (select count(*) from public.watering_events),
  'reminder_count', (select count(*) from public.watering_reminders),
  'preference_count', (select count(*) from public.user_app_preferences),
  'calendar_connection_count', (select count(*) from public.google_calendar_connections),
  'calendar_link_count', (select count(*) from public.google_calendar_event_links),
  'photo_count', (select count(*) from storage.objects where bucket_id = 'plant-photos'),
  'profile_count', (select count(*) from public.care_profiles),
  'alias_count', (select count(*) from public.care_profile_aliases),
  'legacy_locations', (
    select count(*) from public.plants where nullif(btrim(location), '') is not null
  ),
  'legacy_locations_without_matching_assignment', (
    select count(*) from public.plants p
    where nullif(btrim(p.location), '') is not null
      and not exists (
        select 1 from public.plant_rooms r
        where r.id = p.room_id and r.user_id = p.user_id and r.archived_at is null
          and lower(btrim(r.name)) = lower(btrim(p.location))
      )
  ),
  'invalid_room_assignments', (
    select count(*) from public.plants p join public.plant_rooms r on r.id = p.room_id
    where p.user_id <> r.user_id or r.archived_at is not null
  ),
  'missing_or_different_starter_profiles', (
    select count(*) from (select * from expected_profiles
      except select ${profileColumns} from public.care_profiles p) different
  ),
  'missing_or_different_starter_aliases', (
    select count(*) from (select * from expected_aliases
      except select p.profile_key, a.alias, a.normalized_alias, a.alias_type, a.priority
        from public.care_profile_aliases a join public.care_profiles p on p.id = a.care_profile_id) different
  )
);
`);
