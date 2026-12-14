-- Identity from a token that Supabase Auth itself verified (13/12/2026). Since 006 and 007 the identity was the owner
-- of the live Auth session named by the claims, but the claims are set by whoever holds the API password: with that
-- password and another user's sub and session_id (both in the payload of any of that user's tokens, even an expired
-- one) the database could not tell the difference. Now the API hands the database the access token itself, in the
-- transaction setting gi_branding.access_token, and the identity comes only from that token after Auth accepted it:
--   * the database cannot verify ES256 itself (pgjwt is HMAC only, pgcrypto has no ECDSA), so it asks Auth, which
--     checks the signature, the expiry and that the session still exists (GET /auth/v1/user), through the free
--     pgsql-http extension;
--   * the user is the token's sub (it must equal the id Auth returns) and the session is the token's session_id;
--     request.jwt.claims no longer counts for the identity;
--   * 006 and 007 still apply on top: a live session of that user, inside the token window, within not_after.
-- Without a token Auth accepts there is no identity (no error): the membership functions return nothing.
-- Core's own row level security still reads request.jwt.claims (as since 004): the API sets the claims and the token
-- of the same verified user, and any mismatch between them gives nothing.
-- One exception, by login role: Storage (session user supabase_storage_admin) verifies the user's JWT itself before it
-- sets the claims its policies run with (002: member_role on the logo bucket). There the claims stand, under the same
-- 006 and 007 checks. session_user cannot be changed without superuser, so the API role cannot take that path.
-- Auth is asked only for a live session inside the window (checked first in auth.sessions), so made-up tokens of dead
-- or unknown sessions cost no request.
--
-- Isolation of the extension: pgsql-http lets its caller make outbound HTTP requests. Installed by supabase_admin, its
-- functions are executable by PUBLIC and the deployer cannot revoke that grant. So it lives in its own schema,
-- gi_branding_private, on which nobody but the deployer has USAGE: no other role can name those functions. The same
-- schema keeps the Auth endpoint (public URL and publishable key, set by the deploy script per target) and a cache of
-- verified tokens keyed by their SHA-256, so Auth is asked once per token and five minutes at most, not once per row.
-- The cache cannot be forged: only the deployer writes it, and a hit needs the token itself (its hash is the key).
-- Header injection: only a token of three base64url segments (at most 8 KiB) reaches the request.

create schema gi_branding_private;
revoke all on schema gi_branding_private from public;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'http') then
    raise exception 'extension http already exists (schema %): gi-core/008 needs it alone in gi_branding_private',
      (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'http');
  end if;
end $$;
create extension http with schema gi_branding_private;

create table gi_branding_private.auth_endpoint (
  singleton boolean primary key default true check (singleton),
  -- HTTPS, except the local stack's Auth gateway reached over its own Docker network.
  url text not null check (url ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$' or url ~ '^http://supabase_kong_[a-z0-9_-]+:8000$'),
  publishable_key text not null check (publishable_key ~ '^[A-Za-z0-9._-]+$')
);
create table gi_branding_private.verified_token (
  token_sha256 bytea primary key,
  user_id uuid not null,
  session_id uuid not null,
  expires_at timestamptz not null
);
create index verified_token_expires on gi_branding_private.verified_token (expires_at);
revoke all on all tables in schema gi_branding_private from public;

-- 006 and 007 as one check: the session exists, belongs to that user, is within not_after and inside the token
-- window (created or refreshed less than the JWT lifetime, 3600 s, ago; refreshed_at is a timestamp kept in UTC).
create function gi_branding_private.live_session_user(uid uuid, sid uuid) returns uuid language sql stable
set search_path = pg_catalog, pg_temp as $$
  select s.user_id from auth.sessions s
   where s.id = sid and s.user_id = uid
     and (s.not_after is null or s.not_after > pg_catalog.now())
     and greatest(s.created_at, s.updated_at, pg_catalog.timezone('UTC', s.refreshed_at))
         > pg_catalog.now() - pg_catalog.make_interval(secs => 3600)
$$;
revoke all on function gi_branding_private.live_session_user(uuid, uuid) from public;

-- The API role's own sessions are bounded (its holder could otherwise exhaust the database's connections).
alter role gi_branding_api connection limit 30;

