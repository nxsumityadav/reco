-- Reco initial schema. Every table is owned by a user and protected by RLS.

create type case_status as enum ('needs_you', 'working', 'waiting', 'resolved', 'closed');
create type case_kind as enum ('warranty', 'refund', 'cancellation', 'replacement', 'other');
create type autonomy_mode as enum ('ask', 'auto_private', 'auto');
create type action_channel as enum ('email', 'x', 'linkedin', 'reddit', 'browser', 'forum');
create type action_status as enum ('pending', 'approved', 'rejected', 'sent', 'failed');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  autonomy autonomy_mode not null default 'ask',
  agents_paused boolean not null default false,
  telemetry boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  brand text not null,
  kind case_kind not null default 'other',
  status case_status not null default 'working',
  stage smallint not null default 0,
  autonomy autonomy_mode, -- null = use profile default
  amount_paise bigint,
  order_ref text,
  allowed_recipients text[] not null default '{}', -- pinned; agent can't add from untrusted input
  next_check_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cases_user_idx on public.cases (user_id, updated_at desc);
create index cases_next_check_idx on public.cases (next_check_at) where status in ('waiting', 'working');

-- Append-only timeline + audit log.
create table public.case_events (
  id bigint generated always as identity primary key,
  case_id uuid not null references public.cases (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null, -- user_message | agent_message | email_sent | reply_received | ...
  channel action_channel,
  body jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index case_events_case_idx on public.case_events (case_id, created_at);

create table public.actions (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.cases (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  channel action_channel not null,
  status action_status not null default 'pending',
  is_public boolean not null default false,
  payload jsonb not null, -- to, subject, body, site, fields...
  reason text,
  thread_id text, -- LangGraph thread to resume on approval
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index actions_pending_idx on public.actions (user_id) where status = 'pending';

-- Markdown memory files, like CLAUDE.md / MEMORY.md.
create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  path text not null check (path ~ '^[a-z0-9][a-z0-9_\-/]*\.md$' or path = 'MEMORY.md'),
  content text not null default '',
  updated_by text not null default 'agent', -- agent | user
  updated_at timestamptz not null default now(),
  unique (user_id, path)
);

-- Bring-your-own model key. The secret itself lives in Supabase Vault; we keep only its id.
create table public.model_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  provider text not null check (provider in ('anthropic', 'openai', 'google', 'openrouter')),
  model text,
  vault_secret_id uuid not null,
  last4 text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.cases enable row level security;
alter table public.case_events enable row level security;
alter table public.actions enable row level security;
alter table public.memories enable row level security;
alter table public.model_keys enable row level security;

create policy "own profile" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "own cases" on public.cases for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "read own events" on public.case_events for select using (user_id = auth.uid());
create policy "own actions read" on public.actions for select using (user_id = auth.uid());
create policy "own memories" on public.memories for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own key metadata" on public.model_keys for select using (user_id = auth.uid());
-- Events, action decisions and keys are written by the API with the service role only,
-- so the desktop app can't forge an "approved" or "sent" record.

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.memories (user_id, path, content, updated_by)
  values (new.id, 'MEMORY.md', E'# Memory index\n', 'agent');
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
