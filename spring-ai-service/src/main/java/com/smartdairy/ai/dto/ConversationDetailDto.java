package com.smartdairy.ai.dto;

import java.time.Instant;
import java.util.List;

public record ConversationDetailDto(
        String id,
        String dairyId,
        String userId,
        String title,
        String summary,
        Instant expiresAt,
        Instant createdAt,
        Instant updatedAt,
        List<MessageDto> messages
) {
    public record MessageDto(
            String id,
            String role,
            String content,
            Instant createdAt
    ) {
    }
}

