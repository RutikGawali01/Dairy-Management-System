package com.smartdairy.ai.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.JsonNode;
import com.smartdairy.ai.voice.dto.SpeechResponse;

/**
 * Typed, sanitized Server-Sent Event payload for {@code POST /api/assistant/chat/stream}.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AssistantStreamEvent(
        String requestId,
        String type,
        String conversationId,
        String domain,
        String status,
        Boolean isComplete,
        String message,
        String delta,
        String contentType,
        JsonNode data,
        SpeechResponse speech,
        AssistantResponse.ResponseMetadata metadata,
        String code
) {
    public static AssistantStreamEvent requestAccepted(String requestId, String conversationId) {
        return new AssistantStreamEvent(
                requestId, "REQUEST_ACCEPTED", conversationId, null, null, null,
                "Processing your request", null, null, null, null, null, null
        );
    }

    public static AssistantStreamEvent toolStarted(String requestId, String domain) {
        return new AssistantStreamEvent(
                requestId, "TOOL_STARTED", null, domain, null, null,
                progressMessageForDomain(domain), null, null, null, null, null, null
        );
    }

    public static AssistantStreamEvent toolCompleted(String requestId, String domain, String status) {
        return new AssistantStreamEvent(
                requestId, "TOOL_COMPLETED", null, domain, status, null,
                null, null, null, null, null, null, null
        );
    }

    public static AssistantStreamEvent textDelta(String requestId, String delta) {
        return new AssistantStreamEvent(
                requestId, "TEXT_DELTA", null, null, null, null,
                null, delta, null, null, null, null, null
        );
    }

    public static AssistantStreamEvent contentBlock(String requestId, String contentType, JsonNode data) {
        return new AssistantStreamEvent(
                requestId, "CONTENT_BLOCK", null, null, null, null,
                null, null, contentType, data, null, null, null
        );
    }

    public static AssistantStreamEvent responseCompleted(
            String requestId,
            String conversationId,
            String status,
            boolean isComplete,
            SpeechResponse speech,
            AssistantResponse.ResponseMetadata metadata) {
        return new AssistantStreamEvent(
                requestId, "RESPONSE_COMPLETED", conversationId, null, status, isComplete,
                null, null, null, null, speech, metadata, null
        );
    }

    public static AssistantStreamEvent error(String requestId, String code, String safeMessage) {
        return new AssistantStreamEvent(
                requestId, "ERROR", null, null, "FAILED", false,
                safeMessage, null, null, null, null, null, code
        );
    }

    public static String progressMessageForDomain(String domain) {
        if (domain == null) {
            return "Retrieving business data...";
        }
        return switch (domain.toLowerCase()) {
            case "collection" -> "Retrieving collection records...";
            case "farmer" -> "Looking up farmer records...";
            case "feed" -> "Checking feed inventory...";
            case "payment" -> "Analyzing payment history...";
            case "expense" -> "Analyzing expense records...";
            case "analytics" -> "Preparing business summary...";
            default -> "Retrieving business data...";
        };
    }
}

