package com.smartdairy.ai.execution;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.security.SecurityAuditService;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.dto.ToolResult;
import com.smartdairy.ai.tools.registry.ToolDefinition;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.core.task.AsyncTaskExecutor;
import org.springframework.core.task.TaskRejectedException;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Semaphore;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Centralized tool execution engine enforcing authorization, atomic budgets,
 * bounded parallel execution, dependency-aware failure propagation, timeouts,
 * transient retries, duplicate-call prevention, result size protection, and observability.
 */
@Service
public class ToolExecutionEngine {

    private static final Logger log = LoggerFactory.getLogger(ToolExecutionEngine.class);

    private static final Map<String, String> TOOL_PREREQUISITES = Map.of(
            "getFarmerLedger", "searchFarmers",
            "getFarmerHistory", "searchFarmers"
    );

    private final ToolRegistry toolRegistry;
    private final ToolExecutionGuard guard;
    private final ExecutionProperties properties;
    private final ObjectMapper objectMapper;
    private final AsyncTaskExecutor toolExecutor;
    private final MeterRegistry meterRegistry;
    private SecurityAuditService securityAuditService;

    @Autowired(required = false)
    public void setSecurityAuditService(SecurityAuditService securityAuditService) {
        this.securityAuditService = securityAuditService;
    }

    @Autowired
    public ToolExecutionEngine(
            ToolRegistry toolRegistry,
            ToolExecutionGuard guard,
            ExecutionProperties properties,
            ObjectMapper objectMapper,
            @Qualifier("toolExecutionExecutor") AsyncTaskExecutor toolExecutor,
            @Autowired(required = false) MeterRegistry meterRegistry) {
        this.toolRegistry = toolRegistry;
        this.guard = guard;
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.toolExecutor = toolExecutor;
        this.meterRegistry = meterRegistry;
    }

    public interface ToolProgressListener {
        void onToolStarted(String toolName, String domain);
        void onToolCompleted(ToolExecutionResult result);
    }

    public List<ToolExecutionResult> executeBatch(
            List<AssistantMessage.ToolCall> toolCalls,
            ToolExecutionContext context,
            String executionPattern) {
        return executeBatch(toolCalls, context, executionPattern, null);
    }

