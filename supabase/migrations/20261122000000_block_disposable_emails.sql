-- No temporary or disposable email addresses. Enforced by Supabase Auth itself, for magic links and
-- email + password sign-ups alike, through the "Before User Created" hook:
--   Dashboard → Authentication → Hooks → Before User Created → Postgres → public.hook_before_user_created
-- Known disposable domains live in a table (add more any time); common patterns are caught too.

create table if not exists public.blocked_email_domains (
  domain text primary key check (domain = lower(domain))
);
alter table public.blocked_email_domains enable row level security; -- no policies: nobody reads it through the API

insert into public.blocked_email_domains (domain) values
  ('10minutemail.com'), ('10minutemail.net'), ('10minutemail.co.uk'), ('20minutemail.com'), ('33mail.com'),
  ('anonbox.net'), ('anonymbox.com'), ('armyspy.com'), ('binkmail.com'), ('bobmail.info'), ('burnermail.io'),
  ('byom.de'), ('chacuo.net'), ('cuvox.de'), ('dayrep.com'), ('deadaddress.com'), ('discard.email'),
  ('discardmail.com'), ('dispostable.com'), ('dropmail.me'), ('einrot.com'), ('emailondeck.com'), ('emailfake.com'),
  ('emailtemporanea.com'), ('fakeinbox.com'), ('fakemail.net'), ('fakemailgenerator.com'), ('fleckens.hu'),
  ('getairmail.com'), ('getnada.com'), ('gishpuppy.com'), ('grr.la'), ('guerrillamail.biz'), ('guerrillamail.com'),
  ('guerrillamail.de'), ('guerrillamail.info'), ('guerrillamail.net'), ('guerrillamail.org'), ('guerrillamailblock.com'),
  ('gustr.com'), ('harakirimail.com'), ('incognitomail.org'), ('inboxbear.com'), ('inboxkitten.com'), ('jetable.org'),
  ('jourrapide.com'), ('mail-temp.com'), ('mail.tm'), ('mail7.io'), ('mailcatch.com'), ('maildrop.cc'),
  ('mailexpire.com'), ('mailinator.com'), ('mailinator.net'), ('mailinator2.com'), ('mailnesia.com'), ('mailpoof.com'),
  ('mailsac.com'), ('mailtemp.info'), ('meltmail.com'), ('mintemail.com'), ('mohmal.com'), ('moakt.com'),
  ('mt2015.com'), ('mvrht.com'), ('mytemp.email'), ('mytrashmail.com'), ('nada.email'), ('noclickemail.com'),
  ('nowmymail.com'), ('one-time.email'), ('owlymail.com'), ('pokemail.net'), ('rhyta.com'), ('sharklasers.com'),
  ('shitmail.me'), ('snapmail.cc'), ('spam4.me'), ('spambox.us'), ('spamgourmet.com'), ('spamex.com'),
  ('superrito.com'), ('teleworm.us'), ('temp-mail.io'), ('temp-mail.org'), ('temp-mail.ru'), ('tempail.com'),
  ('tempinbox.com'), ('tempmail.com'), ('tempmail.dev'), ('tempmail.email'), ('tempmail.net'), ('tempmail.plus'),
  ('tempmailo.com'), ('tempr.email'), ('tempmailaddress.com'), ('throwam.com'), ('throwawaymail.com'),
  ('tmail.ws'), ('tmpmail.net'), ('tmpmail.org'), ('trash-mail.com'), ('trashmail.com'), ('trashmail.de'),
  ('trashmail.net'), ('trbvm.com'), ('vomoto.com'), ('wegwerfmail.de'), ('yopmail.com'), ('yopmail.fr'),
  ('yopmail.net'), ('zetmail.com'), ('tempmailin.com'), ('emailnax.com'), ('linshiyouxiang.net'), ('mailto.plus'),
  ('fexpost.com'), ('fexbox.org'), ('rover.info'), ('inboxes.com'), ('tempm.com'), ('luxusmail.org'),
  ('cmail.club'), ('vjuum.com'), ('laafd.com'), ('txcct.com'), ('qiott.com'), ('smykwb.com'), ('mailshan.com')
on conflict do nothing;

-- Words that only show up in throwaway-mail domains.
create or replace function public.is_disposable_email(addr text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with d as (select lower(split_part(addr, '@', 2)) as domain)
  select exists (
      select 1 from public.blocked_email_domains b, d
      where d.domain = b.domain or d.domain like '%.' || b.domain
    )
    or (select domain from d) ~ '(tempmail|temp-mail|tmpmail|10minute|20minute|throwaway|throwam|guerrilla|mailinator|yopmail|trashmail|trash-mail|disposable|fakeinbox|fakemail|burnermail|spambox|spamgourmet|getnada|sharklasers|maildrop|dispostable|mailnesia|mohmal|emailondeck|minutemail|wegwerf|jetable)';
$$;

-- Auth hook: runs before any account is created. Returning an error object stops the sign-up.
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  addr text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if addr <> '' and public.is_disposable_email(addr) then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 400,
        'message', 'Temporary email addresses can''t be used with Reco. Please use your regular email.'
      )
    );
  end if;
  return '{}'::jsonb;
end;
$$;

-- Only Supabase Auth may run the hook; the check function is for Auth and the server.
grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant execute on function public.is_disposable_email(text) to supabase_auth_admin;
grant select on public.blocked_email_domains to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
revoke execute on function public.is_disposable_email(text) from public, anon, authenticated;
