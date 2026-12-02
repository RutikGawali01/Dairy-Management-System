package com.smartdairy.ai.dto;

/**
 * Response payload returned by {@code POST /api/assistant/chat}.
 */
public record AssistantResponse(
        String response,
        String status
) {
    public static AssistantResponse completed(String response) {
        return new AssistantResponse(response, "COMPLETED");
    }
}
