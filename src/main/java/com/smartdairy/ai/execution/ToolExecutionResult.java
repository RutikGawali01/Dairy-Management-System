package com.smartdairy.ai.execution;

import com.smartdairy.ai.tools.dto.ToolResult;

/**
 * Normalized outcome of a single tool invocation through {@link ToolExecutionEngine}.
 */
public record ToolExecutionResult(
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
        String errorMessage
) {
}

