-- Reco 24/7, part 2 of 3: what the Mac calls with the person's session (heartbeat, push, pull);
-- the worker calls push and pull too, with the service role, naming the person.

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

revoke all on function public.cloud_mark_case(uuid, text, text, text, boolean) from public, anon;
grant execute on function public.cloud_mark_case(uuid, text, text, text, boolean) to authenticated, service_role;
grant execute on function public.cloud_push_case(uuid, text, bigint, jsonb, jsonb, jsonb, jsonb, jsonb, text, boolean) to authenticated, service_role;
grant execute on function public.cloud_pull_case(uuid, text) to authenticated, service_role;
