package com.smartdairy.ai.voice.dto;

import com.smartdairy.ai.dto.AssistantResponse;

import java.util.Map;

/**
 * Structured response for {@code POST /api/assistant/voice}, preserving the original transcript,
 * normalized interpretation, validated structured values, and assistant execution status.
 */
public record VoiceAssistantResponse(
        String originalTranscript,
        String normalizedInterpretation,
        String detectedLanguage,
        Double confidence,
        boolean confirmationRequired,
        boolean clarificationRequired,
        String status,
        Map<String, Object> validatedValues,
        AssistantResponse assistantResponse
) {
}

