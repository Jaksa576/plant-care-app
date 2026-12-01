-- Run after the additive migration on the fixture database. All mutations roll back.
begin;

do $$
begin
  assert (select count(*) from public.watering_events where watered_on is null and
    watered_at = '2026-05-15T23:59:50-07:00') = 5, 'historical watering';
  assert (select count(*) from public.watering_reminders where id = plant_id and
    next_reminder_date = '2026-05-25' and reminder_time = '09:00') = 5, 'saved dates and IDs';
  assert (select count(*) from public.watering_reminders where occurrence_id is not null and
    original_due_date = '2026-05-25' and occurrence_completed_at is null) = 3, 'open occurrence backfill';
  assert (select count(*) from public.watering_reminders where not enabled) = 1, 'plant opt-out';
  assert (select count(*) from public.user_app_preferences where watering_timezone is null) = 2, 'no inferred timezone';
  assert (select count(*) from public.user_app_preferences where default_new_plant_reminders_enabled is false) = 1, 'account opt-out';
  assert (select count(*) from public.google_calendar_event_links l join public.watering_reminders r
    on l.reminder_id = r.id and l.user_id = r.user_id) = 4, 'Calendar links';
  assert not has_function_privilege('anon',
    'public.record_plant_watering(uuid,uuid,uuid,timestamptz,date,text)', 'execute'), 'anonymous watering access';
  assert not has_function_privilege('anon',
    'public.change_watering_reminder(uuid,text,bigint,date,text,text,date,integer)', 'execute'), 'anonymous schedule access';
  assert not exists (select from pg_proc where oid in (
    'public.record_plant_watering(uuid,uuid,uuid,timestamptz,date,text)'::regprocedure,
    'public.change_watering_reminder(uuid,text,bigint,date,text,text,date,integer)'::regprocedure
  ) and prosecdef), 'transitions keep RLS in force';
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);

do $$
declare
  recurring constant uuid := '20000000-0000-4000-8000-000000000001';
  opted_out constant uuid := '20000000-0000-4000-8000-000000000002';
  one_time constant uuid := '20000000-0000-4000-8000-000000000003';
  missing_interval constant uuid := '20000000-0000-4000-8000-000000000004';
  archived constant uuid := '20000000-0000-4000-8000-000000000005';
  request_id uuid := gen_random_uuid();
  previous public.watering_reminders;
  current_row public.watering_reminders;
  first_result jsonb;
  response jsonb;
