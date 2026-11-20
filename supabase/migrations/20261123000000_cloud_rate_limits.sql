-- Reco Cloud spends on a paid Sarvam account, so every request counts against hard limits:
-- per person per minute, for the whole service per minute, and a total ₹ cap per day.

create table if not exists public.cloud_rate (
  bucket text not null,          -- a user id, or 'all' for the whole service
  minute timestamptz not null,   -- the minute this count is for
  n integer not null default 0,
  primary key (bucket, minute)
);
alter table public.cloud_rate enable row level security; -- no policies: only the server touches it

-- Counts one request in `bucket` for the current minute. True if it's within `p_limit`.
create or replace function public.cloud_rate_hit(p_bucket text, p_limit integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  m timestamptz := date_trunc('minute', now());
  used integer;
begin
  insert into public.cloud_rate (bucket, minute, n) values (p_bucket, m, 1)
  on conflict (bucket, minute) do update set n = cloud_rate.n + 1
  returning n into used;
  -- Keep the table small: drop counts older than an hour, now and then.
  if random() < 0.02 then
    delete from public.cloud_rate where minute < now() - interval '1 hour';
  end if;
  return used <= p_limit;
end;
$$;

-- What all of Reco Cloud has spent today (India's date), in ₹.
create or replace function public.cloud_spent_today()
returns numeric
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(inr), 0) from public.cloud_usage where day = (now() at time zone 'Asia/Kolkata')::date;
$$;

revoke all on function public.cloud_rate_hit(text, integer) from public, anon, authenticated;
revoke all on function public.cloud_spent_today() from public, anon, authenticated;
grant execute on function public.cloud_rate_hit(text, integer) to service_role;
grant execute on function public.cloud_spent_today() to service_role;
grant execute on function public.record_cloud_usage(uuid, bigint, bigint, bigint, numeric) to service_role;
