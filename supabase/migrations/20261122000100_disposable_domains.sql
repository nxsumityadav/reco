-- Temporary-email block, part 2: a faster check (exact lookups of the domain and its parents).
-- The ~56k throwaway domains from mailchecker load in the next files (…0101 to …0108), small
-- enough to paste into the SQL editor one at a time. Regenerate the list with supabase/scripts/disposable-domains.mjs.

create or replace function public.is_disposable_email(addr text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- The domain and every parent of it (a.b.mailinator.com → b.mailinator.com → mailinator.com),
  -- each looked up exactly, so the check stays fast with tens of thousands of domains.
  with d as (select lower(split_part(addr, '@', 2)) as domain),
  parts as (select string_to_array((select domain from d), '.') as a),
  suffixes as (
    select array_to_string(a[i:array_length(a, 1)], '.') as s
    from parts, generate_subscripts(a, 1) as i
    where i < array_length(a, 1)
  )
  select exists (select 1 from public.blocked_email_domains b where b.domain in (select s from suffixes))
    or (select domain from d) ~ '(tempmail|temp-mail|tmpmail|10minute|20minute|throwaway|throwam|guerrilla|mailinator|yopmail|trashmail|trash-mail|disposable|fakeinbox|fakemail|burnermail|spambox|spamgourmet|getnada|sharklasers|maildrop|dispostable|mailnesia|mohmal|emailondeck|minutemail|wegwerf|jetable)';
$$;

revoke execute on function public.is_disposable_email(text) from public, anon, authenticated;
grant execute on function public.is_disposable_email(text) to supabase_auth_admin;