    public List<ToolExecutionResult> executeBatch(
            List<AssistantMessage.ToolCall> toolCalls,
            ToolExecutionContext context,
            String executionPattern,
            ToolProgressListener listener) {
        if (toolCalls == null || toolCalls.isEmpty()) {
            return List.of();
        }
        if (toolCalls.size() == 1) {
            return List.of(executeSingle(toolCalls.get(0), context, executionPattern, listener));
        }

        Semaphore batchConcurrency = new Semaphore(Math.max(1, properties.getMaxParallelTools()));
        List<CompletableFuture<ToolExecutionResult>> futures = new ArrayList<>(toolCalls.size());
        for (AssistantMessage.ToolCall call : toolCalls) {
            try {
                CompletableFuture<ToolExecutionResult> future = CompletableFuture.supplyAsync(() -> {
                    boolean acquired = false;
                    try {
                        batchConcurrency.acquire();
                        acquired = true;
                        return executeSingle(call, context, "PARALLEL", listener);
                    } catch (InterruptedException ie) {
                        Thread.currentThread().interrupt();
                        return buildErrorResult(call, "unknown", ToolStatus.CANCELLED,
                                "CANCELLED", "Tool execution was interrupted", false, 0, 0L);
                    } finally {
                        if (acquired) {
                            batchConcurrency.release();
                        }
                    }
                }, toolExecutor);
                futures.add(future);
            } catch (TaskRejectedException rejected) {
                ToolExecutionResult rejRes = buildErrorResult(call, "unknown", ToolStatus.INTERNAL_ERROR,
                        "QUEUE_SATURATED", "Tool execution queue saturated; please retry", true, 0, 0L);
                context.recordToolFailure(rejRes.toolName(), ToolStatus.INTERNAL_ERROR);
                if (listener != null) {
                    listener.onToolCompleted(rejRes);
                }
                futures.add(CompletableFuture.completedFuture(rejRes));
            }
        }

        List<ToolExecutionResult> results = new ArrayList<>(toolCalls.size());
        long perBatchTimeoutMs = Math.max(200L, Math.min(
                properties.getBackendRequestTimeout().toMillis() * (1L + properties.getMaxRetryAttempts()) + 500L,
                Math.max(200L, context.remainingTime().toMillis())
        ));
        long batchDeadlineNs = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(perBatchTimeoutMs);

        for (int i = 0; i < futures.size(); i++) {
            AssistantMessage.ToolCall call = toolCalls.get(i);
            CompletableFuture<ToolExecutionResult> future = futures.get(i);
            long remainingMs = Math.max(1L, TimeUnit.NANOSECONDS.toMillis(batchDeadlineNs - System.nanoTime()));
            try {
                results.add(future.get(remainingMs, TimeUnit.MILLISECONDS));
            } catch (TimeoutException ex) {
                future.cancel(true);
                ToolExecutionResult timeoutRes = buildErrorResult(call, "unknown", ToolStatus.TIMEOUT,
                        "TIMEOUT", "Tool execution timed out after " + perBatchTimeoutMs + " ms", true, 1, perBatchTimeoutMs);
                context.recordToolFailure(timeoutRes.toolName(), ToolStatus.TIMEOUT);
                if (listener != null) {
                    listener.onToolCompleted(timeoutRes);
                }
                results.add(timeoutRes);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                future.cancel(true);
                ToolExecutionResult cancelRes = buildErrorResult(call, "unknown", ToolStatus.CANCELLED,
                        "CANCELLED", "Tool execution was interrupted", false, 1, 0L);
                context.recordToolFailure(cancelRes.toolName(), ToolStatus.CANCELLED);
                if (listener != null) {
                    listener.onToolCompleted(cancelRes);
                }
                results.add(cancelRes);
            } catch (Exception ex) {
                ToolExecutionResult errRes = buildErrorResult(call, "unknown", ToolStatus.INTERNAL_ERROR,
                        "EXECUTION_ERROR", "Tool execution failed: " + ex.getMessage(), false, 1, 0L);
                context.recordToolFailure(errRes.toolName(), ToolStatus.INTERNAL_ERROR);
                if (listener != null) {
                    listener.onToolCompleted(errRes);
                }
                results.add(errRes);
            }
        }
        return results;
    }

    public ToolExecutionResult executeSingle(
            AssistantMessage.ToolCall toolCall,
            ToolExecutionContext context,
            String pattern) {
        return executeSingle(toolCall, context, pattern, null);
    }

