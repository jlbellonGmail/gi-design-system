-- Supabase variant (applied after the base migrations, only on Supabase). Tenant isolation is bound to the real
-- end user: the API runs each transaction as role `authenticated` with the verified JWT claims of the session
-- (request.jwt.claims), and every policy requires both the session tenant (app.tenant_id) and a membership of
-- auth.uid() in that tenant. Writes require the branding-admin membership. Memberships are managed by an
-- administrator (service role or the database owner), never by the end user.

create table gi_tenant_member (
  tenant_id  text not null check (tenant_id ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'),
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       text not null check (role in ('branding-admin', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
alter table gi_tenant_member enable row level security;
alter table gi_tenant_member force row level security;
create policy own_memberships on gi_tenant_member for select to authenticated using (user_id = auth.uid());

-- Role of the current user in a tenant (null when not a member). SECURITY INVOKER: it sees only the caller's rows.
create function public.gi_member_role(t text) returns text language sql stable security invoker set search_path = '' as $$
  select m.role from public.gi_tenant_member m where m.tenant_id = t and m.user_id = auth.uid()
$$;

-- Supabase grants every new table in public to anon and authenticated by default (and PostgREST exposes them):
-- start from nothing and grant only what the service uses, to authenticated only.
revoke all on gi_schema_migrations, gi_tenant_member, theme_draft, theme_revision, theme_artifact, tenant_theme_pointer, theme_audit, theme_asset from anon, authenticated;
alter table gi_schema_migrations enable row level security;
grant select on gi_tenant_member to authenticated;
grant select, insert, update, delete on theme_draft to authenticated;
grant select, insert on theme_revision, theme_artifact, theme_audit, theme_asset to authenticated;
grant select, insert, update on tenant_theme_pointer to authenticated;
grant execute on function public.gi_member_role(text) to authenticated;
revoke execute on function public.gi_member_role(text) from anon, public;

-- The base policies stay for the server-side role gi_branding_app (PGlite and plain Postgres deployments).
alter policy tenant_isolation on theme_draft to gi_branding_app;
alter policy tenant_isolation on theme_revision to gi_branding_app;
alter policy tenant_isolation on theme_artifact to gi_branding_app;
alter policy tenant_isolation on tenant_theme_pointer to gi_branding_app;
alter policy tenant_isolation on theme_audit to gi_branding_app;
alter policy tenant_isolation on theme_asset to gi_branding_app;

do $$
declare t text;
begin
  foreach t in array array['theme_draft', 'theme_revision', 'theme_artifact', 'tenant_theme_pointer', 'theme_audit', 'theme_asset'] loop
    execute format($p$create policy member_read on %I for select to authenticated
      using (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) is not null)$p$, t);
    execute format($p$create policy admin_insert on %I for insert to authenticated
      with check (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) = 'branding-admin')$p$, t);
  end loop;
end $$;
create policy admin_update on theme_draft for update to authenticated
  using (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) = 'branding-admin')
  with check (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) = 'branding-admin');
create policy admin_delete on theme_draft for delete to authenticated
  using (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) = 'branding-admin');
create policy admin_update on tenant_theme_pointer for update to authenticated
  using (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) = 'branding-admin')
  with check (tenant_id = current_setting('app.tenant_id', true) and public.gi_member_role(tenant_id) = 'branding-admin');
