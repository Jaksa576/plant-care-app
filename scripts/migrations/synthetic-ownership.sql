begin;
-- The Storage API sets this flag for its managed delete guard. RLS still applies.
set local storage.allow_delete_query = 'true';
select set_config('rehearsal.other_room', room_id::text, true) from public.plants
where id = '20000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
declare
  own_plant uuid := '20000000-0000-4000-8000-000000000001';
  other_plant uuid := '20000000-0000-4000-8000-000000000003';
  other_user uuid := '10000000-0000-4000-8000-000000000002';
  own_photo text := auth.uid()::text || '/' || own_plant::text || '/check.jpg';
  other_photo text := other_user::text || '/' || other_plant::text || '/fixture.jpg';
  own_room uuid;
  affected integer;
begin
  if (select count(*) from public.plants) <> 3
     or (select count(*) from public.watering_events) <> 3
     or (select count(*) from public.watering_reminders) <> 3
     or (select count(*) from public.plant_rooms) <> 2
     or (select count(*) from public.user_app_preferences) <> 1
     or (select count(*) from public.google_calendar_connections) <> 1
     or (select count(*) from public.google_calendar_event_links) <> 2
     or (select count(*) from storage.objects where bucket_id = 'plant-photos') <> 1
     or (select count(*) from public.care_profiles) <> 7
     or (select count(*) from public.care_profile_aliases) <> 16 then
    raise exception 'RLS owner read counts do not match fixtures';
  end if;

  update public.plants set notes = 'owner update' where id = own_plant;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner cannot update plant'; end if;
  update public.plants set notes = 'cross-user update' where id = other_plant;
  if found then raise exception 'Cross-user plant update succeeded'; end if;

  insert into public.watering_events (plant_id, user_id) values (own_plant,auth.uid());
  begin
    insert into public.watering_events (plant_id, user_id) values (other_plant,auth.uid());
    raise exception 'Cross-user watering insert succeeded';
  exception when insufficient_privilege then null;
  end;

  update public.watering_reminders set next_reminder_date = '2026-06-01' where plant_id = own_plant;
  if not found then raise exception 'Owner cannot update reminder'; end if;
  begin
    update public.watering_reminders set reminder_mode = 'bad-mode' where plant_id = own_plant;
    raise exception 'Invalid reminder mode accepted';
  exception when check_violation then null;
  end;
  begin
    insert into public.watering_reminders (plant_id, user_id) values (own_plant,auth.uid());
    raise exception 'Duplicate reminder accepted';
  exception when unique_violation then null;
  end;

  insert into storage.objects (bucket_id,name) values ('plant-photos',own_photo);
  update storage.objects set metadata = '{"check":true}' where bucket_id = 'plant-photos' and name = own_photo;
  if not found then raise exception 'Owner cannot replace photo'; end if;
  update storage.objects set metadata = '{}' where bucket_id = 'plant-photos' and name = other_photo;
  if found then raise exception 'Cross-user photo update succeeded'; end if;
  delete from storage.objects where bucket_id = 'plant-photos' and name = other_photo;
  if found then raise exception 'Cross-user photo delete succeeded'; end if;
  begin
    insert into storage.objects (bucket_id,name)
    values ('plant-photos',auth.uid()::text || '/' || other_plant::text || '/check.jpg');
    raise exception 'Cross-user photo upload succeeded';
  exception when insufficient_privilege then null;
  end;
  delete from storage.objects where bucket_id = 'plant-photos' and name = own_photo;
  if not found then raise exception 'Owner cannot remove photo'; end if;

  select room_id into strict own_room from public.plants where id = own_plant;
  begin
    perform public.archive_plant_room(current_setting('rehearsal.other_room')::uuid);
    raise exception 'Archive accepted an inaccessible room';
  exception when no_data_found then null;
  end;
  perform public.archive_plant_room(own_room);
  if (select room_id from public.plants where id = own_plant) is not null then
    raise exception 'Archive did not clear the owned plant room';
  end if;
end $$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  if (select count(*) from public.plants) <> 1
     or (select count(*) from public.watering_events) <> 1
     or (select count(*) from public.watering_reminders) <> 1
     or (select count(*) from public.google_calendar_event_links) <> 1
     or (select count(*) from storage.objects where bucket_id = 'plant-photos') <> 1 then
    raise exception 'Second owner cannot see their own fixtures exclusively';
  end if;
end $$;
rollback;
