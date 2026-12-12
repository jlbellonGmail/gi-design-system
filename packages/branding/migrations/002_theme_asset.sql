-- Tenant brand assets (logos): content-addressed (asset_id = SHA-256 of the bytes) and immutable. The bytes are
-- stored inline (content) or in an external blob store such as Supabase Storage (storage_path), never both.
create table theme_asset (
  tenant_id    text not null check (tenant_id ~ '^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$'),
  asset_id     text not null check (asset_id ~ '^[0-9a-f]{64}$'),
  media_type   text not null check (media_type in ('image/svg+xml', 'image/png')),
  bytes        integer not null check (bytes between 1 and 262144),
  content      bytea,
  storage_path text check (storage_path ~ '^[a-z0-9-]+/[0-9a-f]{64}\.(svg|png)$'),
  created_by   text not null,
  created_at   timestamptz not null default now(),
  primary key (tenant_id, asset_id),
  check ((content is null) <> (storage_path is null)),
  check (content is null or octet_length(content) = bytes)
);
create trigger theme_asset_immutable before update or delete on theme_asset for each row execute function gi_immutable();
alter table theme_asset enable row level security;
alter table theme_asset force row level security;
create policy tenant_isolation on theme_asset using (tenant_id = current_setting('app.tenant_id', true)) with check (tenant_id = current_setting('app.tenant_id', true));
grant select, insert on theme_asset to gi_branding_app;

alter table theme_audit drop constraint theme_audit_action_check;
alter table theme_audit add constraint theme_audit_action_check check (action in ('draft.save', 'preview', 'publish', 'rollback', 'publish.rejected', 'asset.upload'));
