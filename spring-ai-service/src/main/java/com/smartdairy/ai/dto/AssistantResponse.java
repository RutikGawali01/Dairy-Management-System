package com.smartdairy.ai.dto;

import com.fasterxml.jackson.databind.JsonNode;
import com.smartdairy.ai.voice.dto.SpeechResponse;

import java.util.List;

/**
 * Response payload returned by {@code POST /api/assistant/chat}.
 */
public record AssistantResponse(
        String response,
        String status,
        String conversationId,
        AssistantResponseType type,
        JsonNode data,
        SpeechResponse speech,
        ResponseMetadata metadata
) {
    public record ResponseMetadata(
            List<String> availableDomains,
            List<String> unavailableDomains,
            boolean isComplete,
            String retrievedAt,
            String resolvedPeriod
    ) {
    }

    public AssistantResponse(
            String response,
            String status,
            String conversationId,
            AssistantResponseType type,
            JsonNode data,
            SpeechResponse speech) {
        this(response, status, conversationId, type, data, speech, null);
    }

    public static AssistantResponse completed(String response, String conversationId) {
        return new AssistantResponse(response, "COMPLETED", conversationId, AssistantResponseType.TEXT, null, null, null);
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
                null,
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
                speech,
                null
        );
    }

    public static AssistantResponse withMetadata(
            String status,
            String response,
            String conversationId,
            AssistantResponseType type,
            JsonNode data,
            SpeechResponse speech,
            ResponseMetadata metadata) {
        return new AssistantResponse(
                response,
                status != null ? status : "COMPLETED",
                conversationId,
                type != null ? type : AssistantResponseType.TEXT,
                data,
                speech,
                metadata
        );
    }

    public static AssistantResponse completed(String response) {
        return new AssistantResponse(response, "COMPLETED", null, AssistantResponseType.TEXT, null, null, null);
    }
}
