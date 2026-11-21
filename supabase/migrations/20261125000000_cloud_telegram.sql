-- Reco 24/7, part 5: Telegram and brand mail while the Mac is off.
--
-- Telegram allows one receiver per bot, so a signed-in person's bot now talks to the reco-telegram
-- function (a webhook), which queues every update here. The Mac reads the queue while it's on; when
-- it's off, the queue wakes a cloud session on Vercel that runs the same Telegram bridge and the
-- mail watcher against the person's cloud copy. Bot tokens live in Supabase Vault, never in a table.

-- ── The person's bot and chat ────────────────────────────────────────────────────────────────────
create table public.cloud_telegram (
  user_id uuid primary key references auth.users (id) on delete cascade,
  hook_secret text not null unique,             -- Telegram sends it back on every update
  token_secret_id uuid,                         -- the bot token, in vault.secrets
  bot_username text,
  chat_id bigint,                               -- the paired private chat
  chat_name text,
  code text,                                    -- pairing code while no chat is paired
  active_case text,                             -- the case picked in Telegram
  level text,                                   -- what to send: 'all' | 'needs_me'
  updated_at timestamptz not null default now()
);
alter table public.cloud_telegram enable row level security;
create policy "read own telegram" on public.cloud_telegram for select using (user_id = auth.uid());
create policy "edit own telegram" on public.cloud_telegram for update using (user_id = auth.uid()) with check (user_id = auth.uid());
-- The Mac may change the chat state, never the secret or the token.
revoke insert, update, delete on public.cloud_telegram from authenticated, anon;
grant update (chat_id, chat_name, code, active_case, level, updated_at) on public.cloud_telegram to authenticated;
-- …and may read everything but the hook secret and the token's Vault id.
revoke select on public.cloud_telegram from authenticated, anon;
grant select (user_id, bot_username, chat_id, chat_name, code, active_case, level, updated_at) on public.cloud_telegram to authenticated;

-- Updates from Telegram, waiting to be handled by the Mac or a cloud session.
create table public.cloud_telegram_updates (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  update_id bigint not null,
  data jsonb not null,
  has_file boolean not null default false,      -- documents and photos wait for the Mac
  received_at timestamptz not null default now(),
  claimed_by text,                              -- 'mac' | 'cloud'
  claimed_at timestamptz,
  unique (user_id, update_id)
);
create index cloud_telegram_updates_open_idx on public.cloud_telegram_updates (user_id, id) where claimed_by is null;
alter table public.cloud_telegram_updates enable row level security; -- read through cloud_telegram_take only

-- Gmail messages the mail watcher already handled, shared by the Mac and the cloud.
create table public.cloud_mail_seen (
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id text not null,
  at timestamptz not null default now(),
  primary key (user_id, message_id)
);
alter table public.cloud_mail_seen enable row level security;
create policy "own mail seen" on public.cloud_mail_seen for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- One cloud session per person at a time (Telegram + mail watcher).
alter table public.cloud_accounts add column if not exists session_until timestamptz;
alter table public.cloud_accounts add column if not exists session_run text;

-- ── Saving the bot (called by reco-telegram with the service role) ───────────────────────────────
create or replace function public.cloud_telegram_save(p_user uuid, p_token text, p_bot text, p_state jsonb default '{}')
returns text
language plpgsql security definer set search_path = '' as $$
declare
  cur public.cloud_telegram%rowtype;
  v_secret text;
  v_id uuid;
