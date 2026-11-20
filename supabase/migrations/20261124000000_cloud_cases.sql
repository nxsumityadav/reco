-- Reco 24/7: a cloud copy of each person's cases, so Trigger.dev can keep chasing them while the
-- Mac is off. The Mac's runner is the source of truth while it's on: it pushes every change and
-- beats a heartbeat each minute. When the heartbeat goes stale, the `reco-chase` task picks up due
-- cases, leases them, runs the same agent and writes the results back; the Mac pulls them on start.
--
-- Shapes follow apps/runner/src/store.ts (CaseRow, ThreadRow, FileRow) and are stored as jsonb so the
-- app can grow without a migration per field. What never comes here:
--   * vault values (phone, address, PIN, email): the Mac scrubs them to {{vault.x}} before pushing;
--   * the bytes or text of the person's own files: only their names and sizes (Reco's own drafts
--     keep their text, like the rest of the conversation).
--
-- Everything is per person with RLS. The Mac writes with the person's own session; the worker uses
-- the service role and names the person explicitly (p_user). Leases, run counts and the daily cap
-- can only be written by the service role, so nobody can lift their own limits.

-- ── Per person ───────────────────────────────────────────────────────────────────────────────────
create table public.cloud_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  mac_seen_at timestamptz,                       -- the Mac runner's heartbeat
  settings jsonb not null default '{}',          -- Settings from the Mac (no secrets)
  brands jsonb,                                  -- the person's brand directory, null = Reco's seed
  vault_fields text[] not null default '{}',     -- which vault fields are filled in on the Mac (names only)
  updated_at timestamptz not null default now()
);

-- ── Cases ────────────────────────────────────────────────────────────────────────────────────────
create table public.cloud_cases (
  user_id uuid not null references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  data jsonb not null,                           -- CaseRow
  -- Filled from `data` by the trigger below, for picking due cases without reading the json.
  status text not null default 'working',
  next_check_at timestamptz,
  paused boolean not null default false,
  wait_for_mac boolean not null default false,   -- a step needs the vault: only the Mac may run it
  rev bigint not null default 1,                 -- bumped on every write; optimistic concurrency
  updated_by text not null default 'mac' check (updated_by in ('mac', 'cloud')),
  updated_at timestamptz not null default now(),
  lease_until timestamptz,                       -- a cloud run is working on it until then
  lease_run text,                                -- which run holds the lease
  primary key (user_id, id)
);
create index cloud_cases_due_idx on public.cloud_cases (next_check_at)
  where status = 'waiting' and not paused and not wait_for_mac;

create or replace function public.cloud_cases_derive() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.status := coalesce(new.data ->> 'status', 'working');
  new.next_check_at := nullif(new.data ->> 'nextCheckAt', '')::timestamptz;
  new.paused := coalesce((new.data ->> 'paused')::boolean, false);
  new.wait_for_mac := coalesce((new.data ->> 'waitForMac')::boolean, false);
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.rev := old.rev + 1;
  end if;
  return new;
end;
$$;
create trigger cloud_cases_derive before insert or update of data on public.cloud_cases
  for each row execute function public.cloud_cases_derive();

-- What the person sees in each case, one row per ThreadRow.
create table public.cloud_thread_rows (
  user_id uuid not null,
  case_id text not null,
  id text not null,
  at timestamptz not null,
  data jsonb not null,                           -- ThreadRow
  updated_at timestamptz not null default now(),
  primary key (user_id, case_id, id),
  foreign key (user_id, case_id) references public.cloud_cases (user_id, id) on delete cascade
);
create index cloud_thread_rows_order_idx on public.cloud_thread_rows (user_id, case_id, at);

-- File metadata. `text` only for Reco's own drafts (origin 'reco'); never the person's uploads.
create table public.cloud_files (
  user_id uuid not null,
  id text not null,
  case_id text not null,
  name text not null,
  kind text not null,
  origin text not null check (origin in ('you', 'reco')),
  size bigint not null default 0,
  remote text,                                   -- key in the person's own file storage, if any
  text text check (origin = 'reco' or text is null),
  created_at timestamptz not null,
  primary key (user_id, id),
  foreign key (user_id, case_id) references public.cloud_cases (user_id, id) on delete cascade
);

-- The agent's LangGraph state for the case (latest checkpoint and its pending writes), so a run
-- paused in the cloud resumes on the Mac and the other way round. Vault values already scrubbed.
create table public.cloud_checkpoints (
  user_id uuid not null,
  case_id text not null,
  state jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, case_id),
  foreign key (user_id, case_id) references public.cloud_cases (user_id, id) on delete cascade
);

