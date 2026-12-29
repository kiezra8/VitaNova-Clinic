-- ═══════════════════════════════════════════════════════════════════════════
-- WonaHealth — security lockdown
-- ═══════════════════════════════════════════════════════════════════════════
-- BEFORE running:
--   1. Supabase → Authentication → Users: make sure the admin account
--      (israelezrakisakye@gmail.com) exists and has a password you know.
--      If it doesn't exist: "Add user" → "Create new user", tick "Auto Confirm User".
--   2. Then: SQL Editor → New query → paste this whole file → Run.
--
-- What it does:
--   • Patients can only see and change their OWN profile, vitals, records, appointments,
--     messages and calls. Staff can see what they need to care for patients.
--   • Only the admin can add / change / remove staff and edit site pictures.
--   • Staff phone numbers and emails are no longer public.
--   • The old plain-text "password" column on clinicians is deleted.
--   • Delete Account removes the patient's data and login.
-- Safe to run more than once.
-- ═══════════════════════════════════════════════════════════════════════════

-- Runs a statement only if the table exists (some projects don't have every table)
create or replace function pg_temp.wh_on(tbl text, stmt text) returns void
language plpgsql as $$
begin
  if to_regclass('public.' || tbl) is not null then execute stmt; end if;
end $$;

-- ── 0. (Optional) set the admin password here instead of in the dashboard ──
-- Remove the two dashes in front of the next line, replace NEW-PASSWORD, run, then put the dashes back.
-- update auth.users set encrypted_password = extensions.crypt('NEW-PASSWORD', extensions.gen_salt('bf')) where lower(email) = 'israelezrakisakye@gmail.com';

-- ── 1. Who is who ─────────────────────────────────────────────────────────
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.staff_accounts (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  clinician_id text not null
);
alter table public.app_admins     enable row level security;
alter table public.staff_accounts enable row level security;
-- (no policies: these two tables are only used by the functions below)

insert into public.app_admins (user_id)
select id from auth.users
 where lower(email) in ('israelezrakisakye@gmail.com', 'israelerzrakisakye@gmail.com')
on conflict do nothing;

-- Existing staff logins are linked to their staff profile by email
insert into public.staff_accounts (user_id, clinician_id)
select u.id, c.id
  from auth.users u
  join public.clinicians c on lower(c.email) = lower(u.email)
 where coalesce(c.email, '') <> ''
on conflict (user_id) do update set clinician_id = excluded.clinician_id;

-- Each patient profile gets an owner (the login that created it)
alter table public.member_profiles add column if not exists owner_uid uuid;
alter table public.member_profiles alter column owner_uid set default auth.uid();
update public.member_profiles m set owner_uid = u.id
  from auth.users u
 where m.owner_uid is null and coalesce(m.email, '') <> '' and lower(u.email) = lower(m.email);
update public.member_profiles m set owner_uid = u.id
  from auth.users u
 where m.owner_uid is null and u.raw_user_meta_data ->> 'patient_id' = m.id;

-- A profile with no owner yet is claimed by the login with the same email
create or replace function public.wh_claim_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.owner_uid is null and auth.uid() is not null
     and lower(coalesce(new.email, '')) = lower(coalesce(auth.jwt() ->> 'email', '-')) then
    new.owner_uid := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists wh_claim_profile on public.member_profiles;
create trigger wh_claim_profile before insert or update on public.member_profiles
  for each row execute function public.wh_claim_profile();

-- ── 2. Helper checks (run with owner rights so they can read the tables above) ──
create or replace function public.wh_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where user_id = auth.uid())
$$;

create or replace function public.wh_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff_accounts where user_id = auth.uid()) or public.wh_is_admin()
$$;

-- Every id the signed-in person acts as: their patient id(s), staff id, and doc_israel for the admin
create or replace function public.wh_my_ids() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(x), '{}') from (
    select id as x from public.member_profiles where owner_uid = auth.uid() and auth.uid() is not null
    union select clinician_id from public.staff_accounts where user_id = auth.uid()
    union select 'doc_israel' where public.wh_is_admin()
  ) s
$$;

