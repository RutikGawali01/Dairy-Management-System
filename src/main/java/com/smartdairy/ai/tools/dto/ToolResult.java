package com.smartdairy.ai.tools.dto;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Structured response envelope returned by all Smart Dairy AI tools.
 */
public record ToolResult(
        boolean success,
        String domain,
        String action,
        JsonNode data,
        String error
) {
    public static ToolResult ok(String domain, String action, JsonNode data) {
        return new ToolResult(true, domain, action, data, null);
    }

    public static ToolResult error(String domain, String action, String message) {
        return new ToolResult(false, domain, action, null, message);
    }
}

