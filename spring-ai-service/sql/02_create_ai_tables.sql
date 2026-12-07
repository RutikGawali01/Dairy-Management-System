-- ============================================================================
-- 02_create_ai_tables.sql
-- Creates all Spring AI persistence tables, constraints, and indexes in the
-- ai_assistant schema, matching JPA/Hibernate entity mappings for
-- JPA_DDL_AUTO=validate.
--
-- Run as database owner (e.g. postgres in Supabase SQL Editor).
-- ============================================================================

CREATE TABLE IF NOT EXISTS ai_assistant.ai_conversations (
    id            VARCHAR(64)  NOT NULL,
    dairy_id      VARCHAR(64)  NOT NULL,
    user_id       VARCHAR(64)  NOT NULL,
    title         VARCHAR(200) NOT NULL,
    summary       TEXT,
    context_json  TEXT,
    version       BIGINT,
    expires_at    TIMESTAMPTZ  NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL,
    updated_at    TIMESTAMPTZ  NOT NULL,
    CONSTRAINT pk_ai_conversations PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_ai_conv_dairy_user
    ON ai_assistant.ai_conversations (dairy_id, user_id, updated_at);

CREATE TABLE IF NOT EXISTS ai_assistant.ai_messages (
    id               VARCHAR(64) NOT NULL,
    conversation_id  VARCHAR(64) NOT NULL,
    role             VARCHAR(32) NOT NULL,
    content          TEXT        NOT NULL,
    metadata         TEXT,
    token_estimate   INTEGER     NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_ai_messages PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_ai_msg_conv_created
    ON ai_assistant.ai_messages (conversation_id, created_at);

CREATE TABLE IF NOT EXISTS ai_assistant.ai_provider_usage (
    id                      VARCHAR(36)    NOT NULL,
    request_id              VARCHAR(80)    NOT NULL,
    dairy_id                VARCHAR(64)    NOT NULL,
    service_type            VARCHAR(16)    NOT NULL,
    provider                VARCHAR(64)    NOT NULL,
    model                   VARCHAR(128)   NOT NULL,
    attempt_number          INTEGER        NOT NULL,
    success                 BOOLEAN        NOT NULL,
    usage_measured          BOOLEAN        NOT NULL,
    input_tokens            BIGINT,
    cached_input_tokens     BIGINT,
    output_tokens           BIGINT,
    audio_duration_seconds  DOUBLE PRECISION,
    tts_characters          INTEGER,
    latency_ms              BIGINT         NOT NULL,
    estimated_cost          NUMERIC(14, 8),
    currency                VARCHAR(12),
    pricing_version         VARCHAR(32),
    created_at              TIMESTAMPTZ    NOT NULL,
    CONSTRAINT pk_ai_provider_usage PRIMARY KEY (id),
    CONSTRAINT uk_provider_usage_req_svc_att UNIQUE (request_id, service_type, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_provider_usage_dairy_created
    ON ai_assistant.ai_provider_usage (dairy_id, created_at);

CREATE INDEX IF NOT EXISTS idx_provider_usage_request
    ON ai_assistant.ai_provider_usage (request_id);

CREATE TABLE IF NOT EXISTS ai_assistant.ai_tool_executions (
    id                  VARCHAR(64)  NOT NULL,
    conversation_id     VARCHAR(64),
    dairy_id            VARCHAR(64)  NOT NULL,
    user_id             VARCHAR(64)  NOT NULL,
    tool_name           VARCHAR(100) NOT NULL,
    domain              VARCHAR(64)  NOT NULL,
    action              VARCHAR(100) NOT NULL,
    success             BOOLEAN      NOT NULL,
    parameters_summary  TEXT,
    error_message       TEXT,
    executed_at         TIMESTAMPTZ  NOT NULL,
    CONSTRAINT pk_ai_tool_executions PRIMARY KEY (id)
);

CREATE INDEX IF NOT EXISTS idx_ai_tool_conv_exec
    ON ai_assistant.ai_tool_executions (conversation_id, executed_at);

CREATE INDEX IF NOT EXISTS idx_ai_tool_dairy_user
    ON ai_assistant.ai_tool_executions (dairy_id, user_id, executed_at);

