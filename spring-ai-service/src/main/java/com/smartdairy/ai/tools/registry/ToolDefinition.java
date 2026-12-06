package com.smartdairy.ai.tools.registry;

import org.springframework.ai.tool.ToolCallback;

/**
 * Registered tool pairing server-controlled {@link ToolMetadata} with its Spring AI {@link ToolCallback}.
 */
public record ToolDefinition(
        ToolMetadata metadata,
        ToolCallback callback
) {
}

