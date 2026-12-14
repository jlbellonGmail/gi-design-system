-- GI core variant (Supabase gi-dev and its disposable replica). Applied after the base migrations, inside the
-- dedicated schema gi_branding (the deploy sets search_path to it, so the base files create their tables there and
-- not in public, which PostgREST exposes). Memberships and roles are NOT duplicated: they come from the existing GI
-- core module (core.tenants, core.user_profiles, core.memberships, core.membership_roles, core.roles), read under
-- core's own row level security as the end user. Writing a brand requires the permission code 'branding:manage'
-- in one of the user's active roles of that tenant; any other active membership can only read.
-- Contract used from core (verified read-only against gi-dev by scripts/gi-core/contract-check.mjs):
--   user_profiles.external_subject = auth.uid()::text, memberships(user_id, tenant_id, active),
--   membership_roles(membership_id, role_id), roles(id, tenant_id, permission_codes jsonb array, active),
--   tenants(id, name, active), permissions(code, description, active).

-- The permission this module declares in core's catalog (format '<module>:<action>', core.permissions_code_format).
insert into core.permissions (code, description)
values ('branding:manage', 'Administrar la marca del tenant: borrador, vista previa, logo, publicación y restauración (GI Design System).')
on conflict (code) do nothing;

-- Role of the current user in a tenant: 'branding-admin', 'viewer' or null when not an active member.
-- SECURITY INVOKER: it reads core as the caller, so core's policies decide what the caller can see.
-- tenant_id is core's uuid in its canonical text form (lowercase), which the base tables' tenant_id check accepts.
create function gi_branding.member_role(t text) returns text language sql stable security invoker set search_path = '' as $$
  select case when bool_or(coalesce(r.permission_codes ? 'branding:manage', false)) then 'branding-admin' else 'viewer' end
  from core.memberships m
  join core.user_profiles u on u.id = m.user_id
  join core.tenants tn on tn.id = m.tenant_id
  left join core.membership_roles mr on mr.membership_id = m.id
  left join core.roles r on r.id = mr.role_id and r.active and r.tenant_id = m.tenant_id
  where m.tenant_id::text = t and m.active and u.active and tn.active and u.external_subject = (select auth.uid())::text
  having count(*) > 0
$$;

-- The current user's tenants with the role this module derives and the tenant's display name.
create function gi_branding.my_memberships() returns table (tenant_id text, role text, tenant_name text)
language sql stable security invoker set search_path = '' as $$
  select tn.id::text, gi_branding.member_role(tn.id::text), tn.name
  from core.memberships m
  join core.user_profiles u on u.id = m.user_id
  join core.tenants tn on tn.id = m.tenant_id
  where m.active and u.active and tn.active and u.external_subject = (select auth.uid())::text
  order by tn.name, tn.id
$$;

-- Nothing is granted to anon. authenticated gets only what the service uses; the schema is not exposed by PostgREST.
revoke all on schema gi_branding from public, anon;
grant usage on schema gi_branding to authenticated;
revoke all on all tables in schema gi_branding from public, anon, authenticated;
revoke all on all functions in schema gi_branding from public, anon, authenticated;
alter table gi_schema_migrations enable row level security;
alter table gi_schema_migrations force row level security;
grant select, insert, update, delete on theme_draft to authenticated;
grant select, insert on theme_revision, theme_artifact, theme_audit, theme_asset to authenticated;
grant select, insert, update on tenant_theme_pointer to authenticated;
grant execute on function gi_branding.member_role(text), gi_branding.my_memberships() to authenticated;

-- The base policies stay for the server-side role gi_branding_app (plain Postgres deployments).
alter policy tenant_isolation on theme_draft to gi_branding_app;
alter policy tenant_isolation on theme_revision to gi_branding_app;
alter policy tenant_isolation on theme_artifact to gi_branding_app;
alter policy tenant_isolation on tenant_theme_pointer to gi_branding_app;
alter policy tenant_isolation on theme_audit to gi_branding_app;
alter policy tenant_isolation on theme_asset to gi_branding_app;

-- Every row needs the session tenant (app.tenant_id, set per transaction by the service) AND a core membership of
-- auth.uid() in that tenant; inserts and updates need branding:manage.
do $$
declare t text;
begin
  foreach t in array array['theme_draft', 'theme_revision', 'theme_artifact', 'tenant_theme_pointer', 'theme_audit', 'theme_asset'] loop
    execute format($p$create policy member_read on gi_branding.%I for select to authenticated
      using (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) is not null)$p$, t);
    execute format($p$create policy admin_insert on gi_branding.%I for insert to authenticated
      with check (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) = 'branding-admin')$p$, t);
  end loop;
end $$;
create policy admin_update on theme_draft for update to authenticated
  using (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) = 'branding-admin')
  with check (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) = 'branding-admin');
create policy admin_delete on theme_draft for delete to authenticated
  using (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) = 'branding-admin');
create policy admin_update on tenant_theme_pointer for update to authenticated
  using (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) = 'branding-admin')
  with check (tenant_id = current_setting('app.tenant_id', true) and gi_branding.member_role(tenant_id) = 'branding-admin');
