-- Reco 24/7, part 3 of 3: what only the Trigger.dev worker (service role) calls.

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

revoke all on function public.cloud_due_cases(integer) from public, anon, authenticated;
revoke all on function public.cloud_claim_case(uuid, text, text, integer, integer, integer) from public, anon, authenticated;
revoke all on function public.cloud_finish_run(text, text, text) from public, anon, authenticated;
grant execute on function public.cloud_due_cases(integer) to service_role;
grant execute on function public.cloud_claim_case(uuid, text, text, integer, integer, integer) to service_role;
grant execute on function public.cloud_finish_run(text, text, text) to service_role;
