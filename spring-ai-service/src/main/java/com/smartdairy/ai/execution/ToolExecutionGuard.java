package com.smartdairy.ai.execution;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Iterator;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Semaphore;

/**
 * Enforces rate limits, concurrency backpressure, canonical argument fingerprinting,
 * result-size bounds, and untrusted-data prompt-injection framing.
 */
@Component
public class ToolExecutionGuard {

    private final ObjectMapper canonicalMapper;
    private final ExecutionProperties properties;
    private final ConcurrentHashMap<String, Deque<Instant>> requestWindows = new ConcurrentHashMap<>();
    private final Semaphore concurrencyLimiter;

    public ToolExecutionGuard(ObjectMapper objectMapper, ExecutionProperties properties) {
        this.canonicalMapper = objectMapper.copy()
                .configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);
        this.properties = properties;
        this.concurrencyLimiter = new Semaphore(properties.getMaxConcurrentRequests());
    }

    public void checkRateLimit(String tenantId, String userId) {
        String key = (tenantId != null ? tenantId : "default") + ":" + (userId != null ? userId : "default");
        Instant now = Instant.now();
        Instant cutoff = now.minusSeconds(60);

        if (requestWindows.size() > 1000) {
            requestWindows.entrySet().removeIf(entry -> {
                synchronized (entry.getValue()) {
                    while (!entry.getValue().isEmpty() && entry.getValue().peekFirst().isBefore(cutoff)) {
                        entry.getValue().pollFirst();
                    }
                    return entry.getValue().isEmpty();
                }
            });
        }

        Deque<Instant> window = requestWindows.computeIfAbsent(key, k -> new ArrayDeque<>());
        synchronized (window) {
            while (!window.isEmpty() && window.peekFirst().isBefore(cutoff)) {
                window.pollFirst();
            }
            if (window.size() >= properties.getRateLimitPerMinute()) {
                throw new AiServiceException("Too many AI assistant requests. Please wait a moment and try again.");
            }
            window.addLast(now);
        }
    }

    public void acquireConcurrencySlot() {
        if (!concurrencyLimiter.tryAcquire()) {
            throw new AiServiceException("AI assistant is currently at capacity. Please try again shortly.");
        }
    }

    public void releaseConcurrencySlot() {
        concurrencyLimiter.release();
    }

    public String normalizeArguments(String rawArgs) {
        if (!StringUtils.hasText(rawArgs)) {
            return "{}";
        }
        try {
            JsonNode node = canonicalMapper.readTree(rawArgs);
            if (node == null || node.isNull()) {
                return "{}";
            }
            if (!node.isObject()) {
                throw new IllegalArgumentException("Tool arguments must be a JSON object");
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> sorted = canonicalMapper.convertValue(node, TreeMap.class);
            return canonicalMapper.writeValueAsString(sorted);
        } catch (IllegalArgumentException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalArgumentException("Malformed JSON tool arguments");
        }
    }

    public String fingerprint(String toolName, String normalizedArgs, String tenantId) {
        return toolName + "|" + (tenantId != null ? tenantId : "default") + "|" + normalizedArgs;
    }

    public NormalizedOutput normalizeOutput(String toolName, ToolResult result, int maxResultBytesOverride) {
        int maxRecords = Math.min(properties.getMaxDetailedRecords(), properties.getAiPromptMaxRecords());
        int maxBytes = maxResultBytesOverride > 0 ? Math.min(maxResultBytesOverride, properties.getMaxResultBytes()) : properties.getMaxResultBytes();

        ObjectNode envelope = canonicalMapper.createObjectNode();
        envelope.put("_untrustedBusinessDataOnly", true);
        envelope.put("tool", toolName);
        envelope.put("retrievedAt", Instant.now().toString());
        envelope.put("success", result != null && result.success());

        boolean truncated = false;
        int recordCount = 0;
        if (result == null) {
            envelope.put("error", "Empty tool result");
        } else if (!result.success()) {
            envelope.put("error", result.error() != null ? result.error() : "Tool execution failed");
        } else {
            JsonNode rawTree = canonicalMapper.valueToTree(result.data());
            JsonNode compactTree = compactForModel(rawTree);
            recordCount = countRecords(compactTree);
            TruncationOutcome outcome = capArrays(compactTree, maxRecords);
            truncated = outcome.truncated;
            envelope.set("data", outcome.node);
            envelope.put("recordCount", recordCount);
            if (truncated) {
                envelope.put("truncated", true);
                envelope.put("maxDetailedRecords", maxRecords);
                envelope.put("truncationNotice", "Truncated to " + maxRecords + " records; dataset incomplete.");
            } else {
                envelope.put("truncated", false);
            }
        }

        try {
            String json = canonicalMapper.writeValueAsString(envelope);
            if (json.getBytes(StandardCharsets.UTF_8).length <= maxBytes) {
                return new NormalizedOutput(json, truncated, recordCount);
            }

            // Hard byte-size cap fallback while preserving valid JSON + truncation flag
            ObjectNode compact = canonicalMapper.createObjectNode();
            compact.put("_untrustedBusinessDataOnly", true);
            compact.put("tool", toolName);
            compact.put("retrievedAt", Instant.now().toString());
            compact.put("success", result != null && result.success());
            compact.put("truncated", true);
            compact.put("recordCount", recordCount);
            compact.put("truncationNotice", "Response exceeded maximum size (" + maxBytes + " bytes). Ask with narrower filters or pagination.");
            if (result != null && result.error() != null) {
                compact.put("error", result.error());
            }
            return new NormalizedOutput(canonicalMapper.writeValueAsString(compact), true, recordCount);
        } catch (Exception ex) {
            return new NormalizedOutput("{\"success\":false,\"error\":\"Failed to serialize tool result\"}", false, 0);
        }
    }

    private JsonNode compactForModel(JsonNode node) {
        if (node == null || node.isNull()) {
            return node;
        }
        if (node.isArray()) {
            com.fasterxml.jackson.databind.node.ArrayNode arr = canonicalMapper.createArrayNode();
            for (JsonNode item : node) {
                arr.add(compactForModel(item));
            }
            return arr;
        }
        if (node.isObject()) {
            ObjectNode obj = canonicalMapper.createObjectNode();
            boolean hasBusinessCode = node.hasNonNull("farmerCode")
                    || node.hasNonNull("customerCode")
                    || node.hasNonNull("code");
            var fields = node.fields();
            while (fields.hasNext()) {
                var entry = fields.next();
                String key = entry.getKey();
                JsonNode val = entry.getValue();
                if (val == null || val.isNull()) {
                    continue;
                }
                if ("createdAt".equals(key) || "updatedAt".equals(key)
                        || "rateChartId".equals(key) || "adminId".equals(key)
                        || "purchaseId".equals(key)) {
                    continue;
                }
                if (hasBusinessCode && ("id".equals(key) || "customerId".equals(key))) {
                    continue;
                }
                obj.set(key, compactForModel(val));
            }
            return obj;
        }
        return node;
    }

    private int countRecords(JsonNode dataTree) {
        if (dataTree == null || dataTree.isNull()) {
            return 0;
        }
        if (dataTree.isArray()) {
            return dataTree.size();
        }
        if (dataTree.isObject()) {
            for (String key : new String[]{"items", "records", "entries"}) {
                if (dataTree.has(key) && dataTree.get(key).isArray()) {
                    return dataTree.get(key).size();
                }
            }
            return 1;
        }
        return 1;
    }

    private TruncationOutcome capArrays(JsonNode node, int maxRecords) {
        if (node == null || node.isNull()) {
            return new TruncationOutcome(node, false);
        }
        if (node.isArray()) {
            ArrayNode arr = (ArrayNode) node;
            if (arr.size() <= maxRecords) {
                return new TruncationOutcome(arr, false);
            }
            ArrayNode sliced = canonicalMapper.createArrayNode();
            for (int i = 0; i < maxRecords; i++) {
                sliced.add(arr.get(i));
            }
            return new TruncationOutcome(sliced, true);
        }
        if (node.isObject()) {
            ObjectNode obj = (ObjectNode) node.deepCopy();
            boolean anyTruncated = false;
            Iterator<Map.Entry<String, JsonNode>> fields = obj.fields();
            while (fields.hasNext()) {
                Map.Entry<String, JsonNode> entry = fields.next();
                if (entry.getValue().isArray()) {
                    TruncationOutcome child = capArrays(entry.getValue(), maxRecords);
                    if (child.truncated) {
                        obj.set(entry.getKey(), child.node);
                        anyTruncated = true;
                    }
                }
            }
            return new TruncationOutcome(obj, anyTruncated);
        }
        return new TruncationOutcome(node, false);
    }

    private record TruncationOutcome(JsonNode node, boolean truncated) {
    }

    public record NormalizedOutput(String json, boolean truncated, int recordCount) {
    }
}

