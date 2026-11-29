with app_tables as (
 select c.oid,c.relname,c.relnamespace,c.relowner,c.relrowsecurity,c.relforcerowsecurity,c.relacl
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relkind='r'
 and c.relname in ('plants','watering_events','watering_reminders','google_calendar_connections','google_calendar_event_links','user_app_preferences','plant_rooms','care_profiles','care_profile_aliases')
), objects as (
 select 'table/'||relname as key, jsonb_build_array(pg_get_userbyid(relowner),relrowsecurity,relforcerowsecurity) as value from app_tables
 union all select 'column/'||c.relname||'/'||a.attname, jsonb_build_array(format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid)) from app_tables c join pg_attribute a on a.attrelid=c.oid and a.attnum>0 and not a.attisdropped left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
 union all select 'constraint/'||c.relname||'/'||x.conname, jsonb_build_array(pg_get_constraintdef(x.oid),x.convalidated) from app_tables c join pg_constraint x on x.conrelid=c.oid
 union all select 'index/'||c.relname||'/'||ci.relname, jsonb_build_array(pg_get_indexdef(ci.oid),i.indisvalid,i.indisready) from app_tables c join pg_index i on i.indrelid=c.oid join pg_class ci on ci.oid=i.indexrelid
 union all select 'trigger/'||c.relname||'/'||t.tgname, jsonb_build_array(pg_get_triggerdef(t.oid),t.tgenabled) from app_tables c join pg_trigger t on t.tgrelid=c.oid and not t.tgisinternal
 union all select 'policy/'||p.schemaname||'/'||p.tablename||'/'||p.policyname, jsonb_build_array(p.permissive,p.roles,p.cmd,p.qual,p.with_check) from pg_policies p where (p.schemaname='public' and p.tablename in (select relname from app_tables)) or (p.schemaname='storage' and p.tablename='objects')
 union all select 'grant/table/'||c.relname||'/'||coalesce(r.rolname,'PUBLIC')||'/'||pg_get_userbyid(g.grantor)||'/'||g.privilege_type, to_jsonb(g.is_grantable) from app_tables c cross join lateral aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) g left join pg_roles r on r.oid=g.grantee
 union all select 'function/'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')', jsonb_build_array(regexp_replace(pg_get_functiondef(p.oid),'[[:space:]]+',' ','g'),pg_get_userbyid(p.proowner),p.prosecdef,p.proconfig) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('set_updated_at','validate_plant_room_ownership','archive_plant_room')
 union all select 'grant/function/'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')/'||coalesce(r.rolname,'PUBLIC')||'/'||pg_get_userbyid(g.grantor)||'/'||g.privilege_type,to_jsonb(g.is_grantable) from pg_proc p join pg_namespace n on n.oid=p.pronamespace cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) g left join pg_roles r on r.oid=g.grantee where n.nspname='public' and p.proname in ('set_updated_at','validate_plant_room_ownership','archive_plant_room')
 union all select 'bucket/'||id,jsonb_build_array(name,public,file_size_limit,allowed_mime_types) from storage.buckets where id='plant-photos'
 union all select 'extension/'||e.extname,jsonb_build_array(n.nspname,e.extversion) from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='pgcrypto'
) select jsonb_object_agg(key,value order by key) as fingerprint from objects;
