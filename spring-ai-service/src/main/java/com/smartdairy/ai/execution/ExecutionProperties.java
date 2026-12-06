package com.smartdairy.ai.execution;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * Externally configurable guardrails for multi-tool assistant execution.
 */
@ConfigurationProperties(prefix = "smartdairy.execution")
public class ExecutionProperties {

    private int maxToolCalls = 8;
    private int maxReasoningRounds = 5;
    private Duration backendRequestTimeout = Duration.ofSeconds(5);
    private Duration overallTimeout = Duration.ofSeconds(30);
    private int maxRetryAttempts = 1;
    private int maxDetailedRecords = 100;
    private int aiPromptMaxRecords = 25;
    private int maxParallelTools = 4;
    private int maxResultBytes = 16384;
    private int rateLimitPerMinute = 30;
    private int maxConcurrentRequests = 16;

    public int getMaxToolCalls() {
        return maxToolCalls;
    }

    public void setMaxToolCalls(int maxToolCalls) {
        this.maxToolCalls = Math.max(1, maxToolCalls);
    }

    public int getMaxReasoningRounds() {
        return maxReasoningRounds;
    }

    public void setMaxReasoningRounds(int maxReasoningRounds) {
        this.maxReasoningRounds = Math.max(1, maxReasoningRounds);
    }

    public Duration getBackendRequestTimeout() {
        return backendRequestTimeout;
    }

    public void setBackendRequestTimeout(Duration backendRequestTimeout) {
        this.backendRequestTimeout = backendRequestTimeout != null ? backendRequestTimeout : Duration.ofSeconds(5);
    }

    public Duration getOverallTimeout() {
        return overallTimeout;
    }

    public void setOverallTimeout(Duration overallTimeout) {
        this.overallTimeout = overallTimeout != null ? overallTimeout : Duration.ofSeconds(30);
    }

    public int getMaxRetryAttempts() {
        return maxRetryAttempts;
    }

    public int getAiPromptMaxRecords() {
        return aiPromptMaxRecords;
    }

    public void setAiPromptMaxRecords(int aiPromptMaxRecords) {
        this.aiPromptMaxRecords = Math.max(1, Math.min(100, aiPromptMaxRecords));
    }

    public void setMaxRetryAttempts(int maxRetryAttempts) {
        this.maxRetryAttempts = Math.max(0, maxRetryAttempts);
    }

    public int getMaxDetailedRecords() {
        return maxDetailedRecords;
    }

    public void setMaxDetailedRecords(int maxDetailedRecords) {
        this.maxDetailedRecords = Math.max(1, maxDetailedRecords);
    }

    public int getMaxParallelTools() {
        return maxParallelTools;
    }

    public void setMaxParallelTools(int maxParallelTools) {
        this.maxParallelTools = Math.max(1, maxParallelTools);
    }

    public int getMaxResultBytes() {
        return maxResultBytes;
    }

    public void setMaxResultBytes(int maxResultBytes) {
        this.maxResultBytes = Math.max(1024, maxResultBytes);
    }

    public int getRateLimitPerMinute() {
        return rateLimitPerMinute;
    }

    public void setRateLimitPerMinute(int rateLimitPerMinute) {
        this.rateLimitPerMinute = Math.max(1, rateLimitPerMinute);
    }

    public int getMaxConcurrentRequests() {
        return maxConcurrentRequests;
    }

    public void setMaxConcurrentRequests(int maxConcurrentRequests) {
        this.maxConcurrentRequests = Math.max(1, maxConcurrentRequests);
    }
}