begin
  assert not exists (select from public.watering_events where plant_id = one_time), 'cross-user event read';
  assert not exists (select from public.watering_reminders where plant_id = one_time), 'cross-user reminder read';
  begin
    perform public.record_plant_watering(one_time, request_id, null, '2026-05-20T07:15Z', '2026-05-20', null);
    raise exception 'Cross-user watering succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.change_watering_reminder(one_time, 'disable', null, '2026-05-20', null);
    raise exception 'Cross-user reminder mutation succeeded';
  exception when insufficient_privilege then null;
  end;

  select * into previous from public.watering_reminders where id = recurring;
  update public.plants set watering_interval_days = 9 where id = recurring;
  assert (select next_reminder_date from public.watering_reminders where id = recurring) = '2026-05-25', 'interval-only edit';
  current_row := public.change_watering_reminder(recurring, 'snooze', previous.revision, '2026-05-29', null, null, null, 1);
  assert current_row.occurrence_id = previous.occurrence_id and current_row.original_due_date = '2026-05-25'
    and current_row.next_reminder_date = '2026-05-30', 'overdue snooze';
  begin
    perform public.change_watering_reminder(recurring, 'snooze', previous.revision, '2026-05-29', null, null, null, 1);
    raise exception 'Stale snooze succeeded';
  exception when serialization_failure then null;
  end;
  current_row := public.change_watering_reminder(recurring, 'snooze', current_row.revision, '2026-05-29', null, null, null, 3);
  assert current_row.next_reminder_date = '2026-06-02', 'repeated snooze';
  assert (select count(*) from public.watering_events where plant_id = recurring) = 1, 'snooze writes no history';

  first_result := public.record_plant_watering(recurring, request_id, previous.occurrence_id, '2026-05-20T07:15Z', '2026-05-20', null);
  assert first_result->>'kind' = 'advanced' and first_result->>'next_date' = '2026-05-29', 'early recurring while snoozed';
  response := public.record_plant_watering(recurring, request_id, previous.occurrence_id, '2026-05-21T07:15Z', '2026-05-21', null);
  assert response - 'replayed' = first_result - 'replayed' and (response->>'replayed')::boolean, 'owner-scoped replay';
  response := public.record_plant_watering(recurring, gen_random_uuid(), previous.occurrence_id, '2026-05-20T07:15Z', '2026-05-20', null);
  assert response->>'kind' = 'recorded' and response->>'event_id' <> first_result->>'event_id', 'stale distinct watering recorded without advancement';
  select * into current_row from public.watering_reminders where id = recurring;
  assert current_row.occurrence_id <> previous.occurrence_id and current_row.original_due_date = '2026-05-29'
    and current_row.next_reminder_date = current_row.original_due_date, 'new occurrence clears snooze';

  response := public.record_plant_watering(recurring, gen_random_uuid(), current_row.occurrence_id, '2026-05-29T07:15Z', '2026-05-29', null);
  assert response->>'next_date' = '2026-06-07', 'due recurring';
  select * into current_row from public.watering_reminders where id = recurring;
  response := public.record_plant_watering(recurring, gen_random_uuid(), current_row.occurrence_id, '2026-06-09T07:15Z', '2026-06-09', null);
  assert response->>'next_date' = '2026-06-18', 'overdue recurring';

  select * into previous from public.watering_reminders where id = missing_interval;
  response := public.record_plant_watering(missing_interval, gen_random_uuid(), previous.occurrence_id, '2026-05-29T07:15Z', '2026-05-29', null);
  select * into current_row from public.watering_reminders where id = missing_interval;
  assert response->>'kind' = 'needs_interval' and current_row.occurrence_completed_at is not null and
    current_row.next_reminder_date = previous.next_reminder_date, 'missing interval preserves legacy date';

  select * into previous from public.watering_reminders where id = recurring;
  update public.plants set watering_interval_days = null where id = recurring;
  update public.plants set watering_interval_days = 10 where id = recurring;
  assert (select occurrence_id = previous.occurrence_id and next_reminder_date = previous.next_reminder_date
    from public.watering_reminders where id = recurring), 'restoring an interval keeps the unresolved occurrence';
  update public.plants set watering_interval_days = null where id = recurring;
  response := public.record_plant_watering(recurring, gen_random_uuid(), previous.occurrence_id, '2026-06-19T07:15Z', '2026-06-19', null);
  assert response->>'kind' = 'needs_interval', 'watering resolves the open reminder even with the interval removed';
  update public.plants set watering_interval_days = 10 where id = recurring;
  select * into current_row from public.watering_reminders where id = recurring;
  assert current_row.occurrence_completed_at is not null and current_row.original_due_date = '2026-06-18',
    'restoring the interval does not schedule automatically';
  current_row := public.change_watering_reminder(recurring, 'save', current_row.revision, '2026-06-20', null, 'after_watering', '2026-06-29');
  assert current_row.id = previous.id and current_row.occurrence_id <> previous.occurrence_id
    and current_row.next_reminder_date = '2026-06-29' and current_row.occurrence_completed_at is null,
    'explicit recovery opens a new occurrence';
  assert (select reminder_transition->>'resolved_original_due_date' from public.watering_events
    where id = (response->>'event_id')::uuid) = '2026-06-18', 'resolved date stays in history after replacement';

  response := public.record_plant_watering(opted_out, gen_random_uuid(), null, '2026-05-29T07:15Z', '2026-05-29', null);
  assert response->>'kind' = 'recorded' and not (select enabled from public.watering_reminders where id = opted_out), 'watering preserves opt-out';
  begin
    perform public.record_plant_watering(archived, gen_random_uuid(), null, '2026-05-29T07:15Z', '2026-05-29', null);
    raise exception 'Archived watering succeeded';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);

do $$
declare
  plant constant uuid := '20000000-0000-4000-8000-000000000003';
  previous public.watering_reminders;
  current_row public.watering_reminders;
  response jsonb;
