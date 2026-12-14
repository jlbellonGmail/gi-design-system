-- DISPOSABLE replica of the part of the GI core module that branding reads, for validating the gi-core variant on
-- the local Supabase stack before touching gi-dev. Owned by the core module, not by this repository: taken from the
-- gi-dev schema (tables, keys, foreign keys, row level security and grants of core.tenants, user_profiles,
-- memberships, roles, membership_roles and permissions as of 2026-12-08) and compared read-only against the live
-- project by scripts/gi-core/contract-check.mjs. Never applied to gi-dev. Idempotent.
create schema if not exists core;

create table if not exists core.tenants (
  id uuid default gen_random_uuid() not null primary key,
  name text not null,
  active boolean default true not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  constraint organizations_name_check check (length(btrim(name)) > 0)
);
create table if not exists core.user_profiles (
  id uuid default gen_random_uuid() not null primary key,
  external_subject text not null unique,
  display_name text not null,
  active boolean default true not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  constraint user_profiles_display_name_check check (length(btrim(display_name)) > 0)
);
create table if not exists core.memberships (
  id uuid default gen_random_uuid() not null primary key,
  user_id uuid not null references core.user_profiles (id) on delete cascade,
  tenant_id uuid not null references core.tenants (id) on delete cascade,
  active boolean default true not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique (user_id, tenant_id)
);
create table if not exists core.roles (
  id uuid default gen_random_uuid() not null primary key,
  tenant_id uuid not null references core.tenants (id) on delete cascade,
  name text not null,
  permission_codes jsonb default '[]'::jsonb not null,
  active boolean default true not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique (tenant_id, name),
  constraint roles_name_check check (length(btrim(name)) > 0),
  constraint roles_permission_codes_check check (jsonb_typeof(permission_codes) = 'array')
);
create table if not exists core.membership_roles (
  id uuid default gen_random_uuid() not null primary key,
  membership_id uuid not null references core.memberships (id) on delete cascade,
  role_id uuid not null references core.roles (id) on delete cascade,
  created_at timestamptz default now() not null,
  unique (membership_id, role_id)
);
create table if not exists core.permissions (
  id uuid default gen_random_uuid() not null,
  code text not null primary key,
  description text not null,
  active boolean default true not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  constraint permissions_code_format check (code ~ '^[^[:space:]:]+:[^[:space:]:]+$')
);

alter table core.tenants enable row level security;
alter table core.user_profiles enable row level security;
alter table core.memberships enable row level security;
alter table core.roles enable row level security;
alter table core.membership_roles enable row level security;
alter table core.permissions enable row level security;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'core' and tablename = 'tenants') then
    create policy tenants_member_read on core.tenants for select to authenticated using (exists (select 1
      from core.memberships m join core.user_profiles u on u.id = m.user_id
      where m.tenant_id = tenants.id and m.active and u.external_subject = (auth.uid())::text and u.active));
    create policy profiles_self_read on core.user_profiles for select to authenticated using (external_subject = (auth.uid())::text);
    create policy memberships_self_read on core.memberships for select to authenticated using (exists (select 1
      from core.user_profiles u where u.id = memberships.user_id and u.external_subject = (auth.uid())::text));
    create policy roles_member_read on core.roles for select to authenticated using (exists (select 1
      from core.memberships m join core.user_profiles u on u.id = m.user_id
      where m.tenant_id = roles.tenant_id and m.active and u.external_subject = (auth.uid())::text));
    create policy membership_roles_member_read on core.membership_roles for select to authenticated using (exists (select 1
      from core.memberships m join core.user_profiles u on u.id = m.user_id
      where m.id = membership_roles.membership_id and m.active and u.external_subject = (auth.uid())::text));
    create policy permissions_authenticated_read on core.permissions for select to authenticated using (active);
  end if;
end $$;

grant usage on schema core to authenticated, service_role, anon;
grant select on core.tenants, core.user_profiles, core.memberships, core.roles, core.membership_roles, core.permissions to authenticated, anon;
grant all on core.tenants, core.user_profiles, core.memberships, core.roles, core.membership_roles, core.permissions to service_role;