    public ToolExecutionResult executeSingle(
            AssistantMessage.ToolCall toolCall,
            ToolExecutionContext context,
            String pattern,
            ToolProgressListener listener) {
        long startNs = System.nanoTime();
        String toolName = toolCall != null && toolCall.name() != null ? toolCall.name().trim() : "";

        if (context.isExpired()) {
            return recordAndReturn(context, pattern, buildErrorResult(
                    toolCall, "unknown", ToolStatus.TIMEOUT, "DEADLINE_EXCEEDED",
                    "Overall assistant request deadline exceeded", true, 0, elapsedMs(startNs)));
        }

        String prerequisite = TOOL_PREREQUISITES.get(toolName);
        if (prerequisite != null && context.hasToolFailed(prerequisite)) {
            return recordAndReturn(context, pattern, buildErrorResult(
                    toolCall, "farmer", ToolStatus.DEPENDENCY_FAILED, "DEPENDENCY_FAILED",
                    "Skipped '" + toolName + "' because prerequisite '" + prerequisite + "' failed.",
                    false, 0, elapsedMs(startNs)));
        }

        String normalizedArgs;
        try {
            normalizedArgs = guard.normalizeArguments(toolCall != null ? toolCall.arguments() : "{}");
        } catch (IllegalArgumentException ex) {
            return recordAndReturn(context, pattern, buildErrorResult(
                    toolCall, "unknown", ToolStatus.VALIDATION_FAILED, "VALIDATION_ERROR",
                    ex.getMessage(), false, 0, elapsedMs(startNs)));
        }

        Optional<ToolDefinition> registered = toolRegistry.findTool(toolName);
        if (registered.isEmpty()) {
            return recordAndReturn(context, pattern, buildErrorResult(
                    toolCall, "unknown", ToolStatus.VALIDATION_FAILED, "UNKNOWN_TOOL",
                    "Tool '" + toolName + "' is not registered or not permitted", false, 0, elapsedMs(startNs)));
        }

        ToolDefinition definition = registered.get();
        String domain = definition.metadata().domain();

        Optional<ToolDefinition> authorized = toolRegistry.findAuthorizedTool(toolName, context);
        if (authorized.isEmpty()) {
            return recordAndReturn(context, pattern, buildErrorResult(
                    toolCall, domain, ToolStatus.PERMISSION_DENIED, "UNAUTHORIZED",
                    "Role '" + context.getRole() + "' is not authorized for tool '" + toolName + "'",
                    false, 0, elapsedMs(startNs)));
        }

        String fingerprint = guard.fingerprint(toolName, normalizedArgs, context.getTenantId());
        ToolExecutionResult cached = context.getCachedResult(fingerprint);
        if (cached != null && cached.success()) {
            ToolExecutionResult reused = new ToolExecutionResult(
                    toolCall.id(),
                    toolName,
                    domain,
                    true,
                    cached.status(),
                    cached.payload(),
                    cached.serializedForModel(),
                    cached.truncated(),
                    cached.recordCount(),
                    true,
                    false,
                    0,
                    elapsedMs(startNs),
                    cached.retrievedAt(),
                    null,
                    null
            );
            return recordAndReturn(context, pattern, reused);
        }

        if (!context.getBudget().tryReserveLogicalCall()) {
            ToolExecutionResult budgetErr = recordAndReturn(context, pattern, buildErrorResult(
                    toolCall, domain, ToolStatus.EXECUTION_LIMIT_REACHED, "BUDGET_EXCEEDED",
                    "Maximum tool-call budget (" + context.getBudget().getMaxLogicalToolCalls() + ") reached for this request",
                    false, 0, elapsedMs(startNs)));
            if (listener != null) {
                listener.onToolCompleted(budgetErr);
            }
            return budgetErr;
        }

        if (listener != null) {
            listener.onToolStarted(toolName, domain);
        }

        int maxAttempts = definition.metadata().retryEligible() ? 1 + properties.getMaxRetryAttempts() : 1;
        ToolResult lastResult = null;
        String lastErrorCategory = "BACKEND_ERROR";
        String lastErrorMessage = "Tool execution failed";
        int attempts = 0;

        for (int attempt = 1; attempt <= maxAttempts; attempt++) {
            if (context.isExpired()) {
                lastErrorCategory = "DEADLINE_EXCEEDED";
                lastErrorMessage = "Request deadline exceeded before attempt " + attempt;
                break;
            }
            if (!context.getBudget().tryReservePhysicalAttempt()) {
                lastErrorCategory = "BUDGET_EXCEEDED";
                lastErrorMessage = "Physical backend attempt budget exhausted";
                break;
            }

            attempts = attempt;
            try {
                lastResult = invokeWithContext(definition, normalizedArgs, context);
                if (lastResult != null && lastResult.success()) {
                    context.recordLastSuccessfulToolResult(lastResult);
                    ToolExecutionGuard.NormalizedOutput normalized = guard.normalizeOutput(
                            toolName, lastResult, definition.metadata().maxResultSize());
                    ToolStatus status = normalized.truncated()
                            ? ToolStatus.INCOMPLETE_DATA
                            : (normalized.recordCount() == 0 ? ToolStatus.NO_RECORDS : ToolStatus.SUCCESS);
                    ToolExecutionResult success = new ToolExecutionResult(
                            toolCall.id(),
                            toolName,
                            domain,
                            true,
                            status,
                            lastResult,
                            normalized.json(),
                            normalized.truncated(),
                            normalized.recordCount(),
                            false,
                            false,
                            attempts,
                            elapsedMs(startNs),
                            Instant.now(),
                            null,
                            null
                    );
                    context.cacheSuccessfulResult(fingerprint, success);
                    ToolExecutionResult recorded = recordAndReturn(context, pattern, success);
                    if (listener != null) {
                        listener.onToolCompleted(recorded);
                    }
                    return recorded;
                }

                lastErrorMessage = lastResult != null && lastResult.error() != null
                        ? lastResult.error()
                        : "Backend returned unsuccessful tool result";
                lastErrorCategory = classifyError(lastErrorMessage);
                if (!isTransientCategory(lastErrorCategory) || attempt >= maxAttempts) {
                    break;
                }
                sleepBackoff(context.remainingTime());
            } catch (Exception ex) {
                lastErrorMessage = ex.getMessage() != null ? ex.getMessage() : ex.getClass().getSimpleName();
                lastErrorCategory = classifyError(lastErrorMessage);
                if (!isTransientCategory(lastErrorCategory) || attempt >= maxAttempts) {
                    break;
                }
                sleepBackoff(context.remainingTime());
            }
        }

        ToolStatus errorStatus = mapCategoryToStatus(lastErrorCategory);
        context.recordToolFailure(toolName, errorStatus);
        ToolExecutionResult failed = recordAndReturn(context, pattern, buildErrorResult(
                toolCall, domain, errorStatus, lastErrorCategory, lastErrorMessage,
                isTransientCategory(lastErrorCategory), attempts, elapsedMs(startNs)));
        if (listener != null) {
            listener.onToolCompleted(failed);
        }
        return failed;
    }

