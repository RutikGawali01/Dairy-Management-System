package com.smartdairy.ai.execution;

/**
 * Standardized Phase 8B tool execution status codes distinguishing valid zero-record
 * responses, partial/truncated data, dependency skips, and hard failures.
 */
public enum ToolStatus {
    SUCCESS,
    NO_RECORDS,
    PERMISSION_DENIED,
    AUTHENTICATION_FAILED,
    VALIDATION_FAILED,
    TIMEOUT,
    BACKEND_UNAVAILABLE,
    RATE_LIMITED,
    EXECUTION_LIMIT_REACHED,
    DEPENDENCY_FAILED,
    CANCELLED,
    INCOMPLETE_DATA,
    INTERNAL_ERROR
}

