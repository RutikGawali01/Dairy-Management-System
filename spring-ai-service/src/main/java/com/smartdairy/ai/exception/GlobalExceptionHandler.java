package com.smartdairy.ai.exception;

import com.smartdairy.ai.voice.InvalidVoiceInputException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.time.Instant;
import java.util.stream.Collectors;

/**
 * Translates validation, timeout, AI service, and unexpected errors into consistent RFC 7807 ProblemDetail responses.
 */
@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ProblemDetail handleValidation(MethodArgumentNotValidException ex) {
        String details = ex.getBindingResult().getFieldErrors().stream()
                .map(err -> err.getField() + ": " + err.getDefaultMessage())
                .collect(Collectors.joining("; "));

        return buildProblem(HttpStatus.BAD_REQUEST, "Validation Failed", details);
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ProblemDetail handleUnreadableBody(HttpMessageNotReadableException ex) {
        return buildProblem(HttpStatus.BAD_REQUEST, "Malformed Request", "Request body is missing or invalid JSON");
    }

    @ExceptionHandler(InvalidVoiceInputException.class)
    public ProblemDetail handleInvalidVoiceInput(InvalidVoiceInputException ex) {
        return buildProblem(HttpStatus.BAD_REQUEST, "Invalid Voice Input", ex.getMessage());
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ProblemDetail handleNotFound(ResourceNotFoundException ex) {
        return buildProblem(HttpStatus.NOT_FOUND, "Not Found", ex.getMessage());
    }

    @ExceptionHandler(AiTimeoutException.class)
    public ProblemDetail handleAiTimeout(AiTimeoutException ex) {
        log.warn("AI timeout: {}", ex.getMessage());
        return buildProblem(HttpStatus.GATEWAY_TIMEOUT, "AI Request Timeout", ex.getMessage());
    }

    @ExceptionHandler(AiServiceException.class)
    public ProblemDetail handleAiServiceException(AiServiceException ex) {
        log.error("AI service error: {}", ex.getMessage());
        return buildProblem(HttpStatus.SERVICE_UNAVAILABLE, "AI Service Unavailable", "AI service is temporarily unavailable. Please try again.");
    }

    @ExceptionHandler(Exception.class)
    public ProblemDetail handleUnexpected(Exception ex) {
        log.error("Unexpected error processing request", ex);
        return buildProblem(HttpStatus.INTERNAL_SERVER_ERROR, "Internal Server Error", "An unexpected error occurred");
    }

    private static ProblemDetail buildProblem(HttpStatus status, String title, String detail) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setTitle(title);
        problem.setProperty("timestamp", Instant.now().toString());
        String correlationId = MDC.get("requestId");
        if (correlationId != null && !correlationId.isBlank()) {
            problem.setProperty("correlationId", correlationId);
        }
        return problem;
    }
}