    private ToolResult invokeWithContext(ToolDefinition definition, String normalizedArgs, ToolExecutionContext context)
            throws Exception {
        TenantContext.setContext(
                context.getTenantId(),
                context.getUserId(),
                context.getRole(),
                context.getConversationId()
        );
        TenantContext.setRequestId(context.getRequestId());
        try {
            String rawCallbackJson = definition.callback().call(normalizedArgs);
            if (rawCallbackJson == null || rawCallbackJson.isBlank()) {
                return ToolResult.error(definition.metadata().domain(), definition.metadata().name(), "Empty tool response");
            }
            return objectMapper.readValue(rawCallbackJson, ToolResult.class);
        } finally {
            TenantContext.clear();
        }
    }

    private ToolExecutionResult buildErrorResult(
            AssistantMessage.ToolCall call,
            String domain,
            ToolStatus status,
            String category,
            String message,
            boolean retryable,
            int attempts,
            long durationMs) {
        String toolName = call != null && call.name() != null ? call.name() : "unknown";
        String callId = call != null ? call.id() : null;
        ToolResult payload = ToolResult.error(domain, toolName, message);
        ToolExecutionGuard.NormalizedOutput normalized = guard.normalizeOutput(toolName, payload, properties.getMaxResultBytes());
        return new ToolExecutionResult(
                callId,
                toolName,
                domain,
                false,
                status,
                payload,
                normalized.json(),
                normalized.truncated(),
                0,
                false,
                retryable,
                attempts,
                durationMs,
                Instant.now(),
                category,
                message
        );
    }

