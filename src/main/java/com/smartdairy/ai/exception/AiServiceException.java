package com.smartdairy.ai.exception;

/**
 * Thrown when the AI provider or downstream service fails to fulfill a request.
 */
public class AiServiceException extends RuntimeException {

    public AiServiceException(String message) {
        super(message);
    }

    public AiServiceException(String message, Throwable cause) {
        super(message, cause);
    }
}

