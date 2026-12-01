alter table public.user_app_preferences
  add column watering_timezone text
    check (watering_timezone is null or
      (length(watering_timezone) <= 100
        and (watering_timezone = 'UTC' or watering_timezone ~ '^[A-Za-z_]+/[A-Za-z_0-9/+\-]+$')
        and timezone(watering_timezone, timestamptz '2026-01-01 00:00:00+00') is not null));

alter table public.watering_reminders
  add column occurrence_id uuid,
  add column original_due_date date,
  add column occurrence_completed_at timestamptz,
  add column revision bigint not null default 0;

update public.watering_reminders r
set occurrence_id = gen_random_uuid(), original_due_date = r.next_reminder_date
from public.plants p
where p.id = r.plant_id and p.user_id = r.user_id and p.archived_at is null
  and r.enabled and r.next_reminder_date is not null and r.occurrence_id is null;

alter table public.watering_events
  add column watered_on date,
  add column request_id uuid,
  add column reminder_transition jsonb;

create unique index watering_events_owner_request_idx
  on public.watering_events (user_id, request_id) where request_id is not null;

-- Both operations lock the owned plant before reading or changing a reminder.
-- Existing interval edits and archive updates acquire that same row lock.
create function public.change_watering_reminder(
  p_plant_id uuid,
  p_operation text,
  p_expected_revision bigint,
  p_today date,
  p_timezone text,
  p_mode text default null,
  p_due_date date default null,
  p_snooze_days integer default null
) returns public.watering_reminders
language plpgsql security invoker set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  plant public.plants;
  reminder public.watering_reminders;
begin
  select * into plant from public.plants
    where id = p_plant_id and user_id = owner_id and archived_at is null for update;
  if not found then
    raise exception 'Active plant not available' using errcode = '42501';
  end if;

  select * into reminder from public.watering_reminders
    where plant_id = p_plant_id and user_id = owner_id and reminder_type = 'watering' for update;
  if reminder.revision is distinct from p_expected_revision then
    raise exception 'Reminder changed' using errcode = '40001';
  end if;

  if p_operation in ('save', 'snooze') and (
    p_today is null or not isfinite(p_today) or p_timezone is distinct from (
      select watering_timezone from public.user_app_preferences where user_id = owner_id
    )
  ) then
    raise exception 'Reminder date context changed' using errcode = '40001';
  end if;

  if p_operation = 'save' then
    if p_mode is null or p_mode not in ('fixed_schedule', 'after_watering') or
       p_due_date is null or not isfinite(p_due_date) or
       (p_mode = 'after_watering' and plant.watering_interval_days is null) then
      raise exception 'Choose a valid reminder date and mode' using errcode = '22023';
    end if;

    if reminder.enabled and reminder.occurrence_id is not null and
       reminder.occurrence_completed_at is null and reminder.reminder_mode = p_mode and
       reminder.original_due_date = p_due_date then
      return reminder;
    end if;
    if p_due_date < p_today then
      raise exception 'Choose today or a future date' using errcode = '22023';
    end if;

    insert into public.watering_reminders (
      plant_id, user_id, enabled, reminder_mode, next_reminder_date, original_due_date, occurrence_id
    ) values (
      p_plant_id, owner_id, true, p_mode, p_due_date, p_due_date, gen_random_uuid()
    )
    on conflict (user_id, plant_id, reminder_type) do update set
      enabled = true, reminder_mode = excluded.reminder_mode,
      next_reminder_date = excluded.next_reminder_date, original_due_date = excluded.original_due_date,
      occurrence_id = excluded.occurrence_id, occurrence_completed_at = null,
      revision = watering_reminders.revision + 1
    returning * into reminder;
  elsif p_operation = 'disable' then
    if reminder.id is null then
      insert into public.watering_reminders (plant_id, user_id, enabled)
      values (p_plant_id, owner_id, false) returning * into reminder;
    elsif reminder.enabled then
      update public.watering_reminders set enabled = false, revision = revision + 1
        where id = reminder.id returning * into reminder;
    end if;
  elsif p_operation = 'snooze' then
    if p_snooze_days is null or p_snooze_days not in (1, 3) or
       reminder.enabled is distinct from true or reminder.occurrence_id is null or
       reminder.next_reminder_date is null or reminder.occurrence_completed_at is not null or
       (reminder.reminder_mode = 'after_watering' and plant.watering_interval_days is null) then
      raise exception 'An active watering reminder is required' using errcode = '22023';
    end if;
    update public.watering_reminders
      set next_reminder_date = greatest(p_today, original_due_date, next_reminder_date) + p_snooze_days,
          revision = revision + 1
      where id = reminder.id returning * into reminder;
  else
    raise exception 'Unknown reminder operation' using errcode = '22023';
  end if;
  return reminder;
