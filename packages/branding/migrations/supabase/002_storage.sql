-- Tenant logos in Supabase Storage: private bucket, one folder per tenant (<tenant>/<sha256>.<ext>), objects
-- immutable (no update or delete policy). Reading needs a membership of that tenant; uploading needs branding-admin.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gi-tenant-assets', 'gi-tenant-assets', false, 262144, array['image/svg+xml', 'image/png'])
on conflict (id) do nothing;

create policy gi_tenant_assets_read on storage.objects for select to authenticated
  using (bucket_id = 'gi-tenant-assets' and public.gi_member_role((storage.foldername(name))[1]) is not null);
create policy gi_tenant_assets_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gi-tenant-assets'
    and name ~ '^[a-z0-9-]+/[0-9a-f]{64}\.(svg|png)$'
    and public.gi_member_role((storage.foldername(name))[1]) = 'branding-admin'
  );