begin
  select * into cur from public.cloud_telegram where user_id = p_user;
  if cur.token_secret_id is not null then
    perform vault.update_secret(cur.token_secret_id, p_token);
    v_id := cur.token_secret_id;
  else
    v_id := vault.create_secret(p_token, 'reco_telegram_' || p_user::text, 'Telegram bot token for a Reco user');
  end if;
  v_secret := coalesce(cur.hook_secret, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
  insert into public.cloud_telegram (user_id, hook_secret, token_secret_id, bot_username, chat_id, chat_name, code, active_case, level)
  values (p_user, v_secret, v_id, p_bot, (p_state ->> 'chatId')::bigint, p_state ->> 'chatName', p_state ->> 'code', p_state ->> 'activeCase', p_state ->> 'level')
  on conflict (user_id) do update set token_secret_id = v_id, bot_username = p_bot,
    chat_id = coalesce(public.cloud_telegram.chat_id, excluded.chat_id),
    chat_name = coalesce(public.cloud_telegram.chat_name, excluded.chat_name),
    code = coalesce(public.cloud_telegram.code, excluded.code), updated_at = now();
  return v_secret;
end;
$$;

create or replace function public.cloud_telegram_forget(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  delete from public.cloud_telegram where user_id = p_user returning token_secret_id into v_id;
  if v_id is not null then delete from vault.secrets where id = v_id; end if;
  delete from public.cloud_telegram_updates where user_id = p_user;
end;
$$;

-- The bot token, for the function and the worker only.
create or replace function public.cloud_telegram_token(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select s.decrypted_secret from public.cloud_telegram t join vault.decrypted_secrets s on s.id = t.token_secret_id where t.user_id = p_user;
$$;

-- ── Taking updates to handle ─────────────────────────────────────────────────────────────────────
-- The Mac (its own updates, unless a cloud session is working) or the worker (p_by = 'cloud', no
-- files: those wait for the Mac, where the person's files live).
create or replace function public.cloud_telegram_take(p_user uuid, p_by text, p_limit integer default 20)
returns setof public.cloud_telegram_updates
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := public.cloud_caller(p_user);
begin
  if v_user is null then raise exception 'not signed in'; end if;
  if auth.role() <> 'service_role' then
    if p_by <> 'mac' then raise exception 'not allowed'; end if;
    if exists (select 1 from public.cloud_accounts where user_id = v_user and session_until > now()) then return; end if;
  end if;
  return query
  with taken as (
    update public.cloud_telegram_updates u set claimed_by = p_by, claimed_at = now()
    where u.id in (
      select x.id from public.cloud_telegram_updates x
      where x.user_id = v_user and x.claimed_by is null and (p_by = 'mac' or not x.has_file)
      order by x.id limit p_limit for update skip locked
    )
    returning u.*
  ) select * from taken order by id;
end;
$$;

-- ── Cloud sessions ───────────────────────────────────────────────────────────────────────────────
-- Who needs one: Reco Cloud people whose Mac is quiet, with Telegram waiting or open cases to watch
-- mail for.
create or replace function public.cloud_session_targets() returns table (user_id uuid, telegram boolean)
language sql stable security definer set search_path = '' as $$
  select a.user_id,
         exists (select 1 from public.cloud_telegram_updates u where u.user_id = a.user_id and u.claimed_by is null and not u.has_file)
  from public.cloud_accounts a
  where a.settings ->> 'modelsMode' = 'cloud'
    and coalesce((a.settings ->> 'paused')::boolean, false) = false
    and (a.mac_seen_at is null or a.mac_seen_at < now() - interval '10 minutes')
    and (a.session_until is null or a.session_until < now())
    and (
      exists (select 1 from public.cloud_telegram_updates u where u.user_id = a.user_id and u.claimed_by is null and not u.has_file)
      or exists (select 1 from public.cloud_cases c where c.user_id = a.user_id and c.status <> 'resolved' and not c.paused
                 and (jsonb_array_length(coalesce(c.data -> 'allowedDomains', '[]')) > 0 or jsonb_array_length(coalesce(c.data -> 'allowedRecipients', '[]')) > 0))
    );
$$;

-- Starts a session: the person's lock, and leases on every open case nobody else holds.
create or replace function public.cloud_session_start(p_user uuid, p_run text, p_minutes integer, p_mac_stale_minutes integer)
returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_ids text[];
begin
  update public.cloud_accounts set session_until = now() + make_interval(mins => p_minutes), session_run = p_run
  where user_id = p_user
    and (session_until is null or session_until < now())
    and (mac_seen_at is null or mac_seen_at < now() - make_interval(mins => p_mac_stale_minutes));
  if not found then return null; end if;
  with leased as (
    update public.cloud_cases set lease_until = now() + make_interval(mins => p_minutes), lease_run = p_run
    where user_id = p_user and status <> 'resolved' and (lease_until is null or lease_until < now())
    returning id
  ) select coalesce(array_agg(id), '{}') into v_ids from leased;
  return v_ids;
end;
$$;

create or replace function public.cloud_session_end(p_user uuid, p_run text, p_state jsonb default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cloud_cases set lease_until = null, lease_run = null where user_id = p_user and lease_run = p_run;
  update public.cloud_accounts set session_until = null, session_run = null where user_id = p_user and session_run = p_run;
  if p_state is not null then
    update public.cloud_telegram set chat_id = (p_state ->> 'chatId')::bigint, chat_name = p_state ->> 'chatName',
      code = p_state ->> 'code', active_case = p_state ->> 'activeCase', level = p_state ->> 'level', updated_at = now()
    where user_id = p_user;
  end if;
end;
$$;

-- The pg_cron wake-up now also fires for sessions (Telegram waiting, brand mail to watch).
create or replace function public.cloud_anything_due() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.cloud_cases c
    join public.cloud_accounts a on a.user_id = c.user_id
    where c.status = 'waiting' and not c.paused and not c.wait_for_mac
      and c.next_check_at <= now()
      and (c.lease_until is null or c.lease_until < now())
      and (a.mac_seen_at is null or a.mac_seen_at < now() - interval '10 minutes')
      and a.settings ->> 'modelsMode' = 'cloud'
  ) or exists (select 1 from public.cloud_session_targets());
$$;

revoke all on function public.cloud_telegram_save(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.cloud_telegram_forget(uuid) from public, anon, authenticated;
revoke all on function public.cloud_telegram_token(uuid) from public, anon, authenticated;
revoke all on function public.cloud_session_targets() from public, anon, authenticated;
revoke all on function public.cloud_session_start(uuid, text, integer, integer) from public, anon, authenticated;
revoke all on function public.cloud_session_end(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.cloud_telegram_take(uuid, text, integer) from public, anon;
grant execute on function public.cloud_telegram_take(uuid, text, integer) to authenticated, service_role;
grant execute on function public.cloud_telegram_save(uuid, text, text, jsonb) to service_role;
grant execute on function public.cloud_telegram_forget(uuid) to service_role;
grant execute on function public.cloud_telegram_token(uuid) to service_role;
grant execute on function public.cloud_session_targets() to service_role;
grant execute on function public.cloud_session_start(uuid, text, integer, integer) to service_role;
grant execute on function public.cloud_session_end(uuid, text, jsonb) to service_role;
