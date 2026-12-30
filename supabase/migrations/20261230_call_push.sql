-- WonaHealth: ring doctors' phones even when the app is closed (like WhatsApp)
-- Run once in Supabase → SQL Editor. Safe to run again.

-- Where to ring each doctor (one row per phone). Nobody can read this table directly.
create table if not exists public.push_tokens (
  token        text primary key,
  clinician_id text not null,           -- doctor id, or '*' for an admin who receives every call
  platform     text not null default 'android',
  owner_uid    uuid,
  updated_at   timestamptz not null default now()
);
create index if not exists push_tokens_clinician on public.push_tokens (clinician_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- A signed-in doctor saves this phone's address
create or replace function public.wh_save_push_token(p_token text, p_clinician_id text, p_platform text default 'android')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'sign in first';
  end if;
  if p_token is null or length(p_token) < 20 or length(p_token) > 4096
     or p_clinician_id is null or length(p_clinician_id) > 200 then
    return;
  end if;
  insert into public.push_tokens (token, clinician_id, platform, owner_uid, updated_at)
  values (p_token, p_clinician_id, coalesce(p_platform, 'android'), auth.uid(), now())
  on conflict (token) do update
    set clinician_id = excluded.clinician_id,
        platform     = excluded.platform,
        owner_uid    = excluded.owner_uid,
        updated_at   = now();
end $$;

-- Signed out: stop ringing this phone
create or replace function public.wh_forget_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = p_token;
$$;

-- Used by wonahealth.com/api/push-call: the phones to ring (or stop ringing) for a call
-- that really happened in the last 90 seconds
create or replace function public.wh_call_push_targets(p_signal_id text)
returns table (token text, signal_type text, caller_name text, call_type text, session_id text, clinician_id text)
language sql
security definer
set search_path = public
as $$
  select t.token,
         s.signal_type,
         s.caller_name,
         s.call_type,
         coalesce(s.session_id, s.payload->>'sessionId'),
         s.target_clinician_id
  from public.call_signals s
  join public.push_tokens t
    on t.clinician_id = s.target_clinician_id
    or t.clinician_id = '*'
    or t.clinician_id = 'doc_israel'   -- Dr. Israel receives every call in the app too
  where s.id::text = p_signal_id
    and s.signal_type in ('INCOMING_CALL', 'HANGUP', 'DECLINE', 'ANSWERED')
    and s.created_at > now() - interval '90 seconds'
    and t.updated_at > now() - interval '90 days';
$$;

-- "Decline" tapped on the lock-screen call screen (the phone is not signed in there).
-- Only works for a call that is really ringing: an INCOMING_CALL from the last 2 minutes.
create or replace function public.wh_decline_call(p_session_id text, p_clinician_id text, p_call_type text default 'video')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id text;
begin
  if not exists (
    select 1 from public.call_signals
    where signal_type = 'INCOMING_CALL'
      and target_clinician_id = p_clinician_id
      and coalesce(session_id, payload->>'sessionId') = p_session_id
      and created_at > now() - interval '2 minutes'
  ) then
    return null;
  end if;
  insert into public.call_signals (signal_type, from_role, caller_name, target_clinician_id, call_type, session_id, payload)
  values ('DECLINE', 'doctor', 'Doctor', p_clinician_id, coalesce(p_call_type, 'video'), p_session_id,
          jsonb_build_object('sessionId', p_session_id, 'fromRole', 'doctor'))
  returning id into new_id;
  return new_id;
end $$;

revoke all on function public.wh_decline_call(text, text, text) from public;
grant execute on function public.wh_decline_call(text, text, text) to anon, authenticated;

revoke all on function public.wh_save_push_token(text, text, text) from public;
revoke all on function public.wh_forget_push_token(text) from public;
revoke all on function public.wh_call_push_targets(text) from public;
grant execute on function public.wh_save_push_token(text, text, text) to authenticated;
grant execute on function public.wh_forget_push_token(text) to anon, authenticated;
grant execute on function public.wh_call_push_targets(text) to anon, authenticated;

select 'call push ready' as result;