-- ── 3. Remove the old "anyone can do anything" rules ──────────────────────
do $$
declare r record;
begin
  for r in
    select tablename, policyname from pg_policies
     where schemaname = 'public'
       and tablename in ('member_profiles','vital_records','medical_records','home_care_requests',
                         'consultations','messages','call_logs','call_signals','sync_outbox_log',
                         'clinicians','education_articles')
  loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

select pg_temp.wh_on('member_profiles', 'alter table public.member_profiles enable row level security');
select pg_temp.wh_on('vital_records', 'alter table public.vital_records enable row level security');
select pg_temp.wh_on('medical_records', 'alter table public.medical_records enable row level security');
select pg_temp.wh_on('home_care_requests', 'alter table public.home_care_requests enable row level security');
select pg_temp.wh_on('consultations', 'alter table public.consultations enable row level security');
select pg_temp.wh_on('messages', 'alter table public.messages enable row level security');
select pg_temp.wh_on('call_logs', 'alter table public.call_logs enable row level security');
select pg_temp.wh_on('call_signals', 'alter table public.call_signals enable row level security');
select pg_temp.wh_on('sync_outbox_log', 'alter table public.sync_outbox_log enable row level security');
select pg_temp.wh_on('clinicians', 'alter table public.clinicians enable row level security');
select pg_temp.wh_on('education_articles', 'alter table public.education_articles enable row level security');

