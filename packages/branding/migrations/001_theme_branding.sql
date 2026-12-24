-- GI branding: drafts, immutable published revisions, content-addressed artifacts, active pointer and audit.
-- Tenant isolation is enforced by Postgres row level security on every table (FORCE: applies to the owner too).
-- The application connects as a non-privileged role and sets app.tenant_id per transaction from the authorized
-- session (set_config(..., true) = transaction-local). On Supabase, replace current_setting('app.tenant_id') by the
-- tenant claim of auth.jwt(); the Supabase variants are in migrations/supabase (Auth, Storage) and migrations/gi-core (GI core).

create table theme_draft (
  id           uuid primary key,
  tenant_id    text not null check (tenant_id ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'),
  spec         jsonb not null,
  created_by   text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index theme_draft_tenant on theme_draft (tenant_id);

create table theme_revision (
  tenant_id      text not null,
  revision       integer not null check (revision >= 1),
  schema_version integer not null,
  token_version  text not null,
  spec_json      jsonb not null,
  manifest       jsonb not null,
  manifest_hash  text not null check (manifest_hash ~ '^sha256-[0-9a-f]{64}$'),
  status         text not null default 'published' check (status = 'published'),
  created_by     text not null,
  created_at     timestamptz not null default now(),
  primary key (tenant_id, revision)
);

create table theme_artifact (
  tenant_id  text not null,
  revision   integer not null,
  path       text not null check (path ~ '^[a-z0-9][a-z0-9.-]{0,127}\.(css|json)$'),
  media_type text not null check (media_type in ('text/css', 'application/json')),
  sha256     text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes      integer not null check (bytes > 0),
  content    text not null,
  primary key (tenant_id, revision, path),
  foreign key (tenant_id, revision) references theme_revision (tenant_id, revision)
);

create table tenant_theme_pointer (
  tenant_id         text primary key,
  active_revision   integer not null,
  previous_revision integer,
  updated_by        text not null,
  updated_at        timestamptz not null default now(),
  foreign key (tenant_id, active_revision) references theme_revision (tenant_id, revision),
  foreign key (tenant_id, previous_revision) references theme_revision (tenant_id, revision)
);

create table theme_audit (
  id        bigint generated always as identity primary key,
  tenant_id text not null,
  actor     text not null,
  action    text not null check (action in ('draft.save', 'preview', 'publish', 'rollback', 'publish.rejected')),
  revision  integer,
  detail    jsonb not null default '{}'::jsonb,
  at        timestamptz not null default now()
);
create index theme_audit_tenant on theme_audit (tenant_id, id);

-- Published revisions and their artifacts are immutable.
create function gi_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'IMMUTABLE: % rows cannot be changed', tg_table_name using errcode = 'P0001';
end $$;
create trigger theme_revision_immutable before update or delete on theme_revision for each row execute function gi_immutable();
create trigger theme_artifact_immutable before update or delete on theme_artifact for each row execute function gi_immutable();
create trigger theme_audit_append_only before update or delete on theme_audit for each row execute function gi_immutable();

-- Row level security.
alter table theme_draft enable row level security;
alter table theme_draft force row level security;
alter table theme_revision enable row level security;
alter table theme_revision force row level security;
alter table theme_artifact enable row level security;
alter table theme_artifact force row level security;
alter table tenant_theme_pointer enable row level security;
alter table tenant_theme_pointer force row level security;
alter table theme_audit enable row level security;
alter table theme_audit force row level security;

create policy tenant_isolation on theme_draft using (tenant_id = current_setting('app.tenant_id', true)) with check (tenant_id = current_setting('app.tenant_id', true));
create policy tenant_isolation on theme_revision using (tenant_id = current_setting('app.tenant_id', true)) with check (tenant_id = current_setting('app.tenant_id', true));
create policy tenant_isolation on theme_artifact using (tenant_id = current_setting('app.tenant_id', true)) with check (tenant_id = current_setting('app.tenant_id', true));
create policy tenant_isolation on tenant_theme_pointer using (tenant_id = current_setting('app.tenant_id', true)) with check (tenant_id = current_setting('app.tenant_id', true));
create policy tenant_isolation on theme_audit using (tenant_id = current_setting('app.tenant_id', true)) with check (tenant_id = current_setting('app.tenant_id', true));

-- Application role: no ownership, no bypass, only the privileges the service uses.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'gi_branding_app') then
    create role gi_branding_app nologin nobypassrls;
  end if;
end $$;
grant select, insert, update, delete on theme_draft to gi_branding_app;
grant select, insert on theme_revision, theme_artifact, theme_audit to gi_branding_app;
grant select, insert, update on tenant_theme_pointer to gi_branding_app;
