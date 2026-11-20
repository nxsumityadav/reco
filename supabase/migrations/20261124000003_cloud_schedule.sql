-- Reco 24/7, part 4: Supabase's own clock wakes the cloud worker on Vercel.
--
-- Every 5 minutes pg_cron checks, here in the database, whether any case is due while its Mac is
-- off. Only then does it call the worker (POST <url>/api/tick) through pg_net, so a quiet night
-- costs nothing on Vercel.
--
-- Before running this, add two secrets in Supabase → Integrations → Vault:
--   reco_cloud_tick_url        https://<your-vercel-project>.vercel.app/api/tick
--   reco_cloud_runner_secret   the same RECO_CLOUD_RUNNER_SECRET as in Edge Functions and Vercel

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- True when the worker has something to do: the same rules as cloud_due_cases / pick.ts.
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
  );
$$;
revoke all on function public.cloud_anything_due() from public, anon, authenticated;

-- Calls the worker when something is due. Reads the URL and secret from the Vault each time.
create or replace function public.cloud_wake_worker() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'reco_cloud_tick_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'reco_cloud_runner_secret');
begin
  if v_url is null or v_secret is null or not public.cloud_anything_due() then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 60000
  );
end;
$$;
revoke all on function public.cloud_wake_worker() from public, anon, authenticated;

select cron.schedule('reco-chase', '*/5 * * * *', 'select public.cloud_wake_worker()');
