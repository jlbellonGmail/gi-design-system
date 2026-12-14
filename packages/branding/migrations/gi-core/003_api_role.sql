-- Runtime role of the branding API. It owns nothing and inherits nothing: its only power is SET ROLE authenticated,
-- after the API has verified the user's session with Supabase Auth and set that user's claims (request.jwt.claims),
-- so every statement runs under the same policies as the end user. Created without LOGIN: the deploy enables login
-- with a password generated on the operator's machine (never versioned, never printed).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'gi_branding_api') then
    create role gi_branding_api nologin noinherit nocreatedb nocreaterole nobypassrls;
  end if;
end $$;
grant authenticated to gi_branding_api with inherit false, set true;
alter role gi_branding_api set statement_timeout = '8s';
