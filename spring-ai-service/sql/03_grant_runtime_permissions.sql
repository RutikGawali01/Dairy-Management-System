-- ============================================================================
-- 03_grant_runtime_permissions.sql
-- Grants least-privilege runtime DML permissions on ai_assistant to
-- smart_dairy_ai_user (no DDL, no TRUNCATE, no public schema access).
--
-- Run as database owner (e.g. postgres in Supabase SQL Editor).
-- ============================================================================

GRANT USAGE ON SCHEMA ai_assistant TO smart_dairy_ai_user;

GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE
        ai_assistant.ai_conversations,
        ai_assistant.ai_messages,
        ai_assistant.ai_provider_usage,
        ai_assistant.ai_tool_executions
    TO smart_dairy_ai_user;

-- Defense in depth: ensure no privileges on public schema or business tables
REVOKE ALL ON SCHEMA public FROM smart_dairy_ai_user;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM smart_dairy_ai_user;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM smart_dairy_ai_user;

