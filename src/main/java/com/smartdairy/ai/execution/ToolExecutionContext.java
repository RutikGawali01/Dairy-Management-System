package com.smartdairy.ai.execution;

import com.smartdairy.ai.tools.dto.ToolResult;

import java.time.Duration;
import java.time.Instant;
import java.util.Collections;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Immutable, server-controlled execution context explicitly propagated across
 * sequential and parallel tool tasks (never populated from LLM arguments).
 */
public final class ToolExecutionContext {

    private final String requestId;
    private final String conversationId;
    private final String userId;
    private final String tenantId;
    private final String role;
    private final Set<String> permissions;
    private final Instant deadline;
    private final ToolExecutionBudget budget;
    private final ConcurrentHashMap<String, ToolExecutionResult> duplicateCache = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, ToolStatus> failedTools = new ConcurrentHashMap<>();
    private final AtomicReference<ToolResult> lastSuccessfulToolResult = new AtomicReference<>();

    public ToolExecutionContext(
            String requestId,
            String conversationId,
            String userId,
            String tenantId,
            String role,
            Set<String> permissions,
            Instant deadline,
            ToolExecutionBudget budget) {
        this.requestId = requestId;
        this.conversationId = conversationId;
        this.userId = userId;
        this.tenantId = tenantId;
        this.role = role;
        this.permissions = permissions != null ? Collections.unmodifiableSet(permissions) : Set.of();
        this.deadline = deadline;
        this.budget = budget;
    }

    public String getRequestId() {
        return requestId;
    }

    public String getConversationId() {
        return conversationId;
    }

    public String getUserId() {
        return userId;
    }

    public String getTenantId() {
        return tenantId;
    }

    public String getRole() {
        return role;
    }

    public Set<String> getPermissions() {
        return permissions;
    }

    public Instant getDeadline() {
        return deadline;
    }

    public Duration remainingTime() {
        Duration rem = Duration.between(Instant.now(), deadline);
        return rem.isNegative() ? Duration.ZERO : rem;
    }

    public boolean isExpired() {
        return !Instant.now().isBefore(deadline);
    }

    public ToolExecutionBudget getBudget() {
        return budget;
    }

    public ToolExecutionResult getCachedResult(String fingerprint) {
        return duplicateCache.get(fingerprint);
    }

    public void cacheSuccessfulResult(String fingerprint, ToolExecutionResult result) {
        if (result != null && result.success()) {
            duplicateCache.putIfAbsent(fingerprint, result);
        }
    }

    public void recordLastSuccessfulToolResult(ToolResult result) {
        if (result != null && result.success()) {
            lastSuccessfulToolResult.set(result);
        }
    }

    public ToolResult getLastSuccessfulToolResult() {
        return lastSuccessfulToolResult.get();
    }

    public void recordToolFailure(String toolName, ToolStatus status) {
        if (toolName != null && status != null) {
            failedTools.put(toolName, status);
        }
    }

    public boolean hasToolFailed(String toolName) {
        return toolName != null && failedTools.containsKey(toolName);
    }
}

