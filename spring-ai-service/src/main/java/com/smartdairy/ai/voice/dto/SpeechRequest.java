package com.smartdairy.ai.voice.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SpeechRequest(
        @NotBlank(message = "text must not be blank")
        @Size(max = 4000, message = "text must not exceed 4000 characters")
        String text,

        @Size(max = 16, message = "language must not exceed 16 characters")
        String language,

        @Size(max = 64, message = "voice must not exceed 64 characters")
        String voice
) {
}

