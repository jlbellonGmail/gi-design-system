-- Tenant logos in Supabase Storage for the GI core variant: own private bucket, one folder per tenant
-- (<tenant uuid>/<sha256>.<ext>), objects immutable (no update or delete policy). Reading needs an active core
-- membership of that tenant; uploading needs branding:manage. Public URLs serve nothing (bucket not public).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('gi-branding-assets', 'gi-branding-assets', false, 262144, array['image/svg+xml', 'image/png'])
on conflict (id) do nothing;

create policy gi_branding_assets_read on storage.objects for select to authenticated
  using (bucket_id = 'gi-branding-assets' and gi_branding.member_role((storage.foldername(name))[1]) is not null);
create policy gi_branding_assets_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'gi-branding-assets'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{64}\.(svg|png)$'
    and gi_branding.member_role((storage.foldername(name))[1]) = 'branding-admin'
  );
