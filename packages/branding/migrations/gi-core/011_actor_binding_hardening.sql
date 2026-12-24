-- Hardening of 010 after its independent security review (14/12/2026):
--   * Fail closed on NULL. In 010, a verified user without an email (phone, anonymous or SSO accounts) made the check
--     NULL ("v = id or v = NULL"), and the trigger let any actor through. The decision is now a pure function that
--     returns true or false, never NULL, with its own test: gi_branding_private.actor_matches().
--   * Updates keep the attribution: an admin may still edit a draft another admin of the tenant created (the service
--     always allowed it, and the audit records who edited), but created_by cannot be rewritten by an update. The
--     pointer's updated_by names whoever moves it, on insert and on update.
--   * The API role's stored defaults are reset also per database (ALTER ROLE ... IN DATABASE ... SET is open to
--     the role itself), keeping exactly statement_timeout = 8 s of 003.
-- Measured: session_replication_role (which would skip these triggers) is superuser-only and no branding role,
-- authenticated or postgres holds SET on it (has_parameter_privilege, local and gi-dev); the test asserts it.

create function gi_branding_private.actor_matches(v text, uid uuid, mail text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(v is not null and uid is not null and (v = uid::text or (mail is not null and v = mail)), false)
$$;
revoke all on function gi_branding_private.actor_matches(text, uuid, text) from public, anon, authenticated, service_role;

create or replace function gi_branding_private.bind_actor() returns trigger language plpgsql security definer
set search_path = pg_catalog, pg_temp as $$
declare
  col constant text := tg_argv[0];
  v text := pg_catalog.to_jsonb(new) ->> col;
  uid uuid;
  mail text;
begin
  if session_user <> 'gi_branding_api' then
    return new;
  end if;
  -- An update keeps who created the row; the editor is recorded by the audit entry of the same transaction.
  if tg_op = 'UPDATE' and col = 'created_by' then
    if v is distinct from (pg_catalog.to_jsonb(old) ->> col) then
      raise exception 'ACTOR: % cannot be rewritten', col using errcode = '42501';
    end if;
    return new;
  end if;
  uid := gi_branding.session_user_id();
  if uid is not null then
    select u.email into mail from auth.users u where u.id = uid;
  end if;
  if gi_branding_private.actor_matches(v, uid, mail) is not true then
    raise exception 'ACTOR: % must name the verified user', col using errcode = '42501';
  end if;
  return new;
end
$$;

do $$
begin
  execute pg_catalog.format('alter role gi_branding_api in database %I reset all', pg_catalog.current_database());
end $$;
alter role gi_branding_api reset all;
alter role gi_branding_api set statement_timeout = '8s';

do $$
declare
  bad text;
begin
  select string_agg(p.proname || ' ' || coalesce(nullif(a.grantee, 0)::regrole::text, 'PUBLIC') || ':' || a.privilege_type, ', ') into bad
    from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
   where p.pronamespace = 'gi_branding_private'::regnamespace and a.grantee <> p.proowner
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e');
  if bad is not null then raise exception 'grants on gi_branding_private functions: %', bad; end if;
  select string_agg(r.rolname, ', ') into bad from pg_roles r
   where r.rolname in ('gi_branding_api', 'gi_branding_runtime', 'authenticated', 'anon', 'service_role')
     and has_parameter_privilege(r.oid, 'session_replication_role', 'SET');
  if bad is not null then raise exception 'roles that can set session_replication_role: %', bad; end if;
end $$;
