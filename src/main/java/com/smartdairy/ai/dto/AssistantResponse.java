package com.smartdairy.ai.dto;

/**
 * Response payload returned by {@code POST /api/assistant/chat}.
 */
public record AssistantResponse(
        String response,
        String status,
        String conversationId
) {
    public static AssistantResponse completed(String response, String conversationId) {
        return new AssistantResponse(response, "COMPLETED", conversationId);
    }

    public static AssistantResponse completed(String response) {
        return new AssistantResponse(response, "COMPLETED", null);
    }
}
