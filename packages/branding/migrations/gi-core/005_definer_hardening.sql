-- Hardening of the two SECURITY DEFINER functions of 004 (independent review of 13/12/2026, finding confirmed by a
-- failing test before this file). Their search_path was '' (001), and with pg_temp not listed PostgreSQL searches the
-- session's temporary schema FIRST for relation and type names: whoever holds the API password could SET ROLE
-- gi_branding_runtime, create pg_temp.text (a domain whose CHECK runs any function of theirs) and call
-- my_memberships(), whose `::text` casts would then run that code as gi_branding_core_reader, that is, with
-- everything authenticated reaches. With pg_temp listed LAST, catalog types always win; the bodies already qualify
-- every object (core., gi_branding., auth.).
-- Also enforced: the attributes of both roles, even if they existed before 004 created them.

alter role gi_branding_runtime nologin noinherit;
alter role gi_branding_core_reader nologin inherit;

-- ALTER FUNCTION needs the owner: the deployer takes SET on gi_branding_core_reader only for these statements.
grant gi_branding_core_reader to current_user with inherit false, set true;
set local role gi_branding_core_reader;
alter function gi_branding.member_role(text) set search_path = pg_catalog, pg_temp;
alter function gi_branding.my_memberships() set search_path = pg_catalog, pg_temp;
reset role;
revoke set option for gi_branding_core_reader from current_user;

-- The resulting state, checked in the same transaction: any difference aborts the whole file.
do $$
declare
  f text;
  r text;
  bad text[] := array[]::text[];
  expected text[] := array[
    'tenant_theme_pointer:INSERT', 'tenant_theme_pointer:SELECT', 'tenant_theme_pointer:UPDATE',
    'theme_artifact:INSERT', 'theme_artifact:SELECT', 'theme_asset:INSERT', 'theme_asset:SELECT',
    'theme_audit:INSERT', 'theme_audit:SELECT', 'theme_draft:DELETE', 'theme_draft:INSERT', 'theme_draft:SELECT',
    'theme_draft:UPDATE', 'theme_revision:INSERT', 'theme_revision:SELECT'];
  actual text[];
begin
  foreach f in array array['gi_branding.member_role(text)', 'gi_branding.my_memberships()'] loop
    if not coalesce((select proconfig from pg_proc where oid = f::regprocedure) @> array['search_path=pg_catalog, pg_temp'], false) then
      bad := bad || (f || ' search_path is not pg_catalog, pg_temp');
    end if;
    if pg_get_userbyid((select proowner from pg_proc where oid = f::regprocedure)) <> 'gi_branding_core_reader' then bad := bad || (f || ' owner'); end if;
  end loop;
  foreach r in array array['gi_branding_api', 'gi_branding_runtime', 'gi_branding_core_reader'] loop
    if exists (select 1 from pg_roles where rolname = r and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)) then bad := bad || (r || ' has an elevated attribute'); end if;
  end loop;
  if exists (select 1 from pg_roles where rolname in ('gi_branding_runtime', 'gi_branding_core_reader') and rolcanlogin) then bad := bad || 'a NOLOGIN role can log in'::text; end if;
  if exists (select 1 from pg_roles where rolname = 'gi_branding_runtime' and rolinherit) then bad := bad || 'gi_branding_runtime inherits'::text; end if;
  if exists (select 1 from pg_auth_members where member = 'gi_branding_runtime'::regrole) then bad := bad || 'gi_branding_runtime is a member of some role'::text; end if;
  if not exists (select 1 from pg_auth_members where member = 'gi_branding_core_reader'::regrole and roleid = 'authenticated'::regrole and inherit_option) then bad := bad || 'gi_branding_core_reader does not inherit authenticated'::text; end if;
  if exists (select 1 from pg_auth_members where roleid = 'gi_branding_core_reader'::regrole and set_option) then bad := bad || 'someone can SET gi_branding_core_reader'::text; end if;
  select coalesce(array_agg(c.relname || ':' || p.privilege_type order by c.relname, p.privilege_type), array[]::text[]) into actual
  from pg_class c cross join lateral aclexplode(c.relacl) p
  where c.relnamespace = 'gi_branding'::regnamespace and p.grantee = 'gi_branding_runtime'::regrole;
  if actual <> expected then bad := bad || ('gi_branding_runtime table privileges: ' || array_to_string(actual, ',')); end if;
  if cardinality(bad) > 0 then raise exception '005_definer_hardening: %', array_to_string(bad, '; '); end if;
end $$;