-- The case's audit log (every tool call), append-only. The cloud needs today's sends to keep the
-- per-case daily cap; the Mac gets back what the cloud did.
create table public.cloud_audit (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  case_id text not null,
  source text not null check (source in ('mac', 'cloud')),
  line jsonb not null,                           -- {"at": …, "kind": …, …}
  at timestamptz not null default now(),
  foreign key (user_id, case_id) references public.cloud_cases (user_id, id) on delete cascade
);
create index cloud_audit_case_idx on public.cloud_audit (user_id, case_id, at);

-- Every cloud run, for the per-person daily cap and for history.
create table public.cloud_runs (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  case_id text not null,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  outcome text,                                  -- done | needs_you | waiting_for_mac | failed | released
  error text
);
create index cloud_runs_user_day_idx on public.cloud_runs (user_id, day);

-- ── Row-level security ───────────────────────────────────────────────────────────────────────────
alter table public.cloud_accounts enable row level security;
alter table public.cloud_cases enable row level security;
alter table public.cloud_thread_rows enable row level security;
alter table public.cloud_files enable row level security;
alter table public.cloud_checkpoints enable row level security;
alter table public.cloud_audit enable row level security;
alter table public.cloud_runs enable row level security;

create policy "own account" on public.cloud_accounts for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own cases" on public.cloud_cases for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.cloud_thread_rows for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own files" on public.cloud_files for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own checkpoints" on public.cloud_checkpoints for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "read own audit" on public.cloud_audit for select using (user_id = auth.uid());
create policy "add own audit" on public.cloud_audit for insert with check (user_id = auth.uid() and source = 'mac');
create policy "read own runs" on public.cloud_runs for select using (user_id = auth.uid());

-- The lease belongs to the worker: people may change a case's data, nothing else on the row.
-- (A column-level revoke doesn't override Supabase's table-level grant, so grant back only `data`.)
revoke update on public.cloud_cases from authenticated, anon;
grant update (data) on public.cloud_cases to authenticated;

-- ── Who is calling ───────────────────────────────────────────────────────────────────────────────
-- The signed-in person, or for the service role (the Trigger.dev worker) the person it names.
create or replace function public.cloud_caller(p_user uuid) returns uuid
language sql stable set search_path = '' as $$
  select case when auth.role() = 'service_role' then p_user else auth.uid() end;
$$;

-- ── The Mac's heartbeat, with the settings the cloud needs. Server time, so a Mac's clock can't lie.
create or replace function public.cloud_heartbeat(p_settings jsonb, p_brands jsonb, p_vault_fields text[], p_mac boolean default true)
returns void
language sql security invoker set search_path = '' as $$
  insert into public.cloud_accounts as a (user_id, mac_seen_at, settings, brands, vault_fields, updated_at)
  values (auth.uid(), case when p_mac then now() end, coalesce(p_settings, '{}'), p_brands, coalesce(p_vault_fields, '{}'), now())
  on conflict (user_id) do update set
    mac_seen_at = case when p_mac then now() else a.mac_seen_at end,
    settings = excluded.settings, brands = excluded.brands, vault_fields = excluded.vault_fields, updated_at = now();
$$;
grant execute on function public.cloud_heartbeat(jsonb, jsonb, text[], boolean) to authenticated;

-- ── Push: one case and everything that changed in it, atomically ─────────────────────────────────
-- p_base_rev is the rev the caller last saw (null for a case it has never synced). If the cloud copy
-- moved on since, nothing is written and the caller pulls, merges and pushes again. While a cloud
-- run holds the lease, only that run (p_lease_run) may write.
create or replace function public.cloud_push_case(
  p_user uuid,
  p_id text,
  p_base_rev bigint,
  p_data jsonb,
  p_rows jsonb default '[]',          -- [{id, at, data}]
  p_files jsonb default '[]',         -- [{id, name, kind, origin, size, remote, text, created_at}]
  p_checkpoint jsonb default null,    -- null = unchanged
  p_audit jsonb default '[]',         -- [line, …]
  p_lease_run text default null,
  p_release boolean default false
) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := public.cloud_caller(p_user);
  v_by text := case when auth.role() = 'service_role' then 'cloud' else 'mac' end;
  cur public.cloud_cases%rowtype;
  v_rev bigint;
