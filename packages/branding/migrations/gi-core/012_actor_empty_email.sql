-- Review of 011 (14/12/2026, LOW): an empty email (phone accounts of older Auth versions) must not match an empty
-- actor. Same decision otherwise: true or false, never NULL.
create or replace function gi_branding_private.actor_matches(v text, uid uuid, mail text) returns boolean
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(v is not null and uid is not null and (v = uid::text or (nullif(mail, '') is not null and v = mail)), false)
$$;
revoke all on function gi_branding_private.actor_matches(text, uuid, text) from public, anon, authenticated, service_role;
