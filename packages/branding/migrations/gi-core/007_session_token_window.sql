-- Session window (independent review of 006, 13/12/2026). 006 accepted a session while its auth.sessions row lived,
-- and a session nobody signs out of outlives its access tokens: with the API password, the sub and session_id copied
-- from an EXPIRED token were enough. Auth issues an access token only when it creates or refreshes the session
-- (created_at, refreshed_at, updated_at move then), and each token lives the project's JWT expiry: 3600 s in gi-dev and
-- in the local stack (measured 13/12/2026, exp - iat of real tokens). So a session counts only while one of its tokens
-- can still be valid: issued less than 3600 s ago. If Auth's JWT expiry is ever raised, this window fails closed
-- (access ends before the token does) until it is updated here.
-- The branding API never refreshes (it keeps no refresh token), so its sessions end for the database one hour after
-- sign-in, as its cookie does.

create or replace function gi_branding.session_user_id() returns uuid language sql stable security definer
set search_path = pg_catalog, pg_temp as $$
  select s.user_id
  from auth.sessions s,
       (select nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::pg_catalog.jsonb as c) claims
  where s.id = case when claims.c ->> 'session_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                    then (claims.c ->> 'session_id')::pg_catalog.uuid end
    and s.user_id::pg_catalog.text = claims.c ->> 'sub'
    and (s.not_after is null or s.not_after > pg_catalog.now())
    -- refreshed_at is stored without time zone, in UTC
    and greatest(s.created_at, s.updated_at, pg_catalog.timezone('UTC', s.refreshed_at))
        > pg_catalog.now() - pg_catalog.make_interval(secs => 3600)
$$;

-- The resulting state, checked in the same transaction: any difference aborts the whole file.
do $$
declare
  extra text;
begin
  if not exists (select 1 from pg_proc p join pg_roles o on o.oid = p.proowner
                 where p.oid = 'gi_branding.session_user_id()'::regprocedure and p.prosecdef and o.rolbypassrls
                   and p.proconfig @> array['search_path=pg_catalog, pg_temp']
                   and p.prosrc like '%make_interval(secs => 3600)%') then
    raise exception 'gi_branding.session_user_id() is not the windowed SECURITY DEFINER of a BYPASSRLS role';
  end if;
  -- Its whole ACL: the owner and gi_branding_core_reader, nobody else (default privileges included).
  select string_agg(coalesce(pg_get_userbyid(nullif(a.grantee, 0)), 'PUBLIC'), ', ') into extra
  from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'gi_branding.session_user_id()'::regprocedure
    and a.grantee <> p.proowner and a.grantee <> 'gi_branding_core_reader'::regrole;
  if extra is not null then raise exception 'session_user_id() is executable by %', extra; end if;
  -- Nobody can SET ROLE gi_branding_core_reader (the deployer's temporary SET option of 004-006 is gone).
  if exists (select 1 from pg_auth_members where roleid = 'gi_branding_core_reader'::regrole and set_option) then
    raise exception 'some role can SET ROLE gi_branding_core_reader';
  end if;
end $$;
