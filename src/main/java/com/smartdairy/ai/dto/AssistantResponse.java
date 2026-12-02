package com.smartdairy.ai.dto;

import com.fasterxml.jackson.databind.JsonNode;
import com.smartdairy.ai.voice.dto.SpeechResponse;

/**
 * Response payload returned by {@code POST /api/assistant/chat}.
 */
public record AssistantResponse(
        String response,
        String status,
        String conversationId,
        AssistantResponseType type,
        JsonNode data,
        SpeechResponse speech
) {
    public static AssistantResponse completed(String response, String conversationId) {
        return new AssistantResponse(response, "COMPLETED", conversationId, AssistantResponseType.TEXT, null, null);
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
                data,
                null
        );
    }

    public static AssistantResponse completed(
            String response,
            String conversationId,
            AssistantResponseType type,
            JsonNode data,
            SpeechResponse speech) {
        return new AssistantResponse(
                response,
                "COMPLETED",
                conversationId,
                type != null ? type : AssistantResponseType.TEXT,
                data,
                speech
        );
    }

    public static AssistantResponse completed(String response) {
        return new AssistantResponse(response, "COMPLETED", null, AssistantResponseType.TEXT, null, null);
    }
}
