package com.smartdairy.ai.exception;

/**
 * Thrown when an LLM or downstream call exceeds the configured timeout.
 */
public class AiTimeoutException extends RuntimeException {

    public AiTimeoutException(String message, Throwable cause) {
        super(message, cause);
    }
}

