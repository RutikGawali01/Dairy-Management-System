package com.smartdairy.ai.execution;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Monotonic (System.nanoTime) per-request latency tracker for the AI assistant lifecycle.
 * Distinguishes individual tool durations from wall-clock parallel/sequential batch durations.
 */
public final class RequestLatencyTracker {

    private final String requestId;
    private final long requestStartNs;
    private final AtomicLong sttMs = new AtomicLong(-1L);
    private final AtomicLong initialLlmMs = new AtomicLong(-1L);
    private final AtomicLong finalLlmMs = new AtomicLong(-1L);
    private final AtomicLong additionalLlmMs = new AtomicLong(0L);
    private final AtomicLong ttsMs = new AtomicLong(-1L);
    private final AtomicLong timeToFirstProgressMs = new AtomicLong(-1L);
    private final AtomicLong timeToFirstTextDeltaMs = new AtomicLong(-1L);
    private final AtomicInteger llmCalls = new AtomicInteger(0);
    private final AtomicLong inputTokens = new AtomicLong(0L);
    private final AtomicLong outputTokens = new AtomicLong(0L);
    private final List<ToolBatchTiming> toolBatches = Collections.synchronizedList(new ArrayList<>());

    public RequestLatencyTracker(String requestId) {
        this.requestId = requestId;
        this.requestStartNs = System.nanoTime();
    }

    public String getRequestId() {
        return requestId;
    }

    public int getLlmCallCount() {
        return llmCalls.get();
    }

    public void setSttMs(long durationMs) {
        this.sttMs.set(Math.max(0L, durationMs));
    }

    public void recordLlmCall(long durationMs, boolean isInitial, long inTokens, long outTokens) {
        long clamped = Math.max(0L, durationMs);
        llmCalls.incrementAndGet();
        if (inTokens > 0) {
            inputTokens.addAndGet(inTokens);
        }
        if (outTokens > 0) {
            outputTokens.addAndGet(outTokens);
        }
        if (isInitial) {
            initialLlmMs.set(clamped);
        } else {
            long prevFinal = finalLlmMs.getAndSet(clamped);
            if (prevFinal >= 0L) {
                additionalLlmMs.addAndGet(prevFinal);
            }
        }
    }

    public void recordToolBatch(String pattern, long wallClockMs, List<ToolExecutionResult> results) {
        long wall = Math.max(0L, wallClockMs);
        long sumIndividual = 0L;
        long maxIndividual = 0L;
        List<Map<String, Object>> tools = new ArrayList<>();
        if (results != null) {
            for (ToolExecutionResult r : results) {
                long d = Math.max(0L, r.durationMs());
                sumIndividual += d;
                if (d > maxIndividual) {
                    maxIndividual = d;
                }
                Map<String, Object> item = new LinkedHashMap<>();
                item.put("toolName", r.toolName());
                item.put("status", r.status() != null ? r.status().name() : "UNKNOWN");
                item.put("durationMs", d);
                tools.add(item);
            }
        }
        long baseline = "PARALLEL".equals(pattern) ? maxIndividual : sumIndividual;
        long orchestrationOverheadMs = Math.max(0L, wall - baseline);
        toolBatches.add(new ToolBatchTiming(
                pattern,
                wall,
                sumIndividual,
                maxIndividual,
                orchestrationOverheadMs,
                tools
        ));
    }

    public void setTtsMs(long durationMs) {
        this.ttsMs.set(Math.max(0L, durationMs));
    }

    public void markFirstProgress() {
        timeToFirstProgressMs.compareAndSet(-1L, elapsedTotalMs());
    }

    public void markFirstTextDelta() {
        timeToFirstTextDeltaMs.compareAndSet(-1L, elapsedTotalMs());
    }

    public long elapsedTotalMs() {
        return Math.max(0L, (System.nanoTime() - requestStartNs) / 1_000_000L);
    }

    public long totalToolWallClockMs() {
        synchronized (toolBatches) {
            long total = 0L;
            for (ToolBatchTiming batch : toolBatches) {
                total += batch.wallClockMs();
            }
            return total;
        }
    }

    public long totalToolSequentialEquivalentMs() {
        synchronized (toolBatches) {
            long total = 0L;
            for (ToolBatchTiming batch : toolBatches) {
                total += batch.sumIndividualMs();
            }
            return total;
        }
    }

    public long totalOrchestrationOverheadMs() {
        synchronized (toolBatches) {
            long total = 0L;
            for (ToolBatchTiming batch : toolBatches) {
                total += batch.orchestrationOverheadMs();
            }
            return total;
        }
    }

    public Map<String, Object> toMetadataMap(int responsePayloadBytes) {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("requestId", requestId);
        map.put("totalAssistantMs", elapsedTotalMs());
        if (sttMs.get() >= 0L) {
            map.put("sttMs", sttMs.get());
        }
        if (initialLlmMs.get() >= 0L) {
            map.put("initialLlmToolSelectionMs", initialLlmMs.get());
        }
        if (finalLlmMs.get() >= 0L) {
            map.put("finalLlmSynthesisMs", finalLlmMs.get());
        }
        if (additionalLlmMs.get() > 0L) {
            map.put("intermediateLlmMs", additionalLlmMs.get());
        }
        map.put("llmCallCount", llmCalls.get());
        map.put("llmInputTokens", inputTokens.get());
        map.put("llmOutputTokens", outputTokens.get());
        map.put("toolWallClockMs", totalToolWallClockMs());
        map.put("toolSequentialEquivalentMs", totalToolSequentialEquivalentMs());
        map.put("toolOrchestrationOverheadMs", totalOrchestrationOverheadMs());
        synchronized (toolBatches) {
            if (!toolBatches.isEmpty()) {
                map.put("toolBatches", List.copyOf(toolBatches));
            }
        }
        if (ttsMs.get() >= 0L) {
            map.put("ttsMs", ttsMs.get());
        }
        if (timeToFirstProgressMs.get() >= 0L) {
            map.put("timeToFirstProgressMs", timeToFirstProgressMs.get());
        }
        if (timeToFirstTextDeltaMs.get() >= 0L) {
            map.put("timeToFirstTextDeltaMs", timeToFirstTextDeltaMs.get());
        }
        map.put("responsePayloadBytes", Math.max(0, responsePayloadBytes));
        return map;
    }

    public record ToolBatchTiming(
            String pattern,
            long wallClockMs,
            long sumIndividualMs,
            long maxIndividualMs,
            long orchestrationOverheadMs,
            List<Map<String, Object>> tools
    ) {
    }
}