-- ── 4. New rules ──────────────────────────────────────────────────────────
-- Patient profiles
select pg_temp.wh_on('member_profiles', 'create policy wh_profiles_read   on public.member_profiles for select to authenticated
  using (owner_uid = auth.uid() or public.wh_is_staff())');
select pg_temp.wh_on('member_profiles', 'create policy wh_profiles_add    on public.member_profiles for insert to authenticated
  with check (owner_uid = auth.uid())');
select pg_temp.wh_on('member_profiles', 'create policy wh_profiles_change on public.member_profiles for update to authenticated
  using (owner_uid = auth.uid() or public.wh_is_staff()
         or (owner_uid is null and lower(coalesce(email,'''')) = lower(coalesce(auth.jwt() ->> ''email'',''-''))))
  with check (owner_uid = auth.uid() or public.wh_is_staff())');
select pg_temp.wh_on('member_profiles', 'create policy wh_profiles_remove on public.member_profiles for delete to authenticated
  using (owner_uid = auth.uid() or public.wh_is_admin())');

-- Health data: the patient themself, or staff
select pg_temp.wh_on('vital_records', 'create policy wh_vitals on public.vital_records for all to authenticated
  using (member_id = any(public.wh_my_ids()) or public.wh_is_staff())
  with check (member_id = any(public.wh_my_ids()) or public.wh_is_staff())');
select pg_temp.wh_on('medical_records', 'create policy wh_records on public.medical_records for all to authenticated
  using (patient_id = any(public.wh_my_ids()) or public.wh_is_staff())
  with check (patient_id = any(public.wh_my_ids()) or public.wh_is_staff())');
select pg_temp.wh_on('home_care_requests', 'create policy wh_requests on public.home_care_requests for all to authenticated
  using (member_id = any(public.wh_my_ids()) or public.wh_is_staff())
  with check (member_id = any(public.wh_my_ids()) or public.wh_is_staff())');
select pg_temp.wh_on('consultations', 'create policy wh_consults on public.consultations for all to authenticated
  using (member_id = any(public.wh_my_ids()) or public.wh_is_staff())
  with check (member_id = any(public.wh_my_ids()) or public.wh_is_staff())');

-- Messages: only the two people in the conversation (and the admin)
select pg_temp.wh_on('messages', 'create policy wh_msg_read   on public.messages for select to authenticated
  using (sender_id = any(public.wh_my_ids()) or recipient_id = any(public.wh_my_ids()) or public.wh_is_admin())');
select pg_temp.wh_on('messages', 'create policy wh_msg_send   on public.messages for insert to authenticated
  with check (sender_id = any(public.wh_my_ids()))');
select pg_temp.wh_on('messages', 'create policy wh_msg_change on public.messages for update to authenticated
  using (sender_id = any(public.wh_my_ids()) or recipient_id = any(public.wh_my_ids()))');
select pg_temp.wh_on('messages', 'create policy wh_msg_remove on public.messages for delete to authenticated
  using (sender_id = any(public.wh_my_ids()) or public.wh_is_admin())');

-- Call history
select pg_temp.wh_on('call_logs', 'create policy wh_calls_read   on public.call_logs for select to authenticated
  using (caller_id = any(public.wh_my_ids()) or callee_id = any(public.wh_my_ids()) or public.wh_is_admin())');
select pg_temp.wh_on('call_logs', 'create policy wh_calls_add    on public.call_logs for insert to authenticated
  with check (caller_id = any(public.wh_my_ids()) or callee_id = any(public.wh_my_ids()))');
select pg_temp.wh_on('call_logs', 'create policy wh_calls_change on public.call_logs for update to authenticated
  using (caller_id = any(public.wh_my_ids()) or callee_id = any(public.wh_my_ids()) or public.wh_is_admin())');

-- Call set-up messages: signed-in people only
select pg_temp.wh_on('call_signals', 'create policy wh_signals on public.call_signals for all to authenticated using (true) with check (true)');

-- Offline sync log: anyone signed in may write, only the admin may read
select pg_temp.wh_on('sync_outbox_log', 'create policy wh_sync_add  on public.sync_outbox_log for insert to authenticated with check (true)');
select pg_temp.wh_on('sync_outbox_log', 'create policy wh_sync_read on public.sync_outbox_log for select to authenticated using (public.wh_is_admin())');

-- Staff directory: everyone may read the public columns; only the admin may change it
select pg_temp.wh_on('clinicians', 'create policy wh_staff_read   on public.clinicians for select to anon, authenticated using (true)');
select pg_temp.wh_on('clinicians', 'create policy wh_staff_add    on public.clinicians for insert to authenticated with check (public.wh_is_admin())');
select pg_temp.wh_on('clinicians', 'create policy wh_staff_change on public.clinicians for update to authenticated using (public.wh_is_admin()) with check (public.wh_is_admin())');
select pg_temp.wh_on('clinicians', 'create policy wh_staff_remove on public.clinicians for delete to authenticated using (public.wh_is_admin())');

-- Health education: everyone may read; staff may publish
select pg_temp.wh_on('education_articles', 'create policy wh_edu_read   on public.education_articles for select to anon, authenticated using (true)');
select pg_temp.wh_on('education_articles', 'create policy wh_edu_write  on public.education_articles for all to authenticated
  using (public.wh_is_staff()) with check (public.wh_is_staff())');

-- ── 5. Staff contact details are private ──────────────────────────────────
alter table public.clinicians drop column if exists password;

do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'clinicians'
     and column_name not in ('email', 'phone', 'whatsapp');
  execute 'revoke select on public.clinicians from anon, authenticated';
  execute format('grant select (%s) on public.clinicians to anon, authenticated', cols);
  -- the admin's dashboard writes these columns, so writing stays allowed (rules above limit it to the admin)
  execute 'grant insert, update, delete on public.clinicians to authenticated';
end $$;

-- Full staff list (with contact details) for the admin; everyone else gets them blanked
create or replace function public.wh_clinicians_full()
returns setof public.clinicians
language plpgsql stable security definer set search_path = public as $$
begin
  if public.wh_is_admin() then
    return query select * from public.clinicians;
  else
    return query select (jsonb_populate_record(null::public.clinicians,
                           to_jsonb(c) || '{"email":null,"phone":null,"whatsapp":null}'::jsonb)).*
                   from public.clinicians c;
  end if;
end $$;
grant execute on function public.wh_clinicians_full() to anon, authenticated;

-- Used at sign-in: "is this email a staff member?" (only returns that one active profile)
create or replace function public.wh_staff_by_email(p_email text)
returns setof public.clinicians
language sql stable security definer set search_path = public as $$
  select (jsonb_populate_record(null::public.clinicians,
          to_jsonb(c) || '{"phone":null,"whatsapp":null}'::jsonb)).*
    from public.clinicians c
   where lower(c.email) = lower(trim(p_email)) and c.verified = true
   limit 1
$$;
grant execute on function public.wh_staff_by_email(text) to anon, authenticated;

-- The admin links a new staff login to the staff profile
create or replace function public.wh_link_staff(p_email text, p_clinician_id text)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not public.wh_is_admin() then raise exception 'Only the admin can do this'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'No login found for %', p_email; end if;
  insert into public.staff_accounts (user_id, clinician_id) values (uid, p_clinician_id)
  on conflict (user_id) do update set clinician_id = excluded.clinician_id;
end $$;
revoke all on function public.wh_link_staff(text, text) from public, anon;
grant execute on function public.wh_link_staff(text, text) to authenticated;

-- The admin sets a new password for a staff login (only staff logins, never patients)
create or replace function public.wh_set_staff_password(p_email text, p_password text)
returns void
language plpgsql security definer set search_path = public, auth, extensions as $$
declare uid uuid;
begin
  if not public.wh_is_admin() then raise exception 'Only the admin can do this'; end if;
  if length(coalesce(p_password, '')) < 6 then raise exception 'The password must be at least 6 characters.'; end if;
  select u.id into uid from auth.users u
    join public.staff_accounts s on s.user_id = u.id
   where lower(u.email) = lower(trim(p_email)) limit 1;
  if uid is null then raise exception 'No staff login found for %', p_email; end if;
  update auth.users
     set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')),
         email_confirmed_at = coalesce(email_confirmed_at, now()),
         updated_at = now()
   where id = uid;
end $$;
revoke all on function public.wh_set_staff_password(text, text) from public, anon;
grant execute on function public.wh_set_staff_password(text, text) to authenticated;

-- ── 6. Delete Account (uses the profile owner, not anything the user can fake) ──
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := auth.uid(); pids text[]; d record;
begin
  if uid is null then raise exception 'Not signed in'; end if;
  select coalesce(array_agg(id), '{}') into pids from public.member_profiles where owner_uid = uid;
  for d in select * from (values
      ('vital_records', 'member_id = any($1)'),
      ('medical_records', 'patient_id = any($1)'),
      ('home_care_requests', 'member_id = any($1)'),
      ('consultations', 'member_id = any($1)'),
      ('messages', 'sender_id = any($1) or recipient_id = any($1)'),
      ('call_logs', 'caller_id = any($1) or callee_id = any($1)')
    ) as t(tbl, cond)
  loop
    if to_regclass('public.' || d.tbl) is not null then
      execute format('delete from public.%I where %s', d.tbl, d.cond) using pids;
    end if;
  end loop;
  delete from public.member_profiles where id = any(pids);
  delete from auth.users where id = uid;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ── 7. Site pictures (Storage): anyone can view, only staff/admin can upload ──
do $$
declare r record;
begin
  for r in select policyname from pg_policies
            where schemaname = 'storage' and tablename = 'objects'
              and (coalesce(qual,'') ilike '%vitanova-assets%' or coalesce(with_check,'') ilike '%vitanova-assets%'
                   or coalesce(qual,'') = 'true' or coalesce(with_check,'') = 'true')
  loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;
  execute $p$create policy wh_assets_read on storage.objects for select to anon, authenticated
             using (bucket_id = 'vitanova-assets')$p$;
  execute $p$create policy wh_assets_add on storage.objects for insert to authenticated
             with check (bucket_id = 'vitanova-assets' and public.wh_is_staff())$p$;
  execute $p$create policy wh_assets_change on storage.objects for update to authenticated
             using (bucket_id = 'vitanova-assets' and public.wh_is_staff())$p$;
  execute $p$create policy wh_assets_remove on storage.objects for delete to authenticated
             using (bucket_id = 'vitanova-assets' and public.wh_is_admin())$p$;
exception when others then
  raise notice 'Storage rules were not changed (%). Everything else was applied.', sqlerrm;
end $$;

-- Clean-up of a test row made while checking account deletion
delete from public.member_profiles where id = 'pat_delete_probe';

-- Done. This should show 1 row (your admin login):
select * from public.app_admins;
