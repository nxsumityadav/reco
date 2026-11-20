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

--
-- Part 1 of 3: the tables and row-level security. Then paste parts 2 (sync) and 3 (worker).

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
