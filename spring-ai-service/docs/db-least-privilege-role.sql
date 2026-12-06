-- Least-privilege PostgreSQL role for smart-dairy-ai-service (Layer 7 isolation)
-- Replace <STRONG_PASSWORD> before executing as the database owner (e.g. postgres).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'smart_dairy_ai_user') THEN
    CREATE ROLE smart_dairy_ai_user LOGIN PASSWORD '<STRONG_PASSWORD>' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS ai_assistant;

-- Allow AI service ONLY inside ai_assistant schema
GRANT USAGE, CREATE ON SCHEMA ai_assistant TO smart_dairy_ai_user;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ai_assistant TO smart_dairy_ai_user;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ai_assistant TO smart_dairy_ai_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA ai_assistant GRANT ALL ON TABLES TO smart_dairy_ai_user;
ALTER DEFAULT PRIVILEGES IN SCHEMA ai_assistant GRANT ALL ON SEQUENCES TO smart_dairy_ai_user;

-- Explicitly deny access to business tables in public schema
REVOKE ALL ON SCHEMA public FROM smart_dairy_ai_user;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM smart_dairy_ai_user;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM smart_dairy_ai_user;

