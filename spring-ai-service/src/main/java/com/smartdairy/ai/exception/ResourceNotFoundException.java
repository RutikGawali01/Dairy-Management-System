package com.smartdairy.ai.exception;

/**
 * Thrown when a requested conversation does not exist, is expired, or belongs to another user/dairy.
 */
public class ResourceNotFoundException extends RuntimeException {

    public ResourceNotFoundException(String message) {
        super(message);
    }
}

