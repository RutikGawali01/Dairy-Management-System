package com.smartdairy.ai.dto;

import java.time.Instant;

public record ConversationSummaryDto(
        String id,
        String dairyId,
        String userId,
        String title,
        Instant expiresAt,
        Instant createdAt,
        Instant updatedAt
) {
}

