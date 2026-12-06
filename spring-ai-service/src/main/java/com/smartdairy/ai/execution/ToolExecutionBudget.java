package com.smartdairy.ai.execution;

import java.util.concurrent.atomic.AtomicInteger;

/**
 * Thread-safe, atomic execution budget shared across sequential, parallel, and conditional
 * tool calls within a single assistant request. Never reset mid-request.
 */
public final class ToolExecutionBudget {

    private final int maxLogicalToolCalls;
    private final int maxPhysicalAttempts;
    private final int maxReasoningRounds;

    private final AtomicInteger logicalToolCalls = new AtomicInteger(0);
    private final AtomicInteger physicalAttempts = new AtomicInteger(0);
    private final AtomicInteger reasoningRounds = new AtomicInteger(0);

    public ToolExecutionBudget(int maxLogicalToolCalls, int maxRetryAttempts, int maxReasoningRounds) {
        this.maxLogicalToolCalls = Math.max(1, maxLogicalToolCalls);
        this.maxPhysicalAttempts = this.maxLogicalToolCalls * (1 + Math.max(0, maxRetryAttempts));
        this.maxReasoningRounds = Math.max(1, maxReasoningRounds);
    }

    public boolean tryReserveLogicalCall() {
        while (true) {
            int current = logicalToolCalls.get();
            if (current >= maxLogicalToolCalls) {
                return false;
            }
            if (logicalToolCalls.compareAndSet(current, current + 1)) {
                return true;
            }
        }
    }

    public boolean tryReservePhysicalAttempt() {
        while (true) {
            int current = physicalAttempts.get();
            if (current >= maxPhysicalAttempts) {
                return false;
            }
            if (physicalAttempts.compareAndSet(current, current + 1)) {
                return true;
            }
        }
    }

    public boolean tryAdvanceReasoningRound() {
        while (true) {
            int current = reasoningRounds.get();
            if (current >= maxReasoningRounds) {
                return false;
            }
            if (reasoningRounds.compareAndSet(current, current + 1)) {
                return true;
            }
        }
    }

    public int getLogicalToolCalls() {
        return logicalToolCalls.get();
    }

    public int getPhysicalAttempts() {
        return physicalAttempts.get();
    }

    public int getReasoningRounds() {
        return reasoningRounds.get();
    }

    public int getMaxLogicalToolCalls() {
        return maxLogicalToolCalls;
    }

    public int getMaxReasoningRounds() {
        return maxReasoningRounds;
    }
}

