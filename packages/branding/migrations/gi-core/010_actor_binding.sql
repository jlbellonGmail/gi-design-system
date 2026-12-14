-- Residual risk of 008/009, closed where the database can close it (14/12/2026):
--   * The actor is no longer free text. Through the API role, created_by (drafts, revisions, assets), updated_by
--     (active pointer) and actor (audit) must name the user of the verified token: its Auth user id or its email
--     (the API records user.email ?? user.id). A real admin holding the API password who writes by SQL can no
--     longer attribute a draft, a publication or an audit entry to someone else, nor leave it unattributed.
--     Other login roles (the deployer, Supabase's own) are not bound: they do not act for an end user.
--   * A logo's storage_path is bound to its row: <tenant_id>/<asset_id>.<svg|png> by media type, as the Storage
--     adapter writes it. A row of one tenant cannot point at another tenant's object or another asset.
-- What the database cannot check stays a stated residual risk: the contrast and the compiled artifacts of a revision
-- written by SQL (the compiler is the service; the theme engine does not re-check contrast on load).

create function gi_branding_private.bind_actor() returns trigger language plpgsql security definer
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
  uid := gi_branding.session_user_id();
  if uid is not null then
    select u.email into mail from auth.users u where u.id = uid;
  end if;
  if uid is null or v is null or not (v = uid::text or v = mail) then
    raise exception 'ACTOR: % must name the verified user', col using errcode = '42501';
  end if;
  return new;
end
$$;
revoke all on function gi_branding_private.bind_actor() from public, anon, authenticated, service_role;

create trigger theme_draft_actor before insert or update on gi_branding.theme_draft
  for each row execute function gi_branding_private.bind_actor('created_by');
create trigger theme_revision_actor before insert on gi_branding.theme_revision
  for each row execute function gi_branding_private.bind_actor('created_by');
create trigger theme_asset_actor before insert on gi_branding.theme_asset
  for each row execute function gi_branding_private.bind_actor('created_by');
create trigger tenant_theme_pointer_actor before insert or update on gi_branding.tenant_theme_pointer
  for each row execute function gi_branding_private.bind_actor('updated_by');
create trigger theme_audit_actor before insert on gi_branding.theme_audit
  for each row execute function gi_branding_private.bind_actor('actor');

alter table gi_branding.theme_asset add constraint theme_asset_storage_path_bound check (
  storage_path is null
  or storage_path = tenant_id || '/' || asset_id || case media_type when 'image/png' then '.png' else '.svg' end);

-- The API role's limit of 30 connections (008) and exactly its stored default of 003 (statement_timeout 8 s): the
-- deploy restores them each time and the tests read them back (the role can change its own defaults; this restores
-- and detects, it cannot forbid).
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
  if (select count(*) from pg_trigger t where t.tgname like '%\_actor' and t.tgfoid = 'gi_branding_private.bind_actor()'::regprocedure and not t.tgisinternal) <> 5 then
    raise exception 'actor binding triggers missing';
  end if;
end $$;
