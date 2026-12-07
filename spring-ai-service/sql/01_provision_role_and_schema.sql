-- ============================================================================
-- 01_provision_role_and_schema.sql
-- Privileged provisioning script (run as database owner, e.g. postgres in
-- Supabase SQL Editor).
--
-- Replace <STRONG_PASSWORD> before executing. Never commit real passwords.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smart_dairy_ai_user') THEN
    CREATE ROLE smart_dairy_ai_user
      LOGIN
      PASSWORD '<STRONG_PASSWORD>'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS ai_assistant;

-- Restrict default search_path of the AI runtime role to ai_assistant only
ALTER ROLE smart_dairy_ai_user SET search_path = ai_assistant;

-- Explicitly deny access to business tables in public schema
REVOKE ALL ON SCHEMA public FROM smart_dairy_ai_user;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM smart_dairy_ai_user;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM smart_dairy_ai_user;

