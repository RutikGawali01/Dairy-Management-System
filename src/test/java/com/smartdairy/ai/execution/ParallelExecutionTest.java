package com.smartdairy.ai.execution;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.dto.ToolResult;
import com.smartdairy.ai.tools.registry.ToolDefinition;
import com.smartdairy.ai.tools.registry.ToolMetadata;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.ai.tool.definition.DefaultToolDefinition;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class ParallelExecutionTest {

    private static ThreadPoolTaskExecutor buildExecutor(int maxParallel) {
        ThreadPoolTaskExecutor exec = new ThreadPoolTaskExecutor();
        exec.setCorePoolSize(maxParallel);
        exec.setMaxPoolSize(maxParallel);
        exec.setQueueCapacity(32);
        exec.setThreadNamePrefix("test-tool-");
        exec.initialize();
        return exec;
    }

    private static ToolDefinition delayedTool(
            String name,
            String domain,
            long delayMs,
            AtomicInteger activeCounter,
            AtomicInteger maxObservedActive,
            List<String> observedTenants,
            ObjectMapper mapper) {
        ToolCallback callback = new ToolCallback() {
            @Override
            public org.springframework.ai.tool.definition.ToolDefinition getToolDefinition() {
                return DefaultToolDefinition.builder().name(name).description(name).inputSchema("{}").build();
            }

            @Override
            public String call(String toolInput) {
                int current = activeCounter.incrementAndGet();
                maxObservedActive.accumulateAndGet(current, Math::max);
                observedTenants.add(TenantContext.getTenantId());
                try {
                    Thread.sleep(delayMs);
                    return mapper.writeValueAsString(ToolResult.ok(domain, name, mapper.valueToTree(java.util.Map.of("ok", true))));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return "{\"success\":false,\"error\":\"Interrupted\"}";
                } catch (Exception e) {
                    return "{\"success\":false,\"error\":\"" + e.getMessage() + "\"}";
                } finally {
                    activeCounter.decrementAndGet();
                }
            }
        };
        ToolMetadata meta = new ToolMetadata(name, domain, name, Set.of("OWNER"), true, Duration.ofSeconds(2), 16384, false);
        return new ToolDefinition(meta, callback);
    }

    @Test
    void independentToolsExecuteConcurrentlyAndRespectMaxParallelism() {
        ObjectMapper mapper = new ObjectMapper();
        ExecutionProperties props = new ExecutionProperties();
        props.setMaxParallelTools(2);
        props.setBackendRequestTimeout(Duration.ofSeconds(2));
        props.setMaxRetryAttempts(0);

        ToolExecutionGuard guard = new ToolExecutionGuard(mapper, props);
        ToolRegistry registry = mock(ToolRegistry.class);
        AtomicInteger active = new AtomicInteger(0);
        AtomicInteger maxActive = new AtomicInteger(0);
        List<String> tenants = new CopyOnWriteArrayList<>();

        ToolDefinition t1 = delayedTool("getTodayCollection", "collection", 160, active, maxActive, tenants, mapper);
        ToolDefinition t2 = delayedTool("getFeedStock", "feed", 160, active, maxActive, tenants, mapper);
        ToolDefinition t3 = delayedTool("getExpenseAnalysis", "analytics", 160, active, maxActive, tenants, mapper);
        when(registry.findAuthorizedTool(anyString(), any())).thenAnswer(inv -> registry.findTool(inv.getArgument(0)));
        when(registry.findTool("getTodayCollection")).thenReturn(Optional.of(t1));
        when(registry.findTool("getFeedStock")).thenReturn(Optional.of(t2));
        when(registry.findTool("getExpenseAnalysis")).thenReturn(Optional.of(t3));

        ThreadPoolTaskExecutor executor = buildExecutor(2);
        try {
            ToolExecutionEngine engine = new ToolExecutionEngine(registry, guard, props, mapper, executor, null);
            ToolExecutionContext ctx = new ToolExecutionContext(
                    "req-par-1", "conv-1", "user-1", "dairy-A", "OWNER", Set.of("OWNER"),
                    Instant.now().plusSeconds(10), new ToolExecutionBudget(8, 1, 5));

            List<AssistantMessage.ToolCall> calls = List.of(
                    new AssistantMessage.ToolCall("c1", "function", "getTodayCollection", "{}"),
                    new AssistantMessage.ToolCall("c2", "function", "getFeedStock", "{}"),
                    new AssistantMessage.ToolCall("c3", "function", "getExpenseAnalysis", "{}")
            );

            long t0 = System.nanoTime();
            List<ToolExecutionResult> results = engine.executeBatch(calls, ctx, "PARALLEL");
            long elapsedMs = (System.nanoTime() - t0) / 1_000_000L;

            assertEquals(3, results.size());
            assertTrue(results.stream().allMatch(ToolExecutionResult::success));
            assertEquals(2, maxActive.get(), "Max concurrent threads should be bounded by maxParallelTools=2");
            assertTrue(elapsedMs < 430, "Parallel batch (2+1 @ 160ms) should overlap (<430ms), took " + elapsedMs + "ms");
            assertEquals(List.of("dairy-A", "dairy-A", "dairy-A"), tenants);
        } finally {
            executor.shutdown();
        }
    }

    @Test
    void timeoutOfOneToolDoesNotCancelSuccessfulSiblingTools() {
        ObjectMapper mapper = new ObjectMapper();
        ExecutionProperties props = new ExecutionProperties();
        props.setMaxParallelTools(3);
        props.setBackendRequestTimeout(Duration.ofMillis(200));
        props.setMaxRetryAttempts(0);

        ToolExecutionGuard guard = new ToolExecutionGuard(mapper, props);
        ToolRegistry registry = mock(ToolRegistry.class);
        AtomicInteger active = new AtomicInteger(0);
        AtomicInteger maxActive = new AtomicInteger(0);
        List<String> tenants = new CopyOnWriteArrayList<>();

        ToolDefinition fast = delayedTool("getFeedStock", "feed", 30, active, maxActive, tenants, mapper);
        ToolDefinition slow = delayedTool("getExpenseAnalysis", "analytics", 1500, active, maxActive, tenants, mapper);
        when(registry.findAuthorizedTool(anyString(), any())).thenAnswer(inv -> registry.findTool(inv.getArgument(0)));
        when(registry.findTool("getFeedStock")).thenReturn(Optional.of(fast));
        when(registry.findTool("getExpenseAnalysis")).thenReturn(Optional.of(slow));

        ThreadPoolTaskExecutor executor = buildExecutor(3);
        try {
            ToolExecutionEngine engine = new ToolExecutionEngine(registry, guard, props, mapper, executor, null);
            ToolExecutionContext ctx = new ToolExecutionContext(
                    "req-par-timeout", "conv-1", "user-1", "dairy-B", "OWNER", Set.of("OWNER"),
                    Instant.now().plusSeconds(10), new ToolExecutionBudget(8, 1, 5));

            List<AssistantMessage.ToolCall> calls = List.of(
                    new AssistantMessage.ToolCall("c1", "function", "getFeedStock", "{}"),
                    new AssistantMessage.ToolCall("c2", "function", "getExpenseAnalysis", "{}")
            );

            List<ToolExecutionResult> results = engine.executeBatch(calls, ctx, "PARALLEL");
            assertEquals(2, results.size());
            assertTrue(results.get(0).success(), "Fast sibling tool must succeed");
            assertFalse(results.get(1).success(), "Slow tool must time out");
            assertEquals(ToolStatus.TIMEOUT, results.get(1).status());
        } finally {
            executor.shutdown();
        }
    }

    @Test
    void dependentToolBlockedUntilPrerequisiteSucceeds() {
        ObjectMapper mapper = new ObjectMapper();
        ExecutionProperties props = new ExecutionProperties();
        ToolExecutionGuard guard = new ToolExecutionGuard(mapper, props);
        ToolRegistry registry = mock(ToolRegistry.class);
        ToolDefinition ledger = delayedTool("getFarmerLedger", "farmer", 10, new AtomicInteger(), new AtomicInteger(), new CopyOnWriteArrayList<>(), mapper);
        when(registry.findAuthorizedTool(anyString(), any())).thenAnswer(inv -> registry.findTool(inv.getArgument(0)));
        when(registry.findTool("getFarmerLedger")).thenReturn(Optional.of(ledger));
        when(registry.findTool(anyString())).thenAnswer(inv -> "getFarmerLedger".equals(inv.getArgument(0)) ? Optional.of(ledger) : Optional.empty());

        ThreadPoolTaskExecutor executor = buildExecutor(2);
        try {
            ToolExecutionEngine engine = new ToolExecutionEngine(registry, guard, props, mapper, executor, null);
            ToolExecutionContext ctx = new ToolExecutionContext(
                    "req-dep", "conv-1", "user-1", "dairy-C", "OWNER", Set.of("OWNER"),
                    Instant.now().plusSeconds(10), new ToolExecutionBudget(8, 1, 5));
            ctx.recordToolFailure("searchFarmers", ToolStatus.TIMEOUT);

            ToolExecutionResult blocked = engine.executeSingle(
                    new AssistantMessage.ToolCall("c1", "function", "getFarmerLedger", "{\"farmerId\":\"f1\"}"),
                    ctx,
                    "SINGLE"
            );
            assertFalse(blocked.success());
            assertEquals(ToolStatus.DEPENDENCY_FAILED, blocked.status());
        } finally {
            executor.shutdown();
        }
    }
}