begin
  if v_user is null then raise exception 'not signed in'; end if;

  select * into cur from public.cloud_cases where user_id = v_user and id = p_id for update;
  if found then
    if cur.lease_until > now() and cur.lease_run is distinct from p_lease_run then
      return jsonb_build_object('ok', false, 'reason', 'leased', 'rev', cur.rev);
    end if;
    if p_base_rev is distinct from cur.rev then
      return jsonb_build_object('ok', false, 'reason', 'conflict', 'rev', cur.rev);
    end if;
    update public.cloud_cases set data = p_data where user_id = v_user and id = p_id returning rev into v_rev;
    -- updated_by / lease are not writable by people, so set them through a definer helper.
    perform public.cloud_mark_case(v_user, p_id, v_by, p_lease_run, p_release);
  else
    if p_base_rev is not null then
      -- The caller synced this case before and it's gone from the cloud: someone deleted it.
      return jsonb_build_object('ok', false, 'reason', 'deleted', 'rev', 0);
    end if;
    insert into public.cloud_cases (user_id, id, data, updated_by) values (v_user, p_id, p_data, v_by) returning rev into v_rev;
  end if;

  insert into public.cloud_thread_rows (user_id, case_id, id, at, data)
  select v_user, p_id, r ->> 'id', (r ->> 'at')::timestamptz, r -> 'data' from jsonb_array_elements(p_rows) r
  on conflict (user_id, case_id, id) do update set at = excluded.at, data = excluded.data, updated_at = now();

  insert into public.cloud_files (user_id, id, case_id, name, kind, origin, size, remote, text, created_at)
  select v_user, f ->> 'id', p_id, f ->> 'name', f ->> 'kind', f ->> 'origin', coalesce((f ->> 'size')::bigint, 0), f ->> 'remote',
         case when f ->> 'origin' = 'reco' then f ->> 'text' end, (f ->> 'created_at')::timestamptz
  from jsonb_array_elements(p_files) f
  on conflict (user_id, id) do update set case_id = excluded.case_id, name = excluded.name, kind = excluded.kind,
    size = excluded.size, remote = excluded.remote, text = excluded.text;

  if p_checkpoint is not null then
    insert into public.cloud_checkpoints (user_id, case_id, state) values (v_user, p_id, p_checkpoint)
    on conflict (user_id, case_id) do update set state = excluded.state, updated_at = now();
  end if;

  insert into public.cloud_audit (user_id, case_id, source, line, at)
  select v_user, p_id, case when v_by = 'cloud' then 'cloud' else 'mac' end, l, coalesce((l ->> 'at')::timestamptz, now())
  from jsonb_array_elements(p_audit) l;

  select rev into v_rev from public.cloud_cases where user_id = v_user and id = p_id;
  return jsonb_build_object('ok', true, 'rev', v_rev);
end;
$$;

-- Sets who wrote last and releases the lease. Definer, because people can't write those columns;
-- only callable from cloud_push_case's checks above (and by the service role).
create or replace function public.cloud_mark_case(p_user uuid, p_id text, p_by text, p_lease_run text, p_release boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is distinct from public.cloud_caller(p_user) then raise exception 'not yours'; end if;
  -- People (the Mac) only ever mark their own writes; the lease is the worker's to let go.
  if auth.role() <> 'service_role' and (p_by <> 'mac' or p_release) then raise exception 'not allowed'; end if;
  update public.cloud_cases set
    updated_by = p_by,
    lease_until = case when p_release and lease_run = p_lease_run then null else lease_until end,
    lease_run = case when p_release and lease_run = p_lease_run then null else lease_run end
  where user_id = p_user and id = p_id;
end;
$$;

-- ── Pull: one case with its thread, files, checkpoint and the last two days of audit ────────────
create or replace function public.cloud_pull_case(p_user uuid, p_id text) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id,
    'rev', c.rev,
    'updated_by', c.updated_by,
    'lease_until', c.lease_until,
    'data', c.data,
    'rows', coalesce((select jsonb_agg(r.data order by r.at, r.id) from public.cloud_thread_rows r where r.user_id = c.user_id and r.case_id = c.id), '[]'),
    'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'case_id', f.case_id, 'name', f.name, 'kind', f.kind, 'origin', f.origin, 'size', f.size, 'remote', f.remote, 'text', f.text, 'created_at', f.created_at) order by f.created_at)
                       from public.cloud_files f where f.user_id = c.user_id and f.case_id = c.id), '[]'),
    'checkpoint', (select k.state from public.cloud_checkpoints k where k.user_id = c.user_id and k.case_id = c.id),
    'audit', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'source', a.source, 'line', a.line) order by a.id)
                       from public.cloud_audit a where a.user_id = c.user_id and a.case_id = c.id and a.at > now() - interval '2 days'), '[]')
  )
  from public.cloud_cases c
  where c.user_id = public.cloud_caller(p_user) and c.id = p_id;
