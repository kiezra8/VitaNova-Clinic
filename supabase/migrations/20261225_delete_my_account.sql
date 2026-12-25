-- WonaHealth — let a signed-in patient permanently delete their own account and data.
--
-- Run once in Supabase → SQL Editor → New query → paste → Run.
--
-- Why this is needed: the tables only allow reading / adding / updating rows, not deleting,
-- so "Delete Account" in the app could not remove anything online. This function runs with
-- owner rights but only ever deletes the data of the person who is signed in (auth.uid()).

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  uid  uuid := auth.uid();
  pid  text;
  mail text;
begin
  if uid is null then
    raise exception 'Not signed in';
  end if;

  select raw_user_meta_data ->> 'patient_id', email
    into pid, mail
    from auth.users
   where id = uid;

  if pid is null and mail is not null then
    select id into pid from public.member_profiles where lower(email) = lower(mail) limit 1;
  end if;

  if pid is not null then
    delete from public.vital_records      where member_id  = pid;
    delete from public.medical_records    where patient_id = pid;
    delete from public.home_care_requests where member_id  = pid;
    delete from public.consultations      where member_id  = pid;
    delete from public.messages           where sender_id  = pid or recipient_id = pid;
    delete from public.call_logs          where caller_id  = pid or callee_id    = pid;
    delete from public.member_profiles    where id         = pid;
  end if;

  -- Finally remove the login itself
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- Clean-up of a test row made while checking account deletion (safe to run)
delete from public.member_profiles where id = 'pat_delete_probe';
