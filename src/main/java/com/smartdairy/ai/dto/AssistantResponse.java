package com.smartdairy.ai.dto;

import com.fasterxml.jackson.databind.JsonNode;

/**
 * Response payload returned by {@code POST /api/assistant/chat}.
 */
public record AssistantResponse(
        String response,
        String status,
        String conversationId,
        AssistantResponseType type,
        JsonNode data
) {
    public static AssistantResponse completed(String response, String conversationId) {
        return new AssistantResponse(response, "COMPLETED", conversationId, AssistantResponseType.TEXT, null);
    }

    public static AssistantResponse completed(
            String response,
            String conversationId,
            AssistantResponseType type,
            JsonNode data) {
        return new AssistantResponse(
                response,
                "COMPLETED",
                conversationId,
                type != null ? type : AssistantResponseType.TEXT,
                data
        );
    }

    public static AssistantResponse completed(String response) {
        return new AssistantResponse(response, "COMPLETED", null, AssistantResponseType.TEXT, null);
    }
}
