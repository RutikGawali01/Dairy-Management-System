package com.smartdairy.ai.voice.dto;

/**
 * Raw result returned by the Speech-to-Text provider.
 */
public record TranscriptionResult(
        String text,
        String language,
        Double confidence
) {
}

