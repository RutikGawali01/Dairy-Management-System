package com.smartdairy.ai.execution;

import com.smartdairy.ai.tools.dto.ToolResult;

import java.time.Instant;

/**
 * Standardized outcome of a single tool invocation through {@link ToolExecutionEngine}.
 */
public record ToolExecutionResult(
        String toolCallId,
        String toolName,
        String domain,
        boolean success,
        ToolStatus status,
        ToolResult payload,
        String serializedForModel,
        boolean truncated,
        int recordCount,
        boolean fromCache,
        boolean retryable,
        int attempts,
        long durationMs,
        Instant retrievedAt,
        String errorCategory,
        String errorMessage
) {
    public ToolExecutionResult(
            String toolCallId,
            String toolName,
            String domain,
            boolean success,
            ToolResult payload,
            String serializedForModel,
            boolean truncated,
            boolean fromCache,
            int attempts,
            long durationMs,
            String errorCategory,
            String errorMessage) {
        this(
                toolCallId,
                toolName,
                domain,
                success,
                success ? (truncated ? ToolStatus.INCOMPLETE_DATA : ToolStatus.SUCCESS) : ToolStatus.INTERNAL_ERROR,
                payload,
                serializedForModel,
                truncated,
                0,
                fromCache,
                false,
                attempts,
                durationMs,
                Instant.now(),
                errorCategory,
                errorMessage
        );
    }
}
