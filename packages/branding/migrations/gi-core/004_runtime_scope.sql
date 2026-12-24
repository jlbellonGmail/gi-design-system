-- Narrows the branding API from "any authenticated user of the project" to the branding module.
-- Before (003): gi_branding_api could SET ROLE authenticated, so whoever held its password could, with forged
-- claims, read and write everything an authenticated user reaches in the project (core, public, other modules'
-- schemas), not only branding. Now:
--   gi_branding_runtime      NOLOGIN, owns nothing, inherits nothing: the ONLY role gi_branding_api can SET. It has
--                            privileges on the gi_branding tables (under the same tenant + membership policies) and
--                            on the two membership functions, and nothing else in the database.
--   gi_branding_core_reader  NOLOGIN and nobody can SET it: it inherits authenticated and owns member_role() and
--                            my_memberships() as SECURITY DEFINER, so both still read core under core's own row level
--                            security as the claimed user (auth.uid()), exactly as before, while the runtime role gets
--                            no access to core at all. A definer function can never give more than authenticated has.
--   authenticated            keeps only USAGE on the schema and EXECUTE on member_role(), which the Storage policies
--                            of the logo bucket call (Storage runs as authenticated with the user's own token). Its
--                            table privileges here and my_memberships() are revoked.
-- Residual (documented in docs/ROADMAP.md): the runtime role still trusts the claims the API sets, so the password
-- lets its holder act as any user inside branding; it no longer reaches anything outside it.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'gi_branding_runtime') then
    create role gi_branding_runtime nologin noinherit nocreatedb nocreaterole nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'gi_branding_core_reader') then
    create role gi_branding_core_reader nologin inherit nocreatedb nocreaterole nobypassrls;
  end if;
end $$;
grant authenticated to gi_branding_core_reader with inherit true, set false;

-- Definer rights and function privileges first: once the owner changes, the deployer can no longer alter or grant
-- them (a GRANT by a non-owner is only a warning, so the check at the end of this file makes any miss fatal).
alter function gi_branding.member_role(text) security definer;
alter function gi_branding.my_memberships() security definer;
revoke all on function gi_branding.member_role(text), gi_branding.my_memberships() from public, anon;
revoke execute on function gi_branding.my_memberships() from authenticated;
grant execute on function gi_branding.member_role(text), gi_branding.my_memberships() to gi_branding_runtime;

-- Ownership of the membership functions. ALTER OWNER needs SET on the new owner and CREATE on the schema for it;
-- both are granted only for these statements (createrole_self_grant is empty on Supabase) and revoked right after.
-- Only the SET option is revoked: the deployer keeps the ADMIN option it got when creating the role (undeploy drops it).
grant gi_branding_core_reader to current_user with inherit false, set true;
grant create on schema gi_branding to gi_branding_core_reader;
alter function gi_branding.member_role(text) owner to gi_branding_core_reader;
alter function gi_branding.my_memberships() owner to gi_branding_core_reader;
revoke create on schema gi_branding from gi_branding_core_reader;
revoke set option for gi_branding_core_reader from current_user;

-- The runtime role gets exactly what authenticated had here; authenticated loses it.
grant usage on schema gi_branding to gi_branding_runtime;
revoke all on all tables in schema gi_branding from authenticated;
grant select, insert, update, delete on theme_draft to gi_branding_runtime;
grant select, insert on theme_revision, theme_artifact, theme_audit, theme_asset to gi_branding_runtime;
grant select, insert, update on tenant_theme_pointer to gi_branding_runtime;

-- Same membership policies (001), now for the runtime role.
do $$
declare t text;
begin
  foreach t in array array['theme_draft', 'theme_revision', 'theme_artifact', 'tenant_theme_pointer', 'theme_audit', 'theme_asset'] loop
    execute format('alter policy member_read on gi_branding.%I to gi_branding_runtime', t);
    execute format('alter policy admin_insert on gi_branding.%I to gi_branding_runtime', t);
  end loop;
end $$;
alter policy admin_update on theme_draft to gi_branding_runtime;
alter policy admin_delete on theme_draft to gi_branding_runtime;
alter policy admin_update on tenant_theme_pointer to gi_branding_runtime;

-- The API role: SET ROLE gi_branding_runtime only (not inherited, not grantable onwards); authenticated, never again.
revoke authenticated from gi_branding_api;
grant gi_branding_runtime to gi_branding_api with inherit false, set true;

-- The resulting state, checked in the same transaction: any difference aborts the whole file.
do $$
declare
  f text;
  bad text[] := array[]::text[];
begin
  foreach f in array array['gi_branding.member_role(text)', 'gi_branding.my_memberships()'] loop
    if pg_get_userbyid((select proowner from pg_proc where oid = f::regprocedure)) <> 'gi_branding_core_reader' then bad := bad || (f || ' owner'); end if;
    if not (select prosecdef from pg_proc where oid = f::regprocedure) then bad := bad || (f || ' not security definer'); end if;
    if not has_function_privilege('gi_branding_runtime', f, 'execute') then bad := bad || (f || ' not executable by gi_branding_runtime'); end if;
    if has_function_privilege('anon', f, 'execute') then bad := bad || (f || ' executable by anon'); end if;
  end loop;
  if has_function_privilege('authenticated', 'gi_branding.my_memberships()', 'execute') then bad := bad || 'my_memberships executable by authenticated'::text; end if;
  if not has_function_privilege('authenticated', 'gi_branding.member_role(text)', 'execute') then bad := bad || 'member_role not executable by authenticated (Storage policies)'::text; end if;
  if exists (select 1 from pg_class c where c.relnamespace = 'gi_branding'::regnamespace and c.relkind in ('r', 'p', 'v') and has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')) then bad := bad || 'authenticated keeps table privileges'::text; end if;
  if has_schema_privilege('gi_branding_core_reader', 'gi_branding', 'create') then bad := bad || 'gi_branding_core_reader keeps CREATE'::text; end if;
  if exists (select 1 from pg_auth_members a where a.member = 'gi_branding_api'::regrole and a.roleid <> 'gi_branding_runtime'::regrole) then bad := bad || 'gi_branding_api has other memberships'::text; end if;
  if not exists (select 1 from pg_auth_members a where a.member = 'gi_branding_api'::regrole and a.roleid = 'gi_branding_runtime'::regrole and a.set_option and not a.inherit_option and not a.admin_option) then bad := bad || 'gi_branding_api cannot SET gi_branding_runtime'::text; end if;
  if exists (select 1 from pg_auth_members a where a.roleid = 'gi_branding_core_reader'::regrole and a.set_option) then bad := bad || 'someone can SET gi_branding_core_reader'::text; end if;
  if cardinality(bad) > 0 then raise exception '004_runtime_scope: %', array_to_string(bad, '; '); end if;
end $$;
