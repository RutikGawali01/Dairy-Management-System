package com.smartdairy.ai.voice;

/**
 * Thrown when uploaded voice audio or its transcription fails validation (format, size, empty).
 */
public class InvalidVoiceInputException extends RuntimeException {

    public InvalidVoiceInputException(String message) {
        super(message);
    }
}

