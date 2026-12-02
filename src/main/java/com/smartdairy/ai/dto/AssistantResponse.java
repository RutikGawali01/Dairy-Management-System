package com.smartdairy.ai.dto;

import java.time.Instant;

/**
 * Response payload returned by the Smart Dairy AI Assistant.
 */
public record AssistantResponse(
        String answer,
        String model,
        String conversationId,
        Instant timestamp
) {
}

