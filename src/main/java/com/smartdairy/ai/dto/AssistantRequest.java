package com.smartdairy.ai.dto;

import com.smartdairy.ai.voice.dto.VoiceOutputMode;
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
        String userId,

        VoiceOutputMode voiceOutputMode,

        @Size(max = 16, message = "language must not exceed 16 characters")
        String language,

        @Size(max = 64, message = "voice must not exceed 64 characters")
        String voice
) {
    public AssistantRequest(String message) {
        this(message, null, null, null, null, null, null);
    }

    public AssistantRequest(String message, String tenantId, String conversationId) {
        this(message, tenantId, conversationId, null, null, null, null);
    }

    public AssistantRequest(String message, String tenantId, String conversationId, String userId) {
        this(message, tenantId, conversationId, userId, null, null, null);
    }
}
