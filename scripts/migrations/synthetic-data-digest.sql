select md5(jsonb_build_array(
  (select jsonb_agg(to_jsonb(p) order by id) from public.plants p),
  (select jsonb_agg(to_jsonb(r) order by id) from public.plant_rooms r),
  (select jsonb_agg(to_jsonb(e) order by id) from public.watering_events e),
  (select jsonb_agg(to_jsonb(r) order by id) from public.watering_reminders r),
  (select jsonb_agg(to_jsonb(p) order by id) from public.user_app_preferences p),
  (select jsonb_agg(to_jsonb(c) order by id) from public.google_calendar_connections c),
  (select jsonb_agg(to_jsonb(l) order by id) from public.google_calendar_event_links l),
  (select jsonb_agg(to_jsonb(o) order by id) from storage.objects o where bucket_id = 'plant-photos'),
  (select jsonb_agg(to_jsonb(p) order by id) from public.care_profiles p),
  (select jsonb_agg(to_jsonb(a) order by id) from public.care_profile_aliases a)
)::text);