    private ToolExecutionResult recordAndReturn(
            ToolExecutionContext context,
            String pattern,
            ToolExecutionResult result) {
        log.info("tool_execution requestId={} tenantId={} userId={} tool={} pattern={} status={} success={} fromCache={} attempts={} durationMs={} errorCategory={}",
                context.getRequestId(),
                context.getTenantId(),
                context.getUserId(),
                result.toolName(),
                pattern,
                result.status(),
                result.success(),
                result.fromCache(),
                result.attempts(),
                result.durationMs(),
                result.errorCategory());

        if (securityAuditService != null && (
                result.status() == ToolStatus.PERMISSION_DENIED
                        || result.status() == ToolStatus.EXECUTION_LIMIT_REACHED
                        || "UNKNOWN_TOOL".equals(result.errorCategory()))) {
            securityAuditService.logEvent(
                    result.status() == ToolStatus.PERMISSION_DENIED ? "UNAUTHORIZED_TOOL" : result.errorCategory(),
                    context.getRequestId(),
                    context.getUserId(),
                    context.getTenantId(),
                    context.getRole(),
                    result.toolName(),
                    "DENIED",
                    result.errorMessage()
            );
        }

        if (meterRegistry != null) {
            meterRegistry.counter("smartdairy.ai.tool.executions",
                    "tool", result.toolName(),
                    "status", result.status().name(),
                    "pattern", pattern != null ? pattern : "UNKNOWN")
                    .increment();
            meterRegistry.timer("smartdairy.ai.tool.duration",
                    "tool", result.toolName())
                    .record(result.durationMs(), TimeUnit.MILLISECONDS);
        }
        return result;
    }

    private ToolStatus mapCategoryToStatus(String category) {
        return switch (category) {
            case "TIMEOUT", "DEADLINE_EXCEEDED" -> ToolStatus.TIMEOUT;
            case "UNAUTHORIZED" -> ToolStatus.PERMISSION_DENIED;
            case "VALIDATION_ERROR", "UNKNOWN_TOOL" -> ToolStatus.VALIDATION_FAILED;
            case "BUDGET_EXCEEDED" -> ToolStatus.EXECUTION_LIMIT_REACHED;
            case "DEPENDENCY_FAILED" -> ToolStatus.DEPENDENCY_FAILED;
            case "TRANSIENT_BACKEND_ERROR" -> ToolStatus.BACKEND_UNAVAILABLE;
            default -> ToolStatus.INTERNAL_ERROR;
        };
    }

    private String classifyError(String message) {
        if (message == null) {
            return "BACKEND_ERROR";
        }
        String lower = message.toLowerCase();
        if (lower.contains("timed out") || lower.contains("timeout")) {
            return "TIMEOUT";
        }
        if (lower.contains("401") || lower.contains("403") || lower.contains("unauthorized") || lower.contains("permission")) {
            return "UNAUTHORIZED";
        }
        if (lower.contains("400") || lower.contains("404") || lower.contains("invalid")
                || lower.contains("must not") || lower.contains("must be")
                || lower.contains("unsupported") || lower.contains("is required")
                || lower.contains("not found")) {
            return "VALIDATION_ERROR";
        }
        if (lower.contains("temporarily unavailable") || lower.contains("502") || lower.contains("503") || lower.contains("504") || lower.contains("i/o error")) {
            return "TRANSIENT_BACKEND_ERROR";
        }
        return "BACKEND_ERROR";
    }

    private boolean isTransientCategory(String category) {
        return "TIMEOUT".equals(category) || "TRANSIENT_BACKEND_ERROR".equals(category);
    }

    private void sleepBackoff(Duration remaining) {
        long jitterMs = ThreadLocalRandom.current().nextLong(50L, 150L);
        if (remaining.toMillis() <= jitterMs + 250L) {
            return;
        }
        try {
            Thread.sleep(jitterMs);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
    }

    private long elapsedMs(long startNs) {
        return TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startNs);
    }
}