begin
  select * into previous from public.watering_reminders where id = plant;
  current_row := public.change_watering_reminder(plant, 'snooze', previous.revision, '2026-05-23', null, null, null, 3);
  response := public.record_plant_watering(plant, gen_random_uuid(), previous.occurrence_id, '2026-05-24T23:45Z', '2026-05-24', null);
  assert response->>'kind' = 'kept_one_time', 'early one-time while snoozed';
  assert (select occurrence_id from public.watering_reminders where id = plant) = previous.occurrence_id, 'fixed occurrence unchanged';
  response := public.record_plant_watering(plant, gen_random_uuid(), previous.occurrence_id, '2026-05-25T00:15Z', '2026-05-25', null);
  assert response->>'kind' = 'completed_one_time', 'fixed completion uses original date';
  select * into current_row from public.watering_reminders where id = plant;
  assert current_row.original_due_date = '2026-05-25' and current_row.next_reminder_date is null
    and current_row.occurrence_completed_at is not null, 'completed one-time has no next date';
  response := public.record_plant_watering(plant, gen_random_uuid(), current_row.occurrence_id, '2026-05-26T00:15Z', '2026-05-26', null);
  assert response->>'kind' = 'recorded', 'completed one-time does not recur';

  current_row := public.change_watering_reminder(plant, 'save', current_row.revision, '2026-05-26', null, 'fixed_schedule', '2026-06-01');
  assert current_row.id = previous.id and current_row.occurrence_id <> previous.occurrence_id and
    current_row.occurrence_completed_at is null and current_row.reminder_time = '09:00', 'explicit replacement';
  previous := current_row;
  current_row := public.change_watering_reminder(plant, 'disable', current_row.revision, '2026-05-26', null);
  assert not current_row.enabled and current_row.next_reminder_date = '2026-06-01', 'disable retains date';
  current_row := public.change_watering_reminder(plant, 'save', current_row.revision, '2026-05-26', null, 'after_watering', '2026-06-01');
  assert current_row.enabled and current_row.occurrence_id <> previous.occurrence_id, 'explicit re-enable opens new occurrence';

  update public.user_app_preferences set watering_timezone = 'America/Los_Angeles' where user_id = auth.uid();
  response := public.record_plant_watering(plant, gen_random_uuid(), current_row.occurrence_id, '2026-06-01T00:15Z', '2026-06-01', 'America/Los_Angeles');
  assert response->>'watered_on' = '2026-05-31' and response->>'next_date' = '2026-06-14',
    'confirmed local date derives from the timestamp despite a conflicting submitted date';
  update public.user_app_preferences set watering_timezone = 'Asia/Tokyo' where user_id = auth.uid();
  assert (select watered_on from public.watering_events where id = (response->>'event_id')::uuid) = '2026-05-31', 'date survives timezone change';
  assert (select next_reminder_date from public.watering_reminders where id = plant) = '2026-06-14', 'due date survives timezone change';
  response := public.record_plant_watering(plant, gen_random_uuid(), previous.occurrence_id, '2026-06-01T16:00Z', null, 'Asia/Tokyo');
  assert response->>'watered_on' = '2026-06-02', 'confirmed zone derives a date without a submitted local date';
end $$;

-- Force a transition failure after entering the atomic write.
reset role;
alter table public.watering_reminders add constraint watering_test_reject_date
  check (next_reminder_date is distinct from date '2026-06-15') not valid;
set local role authenticated;

do $$
declare
  plant constant uuid := '20000000-0000-4000-8000-000000000003';
  token uuid := gen_random_uuid();
  current_row public.watering_reminders;
begin
  select * into current_row from public.watering_reminders where id = plant;
  begin
    perform public.record_plant_watering(plant, token, current_row.occurrence_id, '2026-06-01T12:15Z', '2026-06-01', 'Asia/Tokyo');
    raise exception 'Injected transition failure did not fire';
  exception when check_violation then null;
  end;
  assert not exists (select from public.watering_events where request_id = token), 'partial watering after failure';
  assert (select occurrence_id from public.watering_reminders where id = plant) = current_row.occurrence_id, 'partial transition after failure';
end $$;
rollback;