end;
$$;

create function public.record_plant_watering(
  p_plant_id uuid,
  p_request_id uuid,
  p_expected_occurrence uuid,
  p_watered_at timestamptz,
  p_watered_on date,
  p_timezone text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  plant public.plants;
  reminder public.watering_reminders;
  previous_event public.watering_events;
  event_id uuid := gen_random_uuid();
  next_date date;
  recorded_date date;
  transition_kind text := 'recorded';
  transition_revision bigint;
  result jsonb;
begin
  if owner_id is null then
    raise exception 'Sign in to record watering' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'Missing watering request ID' using errcode = '22023';
  end if;

  -- Fence replays even when the same request ID is sent for two different plants.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text || '/' || p_request_id::text, 0));
  select * into previous_event from public.watering_events
    where user_id = owner_id and request_id = p_request_id;
  if found then
    if previous_event.plant_id <> p_plant_id then
      raise exception 'Watering request belongs to another plant' using errcode = '22023';
    end if;
    return previous_event.reminder_transition || jsonb_build_object('replayed', true);
  end if;

  select * into plant from public.plants
    where id = p_plant_id and user_id = owner_id and archived_at is null for update;
  if not found then
    raise exception 'Active plant not available' using errcode = '42501';
  end if;
  if p_watered_at is null or not isfinite(p_watered_at) or p_timezone is distinct from (
       select watering_timezone from public.user_app_preferences where user_id = owner_id
     ) then
    raise exception 'Watering date context changed' using errcode = '40001';
  end if;

  -- Only unconfirmed accounts use the date from the app server's local calendar.
  recorded_date := case when p_timezone is null then p_watered_on
    else timezone(p_timezone, p_watered_at)::date end;
  if recorded_date is null or not isfinite(recorded_date) then
    raise exception 'Missing recorded local date' using errcode = '22023';
  end if;

  select * into reminder from public.watering_reminders
    where user_id = owner_id and plant_id = p_plant_id and reminder_type = 'watering' for update;

  -- Watering from a stale form still records care. Only the occurrence the form
  -- observed may transition. Snoozing changes the revision but preserves that occurrence.
  if reminder.enabled and
     (case when reminder.occurrence_completed_at is null then reminder.occurrence_id end)
       is not distinct from p_expected_occurrence then
    if reminder.reminder_mode = 'after_watering' then
      if plant.watering_interval_days is not null then
        transition_kind := 'advanced';
        next_date := recorded_date + plant.watering_interval_days;
      elsif reminder.occurrence_completed_at is null then
        transition_kind := 'needs_interval';
        next_date := coalesce(reminder.original_due_date, reminder.next_reminder_date);
      end if;
    elsif reminder.occurrence_id is not null and reminder.occurrence_completed_at is null then
      if recorded_date < reminder.original_due_date then
        transition_kind := 'kept_one_time';
      else
        transition_kind := 'completed_one_time';
      end if;
    end if;
  end if;

  if transition_kind in ('advanced', 'completed_one_time', 'needs_interval') then
    transition_revision := reminder.revision + 1;
  end if;

  result := jsonb_build_object(
    'event_id', event_id, 'kind', transition_kind, 'next_date', next_date,
    'watered_on', recorded_date, 'reminder_id', reminder.id, 'revision', transition_revision,
    'replayed', false
  );
  if transition_kind = 'needs_interval' then
    result := result || jsonb_build_object('resolved_original_due_date', next_date);
  end if;
  insert into public.watering_events (id, user_id, plant_id, watered_at, watered_on, request_id, reminder_transition)
    values (event_id, owner_id, p_plant_id, p_watered_at, recorded_date, p_request_id, result);

  if transition_kind = 'advanced' then
    update public.watering_reminders
      set occurrence_id = gen_random_uuid(), original_due_date = next_date,
          next_reminder_date = next_date, occurrence_completed_at = null, revision = transition_revision
      where id = reminder.id;
  elsif transition_kind in ('completed_one_time', 'needs_interval') then
    update public.watering_reminders
      set next_reminder_date = next_date, occurrence_completed_at = p_watered_at, revision = transition_revision
      where id = reminder.id;
  end if;
  return result;
end;
$$;

revoke execute on function public.change_watering_reminder(uuid, text, bigint, date, text, text, date, integer) from public, anon;
revoke execute on function public.record_plant_watering(uuid, uuid, uuid, timestamptz, date, text) from public, anon;
grant execute on function public.change_watering_reminder(uuid, text, bigint, date, text, text, date, integer) to authenticated;
grant execute on function public.record_plant_watering(uuid, uuid, uuid, timestamptz, date, text) to authenticated;
