-- ═══════════════════════════════════════════════════════════════════════════
-- WonaHealth: staff roles (admin, doctor, nurse, midwife, nanny, physiotherapist)
--
-- PART A: run this whole file ONCE in Supabase → SQL Editor → Run.
--
-- PART B: after that, to add a staff member:
--   1. Supabase → Authentication → Users → "Add user" → "Create new user"
--      Type their email and password and tick "Auto Confirm User".
--   2. Back in SQL Editor, run one line (change the details):
--
--      select wh_set_role('doctor.email@gmail.com', 'doctor', 'Dr. Jane Namuli', 'Pediatrician');
--
--   The role can be: admin, doctor, nurse, midwife, nanny, physiotherapist, patient
--   The name and specialty are optional. Use 'patient' to take staff access away.
--   3. Give them the email and password. They just tap Sign In (no sign up).
--
--   To see everyone's role:   select * from wh_roles();
-- ═══════════════════════════════════════════════════════════════════════════

-- 1. A login and a staff profile with the same email are linked automatically
create or replace function public.wh_auto_link_login() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  begin
    insert into public.staff_accounts (user_id, clinician_id)
    select new.id, c.id
      from public.clinicians c
     where coalesce(new.email, '') <> '' and lower(c.email) = lower(new.email)
     limit 1
    on conflict (user_id) do update set clinician_id = excluded.clinician_id;
  exception when others then
    null; -- never block a login from being created
  end;
  return new;
end $$;
drop trigger if exists wh_auto_link_login on auth.users;
create trigger wh_auto_link_login after insert or update of email on auth.users
  for each row execute function public.wh_auto_link_login();

create or replace function public.wh_auto_link_profile() returns trigger
language plpgsql security definer set search_path = public, auth as $$
begin
  begin
    insert into public.staff_accounts (user_id, clinician_id)
    select u.id, new.id
      from auth.users u
     where coalesce(new.email, '') <> '' and lower(u.email) = lower(new.email)
     limit 1
    on conflict (user_id) do update set clinician_id = excluded.clinician_id;
  exception when others then
    null; -- never block a profile from being saved
  end;
  return new;
end $$;
drop trigger if exists wh_auto_link_profile on public.clinicians;
create trigger wh_auto_link_profile after insert or update of email on public.clinicians
  for each row execute function public.wh_auto_link_profile();

-- 2. Set someone's role (only works from the SQL Editor, never from the app)
create or replace function public.wh_set_role(
  p_email text,
  p_role text,
  p_name text default null,
  p_specialty text default null
) returns text
language plpgsql security definer set search_path = public, auth as $$
declare
  em   text := lower(trim(p_email));
  rl   text := lower(trim(p_role));
  uid  uuid;
  prof text;
  cid  text;
begin
  select id into uid from auth.users where lower(email) = em limit 1;
  if uid is null then
    raise exception 'No login for %. Add it first in Authentication → Users → Add user.', em;
  end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = uid;

  if rl = 'admin' then
    insert into public.app_admins (user_id) values (uid) on conflict do nothing;
    return em || ' is now an admin';
  end if;

  if rl = 'patient' then
    delete from public.app_admins where user_id = uid;
    delete from public.staff_accounts where user_id = uid;
    update public.clinicians set verified = false, available = false where lower(email) = em;
    return em || ' is now a patient only (staff access removed)';
  end if;

  prof := case rl
    when 'doctor' then 'Doctor'
    when 'nurse' then 'Nurse'
    when 'midwife' then 'Midwife'
    when 'nanny' then 'Nanny'
    when 'physiotherapist' then 'Physiotherapist'
  end;
  if prof is null then
    raise exception 'Unknown role "%". Use admin, doctor, nurse, midwife, nanny, physiotherapist or patient.', p_role;
  end if;

  select id into cid from public.clinicians where lower(email) = em limit 1;
  if cid is null then
    cid := 'doc_' || floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
    insert into public.clinicians
      (id, name, profession, specialty, email, verified, available,
       experience_years, fee_ugx, bio, hospital_affiliation, in_app_call_room, updated_at)
    values
      (cid,
       coalesce(nullif(trim(p_name), ''), split_part(em, '@', 1)),
       prof,
       coalesce(nullif(trim(p_specialty), ''), case when prof = 'Doctor' then 'General Doctor' else prof end),
       em, true, true, 5, 45000, '', 'WonaHealth',
       'vitanova-' || replace(cid, '_', '-'), now());
  else
    update public.clinicians
       set profession = prof,
           name = coalesce(nullif(trim(p_name), ''), name),
           specialty = coalesce(nullif(trim(p_specialty), ''), specialty),
           verified = true,
           available = true,
           updated_at = now()
     where id = cid;
  end if;

  insert into public.staff_accounts (user_id, clinician_id) values (uid, cid)
  on conflict (user_id) do update set clinician_id = excluded.clinician_id;

  return em || ' is now a ' || lower(prof) || ' and can sign in';
end $$;
revoke all on function public.wh_set_role(text, text, text, text) from public, anon, authenticated;

-- 3. See everyone's role (SQL Editor only)
create or replace function public.wh_roles()
returns table (email text, role text, name text, specialty text)
language sql stable security definer set search_path = public, auth as $$
  select u.email::text,
         case when a.user_id is not null then 'admin'
              when s.user_id is not null then lower(coalesce(c.profession, 'staff'))
              else 'patient' end,
         c.name, c.specialty
    from auth.users u
    left join public.app_admins a on a.user_id = u.id
    left join public.staff_accounts s on s.user_id = u.id
    left join public.clinicians c on c.id = s.clinician_id
   order by 2, 1
$$;
revoke all on function public.wh_roles() from public, anon, authenticated;

-- 4. Link any logins and staff profiles that already share an email
insert into public.staff_accounts (user_id, clinician_id)
select u.id, c.id
  from auth.users u
  join public.clinicians c on lower(c.email) = lower(u.email)
 where coalesce(c.email, '') <> ''
on conflict (user_id) do update set clinician_id = excluded.clinician_id;

-- Done. This shows everyone and their role:
select * from public.wh_roles();