$$;

-- ── The worker: due cases, claiming one, finishing a run ─────────────────────────────────────────
-- Candidates only; apps/runner/src/cloud/pick.ts makes the final choice (heartbeat, daily cap,
-- fairness) and cloud_claim_case re-checks everything atomically.
create or replace function public.cloud_due_cases(p_limit integer default 50) returns table (
  user_id uuid, id text, next_check_at timestamptz, rev bigint, lease_until timestamptz,
  mac_seen_at timestamptz, settings jsonb, runs_today integer
)
language sql stable security definer set search_path = '' as $$
  select c.user_id, c.id, c.next_check_at, c.rev, c.lease_until, a.mac_seen_at, a.settings,
         (select count(*)::integer from public.cloud_runs r where r.user_id = c.user_id and r.day = (now() at time zone 'Asia/Kolkata')::date)
  from public.cloud_cases c
  join public.cloud_accounts a on a.user_id = c.user_id
  where c.status = 'waiting' and not c.paused and not c.wait_for_mac
    and c.next_check_at <= now()
    and (c.lease_until is null or c.lease_until < now())
  order by c.next_check_at
  limit p_limit;
$$;

-- Takes the lease on one case if it's still due, unleased, the Mac is still away and the person
-- is under today's cap. Returns the case's rev, or null if someone else got there first.
create or replace function public.cloud_claim_case(
  p_user uuid, p_id text, p_run text, p_lease_minutes integer, p_mac_stale_minutes integer, p_daily_runs integer
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_rev bigint;
  v_runs integer;
  v_seen timestamptz;
begin
  -- One claim at a time per person, so two workers can't both slip under the cap.
  perform pg_advisory_xact_lock(hashtext('cloud_claim:' || p_user::text));
  select mac_seen_at into v_seen from public.cloud_accounts where user_id = p_user;
  if v_seen is not null and v_seen > now() - make_interval(mins => p_mac_stale_minutes) then return null; end if;
  select count(*) into v_runs from public.cloud_runs where user_id = p_user and day = (now() at time zone 'Asia/Kolkata')::date;
  if v_runs >= p_daily_runs then return null; end if;

  update public.cloud_cases set lease_until = now() + make_interval(mins => p_lease_minutes), lease_run = p_run
  where user_id = p_user and id = p_id
    and status = 'waiting' and not paused and not wait_for_mac
    and next_check_at <= now()
    and (lease_until is null or lease_until < now())
  returning rev into v_rev;
  if v_rev is null then return null; end if;

  insert into public.cloud_runs (id, user_id, case_id) values (p_run, p_user, p_id);
  return v_rev;
end;
$$;

-- Ends a run: records how it went and lets go of the lease (also when the push never happened).
create or replace function public.cloud_finish_run(p_run text, p_outcome text, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.cloud_runs set finished_at = now(), outcome = p_outcome, error = left(p_error, 500) where id = p_run;
  update public.cloud_cases set lease_until = null, lease_run = null where lease_run = p_run;
end;
$$;

revoke all on function public.cloud_mark_case(uuid, text, text, text, boolean) from public, anon;
revoke all on function public.cloud_due_cases(integer) from public, anon, authenticated;
revoke all on function public.cloud_claim_case(uuid, text, text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.cloud_finish_run(text, text, text) from public, anon, authenticated;
grant execute on function public.cloud_mark_case(uuid, text, text, text, boolean) to authenticated, service_role;
grant execute on function public.cloud_push_case(uuid, text, bigint, jsonb, jsonb, jsonb, jsonb, jsonb, text, boolean) to authenticated, service_role;
grant execute on function public.cloud_pull_case(uuid, text) to authenticated, service_role;
grant execute on function public.cloud_due_cases(integer) to service_role;
grant execute on function public.cloud_claim_case(uuid, text, text, integer, integer, integer) to service_role;
grant execute on function public.cloud_finish_run(text, text, text) to service_role;
