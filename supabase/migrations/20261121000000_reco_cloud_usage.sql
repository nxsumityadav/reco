-- Reco Cloud: what each person spent today on Reco's own AI key, so the free plan can cap it.
-- Written only by the reco-cloud Edge Function (service role); people can read their own rows.

create table public.cloud_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  input_tokens bigint not null default 0,
  cached_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  inr numeric(12, 4) not null default 0,
  calls integer not null default 0,
  primary key (user_id, day)
);

alter table public.cloud_usage enable row level security;

create policy "read own usage" on public.cloud_usage
  for select using (auth.uid() = user_id);

-- Adds one call's usage atomically. Called by the Edge Function with the service role.
create or replace function public.record_cloud_usage(p_user uuid, p_input bigint, p_cached bigint, p_output bigint, p_inr numeric)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.cloud_usage (user_id, input_tokens, cached_tokens, output_tokens, inr, calls)
  values (p_user, p_input, p_cached, p_output, p_inr, 1)
  on conflict (user_id, day) do update set
    input_tokens = cloud_usage.input_tokens + excluded.input_tokens,
    cached_tokens = cloud_usage.cached_tokens + excluded.cached_tokens,
    output_tokens = cloud_usage.output_tokens + excluded.output_tokens,
    inr = cloud_usage.inr + excluded.inr,
    calls = cloud_usage.calls + 1;
$$;

revoke all on function public.record_cloud_usage(uuid, bigint, bigint, bigint, numeric) from public, anon, authenticated;
