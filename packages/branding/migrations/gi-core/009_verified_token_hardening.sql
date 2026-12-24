-- Hardening of the token verification of 008, after its independent security review (13/12/2026):
--   * Fail closed on NULL. In 008, Auth answering 200 with no "id" (an empty object, null, an array) made the
--     comparison NULL, and "if not verified" does not run for NULL. The decision is now a pure function that
--     returns true or false, never NULL, with its own test: gi_branding_private.auth_accepts().
--   * Only a first-party user session token. Auth accepts any valid user token on /auth/v1/user. After Auth accepts
--     it, its payload must say role and aud "authenticated" and must not carry the client_id of an OAuth client (a
--     third-party application acting for the user is not the user in branding: fail closed).
--   * The request options are pinned by the function itself. http.timeout_msec is a user-settable setting of
--     pgsql-http 1.6 that takes precedence over CURLOPT_TIMEOUT_MS (measured): the caller could shorten it (no
--     identity, which is only a denial of service) or lengthen it. It is now fixed with SET on the function.
--     TLS peer and host checks are pinned too (they are on by default: measured on gi-dev and locally). Redirects:
--     pgsql-http 1.6 follows them and does not let the caller turn that off (measured). The request goes only to
--     the fixed HTTPS Auth URL, so only Auth itself could redirect it, and the answer still has to be 200 with the
--     token's own user id.
--   * The token filter does not depend on standard_conforming_strings: the separator is written as [.].
--   * A read-only transaction (or a hot standby) still gets the identity: the cache write is best effort.
--   * Explicit revokes for the roles that face clients. They hold nothing today (measured on gi-dev and locally:
--     Supabase's default privileges apply to schema public only). The final check covers every privilege on the
--     schema's own tables and functions, not only USAGE on the schema.

revoke all on schema gi_branding_private from anon, authenticated, service_role;
revoke all on all tables in schema gi_branding_private from anon, authenticated, service_role;
revoke all on function gi_branding_private.live_session_user(uuid, uuid) from anon, authenticated, service_role;

-- What Auth answered, and the token payload Auth was asked about: true only for a 200 whose user id is the token's
-- sub, for a first-party user session token. Any other answer, a malformed one included, is false; never NULL.
create function gi_branding_private.auth_accepts(status integer, content text, payload jsonb) returns boolean
language plpgsql immutable set search_path = pg_catalog, pg_temp as $$
declare
  body jsonb;
begin
  if status is distinct from 200 or payload is null or pg_catalog.jsonb_typeof(payload) is distinct from 'object' then
    return false;
  end if;
  body := content::jsonb;
  return pg_catalog.jsonb_typeof(body) = 'object'
     and coalesce(body ->> 'id' = payload ->> 'sub', false)
     and coalesce(payload ->> 'role' = 'authenticated', false)
     and coalesce(payload -> 'aud' = '"authenticated"'::jsonb or payload -> 'aud' @> '["authenticated"]'::jsonb, false)
     and not (payload ? 'client_id');
exception when others then
  return false;
end
$$;
revoke all on function gi_branding_private.auth_accepts(integer, text, jsonb) from public, anon, authenticated, service_role;

-- Loads pgsql-http in this session so that its settings exist: a role that is not superuser cannot fix a setting
-- of a library not loaded yet (a placeholder) on a function.
select gi_branding_private.http_reset_curlopt();

create or replace function gi_branding.session_user_id() returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp
set http.timeout_msec = 4000
set http.keepalive = off as $$
declare
  tok text := pg_catalog.current_setting('gi_branding.access_token', true);
  uuid_re constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  h bytea;
  claims jsonb;
  uid uuid;
  sid uuid;
  payload jsonb;
  seg text;
  ep record;
  res gi_branding_private.http_response;
  exp timestamptz;
  verified boolean := false;
begin
  -- Storage: claims it verified itself, bound to a live session of that user inside the window (006, 007).
  if session_user = 'supabase_storage_admin' then
    claims := nullif(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb;
    if coalesce(claims ->> 'sub' ~* uuid_re and claims ->> 'session_id' ~* uuid_re, false) is not true then
      return null;
    end if;
    return gi_branding_private.live_session_user((claims ->> 'sub')::uuid, (claims ->> 'session_id')::uuid);
  end if;
  if tok is null or pg_catalog.length(tok) > 8192 or tok !~ '^[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]+$' then
    return null;
  end if;
  h := pg_catalog.sha256(pg_catalog.convert_to(tok, 'UTF8'));
  -- Rejected earlier in this transaction: not asked again (one attempt per transaction, not one per row the policies
  -- evaluate). This memo can only deny, so setting it by hand only locks out whoever sets it.
  if pg_catalog.current_setting('gi_branding.rejected_token', true) = pg_catalog.encode(h, 'hex') then
    return null;
  end if;
  select v.user_id, v.session_id into uid, sid from gi_branding_private.verified_token v
   where v.token_sha256 = h and v.expires_at > pg_catalog.now();
  if not found then
    begin
      seg := pg_catalog.translate(pg_catalog.split_part(tok, '.', 2), '-_', '+/');
      seg := seg || pg_catalog.repeat('=', (4 - pg_catalog.length(seg) % 4) % 4);
      payload := pg_catalog.convert_from(pg_catalog.decode(seg, 'base64'), 'UTF8')::jsonb;
      if coalesce(payload ->> 'sub' ~* uuid_re and payload ->> 'session_id' ~* uuid_re
                  and pg_catalog.jsonb_typeof(payload -> 'exp') = 'number', false) then
        exp := pg_catalog.to_timestamp((payload ->> 'exp')::double precision);
        uid := (payload ->> 'sub')::uuid;
        sid := (payload ->> 'session_id')::uuid;
        select e.url, e.publishable_key into ep from gi_branding_private.auth_endpoint e;
        -- Only an unexpired token of a live session inside the window is worth asking Auth about.
        if exp > pg_catalog.now() and ep.url is not null and gi_branding_private.live_session_user(uid, sid) is not null then
          perform gi_branding_private.http_reset_curlopt();
          perform gi_branding_private.http_set_curlopt('CURLOPT_TIMEOUT_MS', '4000');
          perform gi_branding_private.http_set_curlopt('CURLOPT_SSL_VERIFYPEER', '1');
          perform gi_branding_private.http_set_curlopt('CURLOPT_SSL_VERIFYHOST', '2');
          res := gi_branding_private.http((
            'GET', ep.url || '/auth/v1/user',
            array[gi_branding_private.http_header('apikey', ep.publishable_key),
                  gi_branding_private.http_header('Authorization', 'Bearer ' || tok)],
            null, null)::gi_branding_private.http_request);
          verified := gi_branding_private.auth_accepts(res.status, res.content, payload);
        end if;
      end if;
    exception when others then
      -- Auth unreachable, a malformed payload or answer: no identity (fail closed), never an error to the caller.
      verified := false;
    end;
    if verified is not true then
      perform pg_catalog.set_config('gi_branding.rejected_token', pg_catalog.encode(h, 'hex'), true);
      return null;
    end if;
    -- Best effort: a read-only transaction or a standby still gets the identity, only without caching it.
    begin
      delete from gi_branding_private.verified_token v where v.expires_at < pg_catalog.now() - interval '1 hour';
      insert into gi_branding_private.verified_token (token_sha256, user_id, session_id, expires_at)
      values (h, uid, sid, least(exp, pg_catalog.now() + interval '5 minutes'))
      on conflict (token_sha256) do nothing;
    exception when others then
      null;
    end;
  end if;
  -- 006 and 007, on the verified session, every time (also on a cache hit): logout ends the access at once.
  return gi_branding_private.live_session_user(uid, sid);
end
$$;

-- The resulting state, checked in the same transaction: any difference aborts the whole file.
do $$
declare
  bad text;
begin
  select string_agg(coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type, ', ') into bad
    from pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
   where n.nspname = 'gi_branding_private' and a.grantee <> n.nspowner;
  if bad is not null then raise exception 'grants on gi_branding_private: %', bad; end if;
  select string_agg(r.rolname, ', ') into bad from pg_roles r
   where r.rolname in ('gi_branding_api', 'gi_branding_runtime', 'gi_branding_core_reader', 'anon', 'authenticated', 'service_role', 'authenticator')
     and has_schema_privilege(r.oid, 'gi_branding_private', 'usage');
  if bad is not null then raise exception 'roles with USAGE on gi_branding_private: %', bad; end if;
  -- The schema's own tables and functions (not the extension's, which supabase_admin grants to PUBLIC and only the
  -- schema keeps out of reach): no grantee but their owner.
  select string_agg(c.relname || ' ' || coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type, ', ') into bad
    from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
   where c.relnamespace = 'gi_branding_private'::regnamespace and c.relkind in ('r', 'v', 'm', 'p', 'S') and a.grantee <> c.relowner
     and not exists (select 1 from pg_depend d where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');
  if bad is not null then raise exception 'grants on gi_branding_private relations: %', bad; end if;
  select string_agg(p.proname || ' ' || coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type, ', ') into bad
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
   where p.pronamespace = 'gi_branding_private'::regnamespace and a.grantee <> p.proowner
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if bad is not null then raise exception 'grants on gi_branding_private functions: %', bad; end if;
  if not exists (select 1 from pg_proc p join pg_roles o on o.oid = p.proowner
                 where p.oid = 'gi_branding.session_user_id()'::regprocedure and p.prosecdef and o.rolbypassrls
                   and p.proconfig @> array['search_path=pg_catalog, pg_temp', 'http.timeout_msec=4000', 'http.keepalive=off']) then
    raise exception 'gi_branding.session_user_id() lost SECURITY DEFINER, its BYPASSRLS owner, its search_path or its pinned http settings';
  end if;
  select string_agg(coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type || ':' || a.is_grantable, ', ') into bad
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
   where p.oid = 'gi_branding.session_user_id()'::regprocedure and a.grantee <> p.proowner
     and not (a.grantee = 'gi_branding_core_reader'::regrole and a.privilege_type = 'EXECUTE' and not a.is_grantable);
  if bad is not null then raise exception 'unexpected grants on gi_branding.session_user_id(): %', bad; end if;
end $$;
