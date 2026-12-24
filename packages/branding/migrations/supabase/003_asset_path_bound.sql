-- A logo row's storage_path is bound to its own row: <tenant_id>/<asset_id>.<svg|png> by media type, as in
-- gi-core/010. Without it, a row written by direct SQL could point at another tenant's object (the Storage policies
-- and the content hash would still refuse to serve it, but the database should not accept it either).
alter table theme_asset add constraint theme_asset_storage_path_bound check (
  storage_path is null
  or storage_path = tenant_id || '/' || asset_id || case media_type when 'image/png' then '.png' else '.svg' end);
