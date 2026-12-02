package com.smartdairy.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload for {@code POST /api/assistant/chat}.
 */
public record AssistantRequest(
        @NotBlank(message = "message must not be blank")
        @Size(max = 4000, message = "message must not exceed 4000 characters")
        String message,

        @Size(max = 64, message = "tenantId must not exceed 64 characters")
        String tenantId,

        @Size(max = 64, message = "conversationId must not exceed 64 characters")
        String conversationId,

        @Size(max = 64, message = "userId must not exceed 64 characters")
        String userId
) {
    public AssistantRequest(String message) {
        this(message, null, null, null);
    }

    public AssistantRequest(String message, String tenantId, String conversationId) {
        this(message, tenantId, conversationId, null);
    }
}
