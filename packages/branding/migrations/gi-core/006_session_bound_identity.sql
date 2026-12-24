-- Identity bound to a live Supabase Auth session (13/12/2026). Until 005 the membership functions trusted the
-- claims in request.jwt.claims (auth.uid()): whoever held the API password could SET ROLE gi_branding_runtime, claim
-- any user and act as that user inside branding, in any tenant. The database cannot verify the token itself (gi-dev
-- Auth signs ES256; pgjwt is HMAC only and pgcrypto has no ECDSA), but it can check what the token stands for: every
-- Supabase access token carries session_id, Auth keeps that session in auth.sessions until logout, expiry or
-- revocation, and neither the API role nor the runtime role can read that table. So the user is now the owner of the
-- claimed session, and only while that session is alive and belongs to the claimed sub:
--   * forging a user needs one of that user's live session ids, which only that user's tokens carry;
--   * logging out (or Auth revoking the session) ends the access at once, also for a token not yet expired.
-- auth.uid() is not used for the identity: it also accepts the legacy setting request.jwt.claim.sub. Core's own row
-- level security still runs as the claims say; the explicit filter on the session's user is what binds the rows.
-- A missing or malformed session_id is no identity (no error): the functions then return nothing.
--
-- Who reads auth.sessions: the table belongs to supabase_auth_admin and has row level security on with no policy,
-- so only a BYPASSRLS role reads it, and USAGE on schema auth cannot be re-granted by the deployer. The narrowest
-- reader is therefore one function owned by the deployer (postgres on Supabase, which bypasses RLS) that returns
-- only the user id of the claimed live session, executable only by gi_branding_core_reader (the owner of the two
-- membership functions). Fixed search_path with pg_temp last, as in 005; its body names only catalog objects and
-- auth.sessions.

create function gi_branding.session_user_id() returns uuid language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select s.user_id
  from auth.sessions s,
       (select nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::pg_catalog.jsonb as c) claims
  where s.id = case when claims.c ->> 'session_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then (claims.c ->> 'session_id')::pg_catalog.uuid end
    and s.user_id::pg_catalog.text = claims.c ->> 'sub'
    and (s.not_after is null or s.not_after > pg_catalog.now())
$$;
revoke all on function gi_branding.session_user_id() from public, anon, authenticated;
grant execute on function gi_branding.session_user_id() to gi_branding_core_reader;

-- CREATE OR REPLACE needs the owner and CREATE on the schema: both only for these two statements.
grant gi_branding_core_reader to current_user with inherit false, set true;
grant create on schema gi_branding to gi_branding_core_reader;
set local role gi_branding_core_reader;

create or replace function gi_branding.member_role(t text) returns text language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select case when bool_or(coalesce(r.permission_codes ? 'branding:manage', false)) then 'branding-admin' else 'viewer' end
  from core.memberships m
  join core.user_profiles u on u.id = m.user_id
  join core.tenants tn on tn.id = m.tenant_id
  left join core.membership_roles mr on mr.membership_id = m.id
  left join core.roles r on r.id = mr.role_id and r.active and r.tenant_id = m.tenant_id
  where m.tenant_id::text = t and m.active and u.active and tn.active
    and u.external_subject = (select gi_branding.session_user_id()::text)
  having count(*) > 0
$$;

create or replace function gi_branding.my_memberships() returns table (tenant_id text, role text, tenant_name text)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select tn.id::text, gi_branding.member_role(tn.id::text), tn.name
  from core.memberships m
  join core.user_profiles u on u.id = m.user_id
  join core.tenants tn on tn.id = m.tenant_id
  where m.active and u.active and tn.active
    and u.external_subject = (select gi_branding.session_user_id()::text)
  order by tn.name, tn.id
$$;

reset role;
revoke create on schema gi_branding from gi_branding_core_reader;
revoke set option for gi_branding_core_reader from current_user;

-- The resulting state, checked in the same transaction: any difference aborts the whole file.
do $$
declare
  f text;
  r text;
begin
  if has_schema_privilege('gi_branding_core_reader', 'gi_branding', 'create') then
    raise exception 'gi_branding_core_reader kept CREATE on gi_branding';
  end if;
  -- The session reader: SECURITY DEFINER of a role that bypasses RLS, fixed search_path, callable only by core_reader.
  if not exists (select 1 from pg_proc p join pg_roles o on o.oid = p.proowner
                 where p.oid = 'gi_branding.session_user_id()'::regprocedure and p.prosecdef and o.rolbypassrls
                   and p.proconfig @> array['search_path=pg_catalog, pg_temp']) then
    raise exception 'gi_branding.session_user_id() is not a SECURITY DEFINER of a BYPASSRLS role with a fixed search_path';
  end if;
  if not has_function_privilege('gi_branding_core_reader', 'gi_branding.session_user_id()', 'execute') then
    raise exception 'gi_branding_core_reader cannot call session_user_id()';
  end if;
  foreach r in array array['gi_branding_runtime', 'gi_branding_api', 'authenticated', 'anon', 'public'] loop
    if r <> 'public' and not exists (select 1 from pg_roles where rolname = r) then continue; end if;
    if r = 'public' then
      if exists (select 1 from aclexplode((select proacl from pg_proc where oid = 'gi_branding.session_user_id()'::regprocedure)) a where a.grantee = 0) then
        raise exception 'PUBLIC can call session_user_id()';
      end if;
    elsif has_function_privilege(r, 'gi_branding.session_user_id()', 'execute') then
      raise exception '% can call session_user_id()', r;
    elsif has_table_privilege(r, 'auth.sessions', 'select') then
      raise exception '% can read auth.sessions', r;
    end if;
  end loop;
  foreach f in array array['gi_branding.member_role(text)', 'gi_branding.my_memberships()'] loop
    if not exists (select 1 from pg_proc p where p.oid = f::regprocedure and p.prosecdef
                   and pg_get_userbyid(p.proowner) = 'gi_branding_core_reader'
                   and p.proconfig @> array['search_path=pg_catalog, pg_temp']
                   and p.prosrc like '%gi_branding.session_user_id()%' and p.prosrc not like '%auth.uid()%') then
      raise exception '% is not the session-bound SECURITY DEFINER function owned by gi_branding_core_reader', f;
    end if;
  end loop;
  if not has_function_privilege('gi_branding_runtime', 'gi_branding.my_memberships()', 'execute')
     or not has_function_privilege('authenticated', 'gi_branding.member_role(text)', 'execute')
     or has_function_privilege('authenticated', 'gi_branding.my_memberships()', 'execute') then
    raise exception 'function grants changed';
  end if;
end $$;