create or replace function gi_branding.session_user_id() returns uuid language plpgsql volatile security definer
set search_path = pg_catalog, pg_temp as $$
declare
  tok text := pg_catalog.current_setting('gi_branding.access_token', true);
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
    if claims ->> 'sub' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or claims ->> 'session_id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return null;
    end if;
    uid := (claims ->> 'sub')::uuid;
    sid := (claims ->> 'session_id')::uuid;
    return gi_branding_private.live_session_user(uid, sid);
  end if;
  if tok is null or pg_catalog.length(tok) > 8192 or tok !~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' then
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
      if payload ->> 'sub' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and payload ->> 'session_id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         and pg_catalog.jsonb_typeof(payload -> 'exp') = 'number' then
        exp := pg_catalog.to_timestamp((payload ->> 'exp')::double precision);
        uid := (payload ->> 'sub')::uuid;
        sid := (payload ->> 'session_id')::uuid;
        select e.url, e.publishable_key into ep from gi_branding_private.auth_endpoint e;
        -- Only an unexpired token of a live session inside the window is worth asking Auth about.
        if exp > pg_catalog.now() and ep.url is not null and gi_branding_private.live_session_user(uid, sid) is not null then
          perform gi_branding_private.http_set_curlopt('CURLOPT_TIMEOUT_MS', '4000');
          res := gi_branding_private.http((
            'GET', ep.url || '/auth/v1/user',
            array[gi_branding_private.http_header('apikey', ep.publishable_key),
                  gi_branding_private.http_header('Authorization', 'Bearer ' || tok)],
            null, null)::gi_branding_private.http_request);
          verified := res.status = 200 and (res.content::jsonb ->> 'id') = (payload ->> 'sub');
        end if;
      end if;
    exception when others then
      -- Auth unreachable, a malformed payload or answer: no identity (fail closed), never an error to the caller.
      verified := false;
    end;
    if not verified then
      perform pg_catalog.set_config('gi_branding.rejected_token', pg_catalog.encode(h, 'hex'), true);
      return null;
    end if;
    delete from gi_branding_private.verified_token v where v.expires_at < pg_catalog.now() - interval '1 hour';
    insert into gi_branding_private.verified_token (token_sha256, user_id, session_id, expires_at)
    values (h, uid, sid, least(exp, pg_catalog.now() + interval '5 minutes'))
    on conflict (token_sha256) do nothing;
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
  -- Only the deployer reaches the private schema (and with it the http functions, the endpoint and the cache).
  -- Its ACL names only its owner. (pg_read_all_data also gives USAGE on every schema; the check below covers who
  -- would inherit that.)
  select string_agg(coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type, ', ') into bad
    from pg_namespace n, aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
   where n.nspname = 'gi_branding_private' and a.grantee <> n.nspowner;
  if bad is not null then raise exception 'grants on gi_branding_private: %', bad; end if;
  -- None of the roles that face clients or the API reaches it, by grant or by membership.
  select string_agg(r.rolname, ', ') into bad from pg_roles r
   where r.rolname in ('gi_branding_api', 'gi_branding_runtime', 'gi_branding_core_reader', 'anon', 'authenticated', 'service_role', 'authenticator')
     and has_schema_privilege(r.oid, 'gi_branding_private', 'usage');
  if bad is not null then raise exception 'roles with USAGE on gi_branding_private: %', bad; end if;
  if (select n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'http') <> 'gi_branding_private' then
    raise exception 'extension http is not in gi_branding_private';
  end if;
  -- The session reader keeps its owner, SECURITY DEFINER, search_path and its only grantee.
  if not exists (select 1 from pg_proc p join pg_roles o on o.oid = p.proowner
                 where p.oid = 'gi_branding.session_user_id()'::regprocedure and p.prosecdef and o.rolbypassrls
                   and p.proconfig @> array['search_path=pg_catalog, pg_temp']) then
    raise exception 'gi_branding.session_user_id() lost SECURITY DEFINER, its BYPASSRLS owner or its search_path';
  end if;
  select string_agg(coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type || ':' || a.is_grantable, ', ') into bad
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
   where p.oid = 'gi_branding.session_user_id()'::regprocedure and a.grantee <> p.proowner
     and not (a.grantee = 'gi_branding_core_reader'::regrole and a.privilege_type = 'EXECUTE' and not a.is_grantable);
  if bad is not null then raise exception 'unexpected grants on gi_branding.session_user_id(): %', bad; end if;
end $$;
