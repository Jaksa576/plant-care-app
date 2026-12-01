insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');

insert into public.plants (id, user_id, nickname, watering_interval_days, archived_at) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Recurring', 7, null),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Opted out', 5, null),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'One-time', 14, null),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Needs interval', null, null),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'Archived', 5, '2026-05-27');

insert into public.watering_events (plant_id, user_id, watered_at)
select id, user_id, '2026-05-15T23:59:50-07:00' from public.plants;

insert into public.watering_reminders
  (id, plant_id, user_id, enabled, reminder_mode, next_reminder_date, reminder_time)
select id, id, user_id, nickname <> 'Opted out',
  case when nickname = 'One-time' then 'fixed_schedule' else 'after_watering' end,
  '2026-05-25'::date, '09:00'::time from public.plants;

insert into public.user_app_preferences (user_id, default_new_plant_reminders_enabled)
values ('10000000-0000-4000-8000-000000000001', false),
       ('10000000-0000-4000-8000-000000000002', null);

insert into public.google_calendar_event_links (user_id, reminder_id, google_event_id)
select user_id, id, 'synthetic-' || plant_id::text from public.watering_reminders where enabled;
