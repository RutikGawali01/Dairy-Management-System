package com.smartdairy.ai.voice.dto;

public record SpeechResponse(
        boolean success,
        String audioUrl,
        String audioFormat,
        String language,
        String voice,
        String spokenText,
        String error
) {
    public static SpeechResponse ok(
            String audioUrl,
            String audioFormat,
            String language,
            String voice,
            String spokenText) {
        return new SpeechResponse(true, audioUrl, audioFormat, language, voice, spokenText, null);
    }

    public static SpeechResponse failed(String language, String error) {
        return new SpeechResponse(false, null, null, language, null, null, error);
    }
}

