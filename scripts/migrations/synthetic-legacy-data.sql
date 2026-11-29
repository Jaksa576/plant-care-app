do $$
begin
  if (select count(*) from public.plant_rooms) <> 3 or exists (
    select 1 from public.plants p
    left join public.plant_rooms r on r.id = p.room_id and r.user_id = p.user_id
    where r.id is null or r.name <> case when p.nickname = 'A jade' then 'Office' else 'Kitchen' end
      or r.sort_order <> case when p.nickname = 'A jade' then 2 else 1 end
      or p.location <> case p.nickname when 'A fern' then ' Kitchen ' when 'A pothos' then 'kitchen'
         when 'A jade' then 'Office' else 'Kitchen' end
  ) then
    raise exception 'Legacy room backfill changed owner, canonical name, order or legacy location';
  end if;
end $$;

insert into public.watering_events (plant_id, user_id, watered_at)
select id, user_id, '2026-05-15T23:59:50-07:00'::timestamptz from public.plants;

insert into public.watering_reminders
  (plant_id, user_id, enabled, reminder_mode, next_reminder_date, reminder_time)
select id, user_id, nickname <> 'A pothos',
  case when nickname = 'B orchid' then 'fixed_schedule' else 'after_watering' end,
  case when nickname = 'A pothos' then null else '2026-05-25'::date end,
  case when nickname = 'B orchid' then '09:00'::time else null end
from public.plants;

insert into public.user_app_preferences (user_id, default_new_plant_reminders_enabled)
values ('10000000-0000-4000-8000-000000000001',false),
       ('10000000-0000-4000-8000-000000000002',null);

insert into public.google_calendar_connections (user_id, encrypted_refresh_token, token_iv, token_auth_tag)
select id, 'synthetic ciphertext', 'synthetic iv', 'synthetic tag' from auth.users;

insert into public.google_calendar_event_links (user_id, reminder_id, google_event_id)
select user_id, id, 'synthetic-' || plant_id::text from public.watering_reminders where enabled;

update public.plants set primary_photo_path = user_id::text || '/' || id::text || '/fixture.jpg',
  primary_photo_uploaded_at = '2026-05-12T12:00:00Z'
where nickname in ('A fern','B orchid');
insert into storage.objects (bucket_id, name)
select 'plant-photos', primary_photo_path from public.plants where primary_photo_path is not null;
