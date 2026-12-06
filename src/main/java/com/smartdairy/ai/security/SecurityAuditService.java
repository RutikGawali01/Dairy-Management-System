package com.smartdairy.ai.security;

import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.Map;

/**
 * Centralized security audit logger for unauthorized tool attempts, RBAC denials,
 * cross-tenant/conversation violations, service auth failures, and guardrail/injection blocks.
 * Never logs raw JWTs, API keys, complete prompts, or financial payloads.
 */
@Service
public class SecurityAuditService {

    private static final Logger log = LoggerFactory.getLogger("SECURITY_AUDIT");

    private final MeterRegistry meterRegistry;

    public SecurityAuditService(@Autowired(required = false) MeterRegistry meterRegistry) {
        this.meterRegistry = meterRegistry;
    }

    public void logEvent(
            String eventType,
            String correlationId,
            String actorId,
            String dairyId,
            String role,
            String attemptedCapability,
            String outcome,
            String safeReason) {
        String ts = Instant.now().toString();
        String safeReq = sanitize(correlationId, 64);
        String safeActor = sanitize(actorId, 64);
        String safeDairy = sanitize(dairyId, 64);
        String safeRole = sanitize(role, 24);
        String safeCap = sanitize(attemptedCapability, 64);
        String safeOut = sanitize(outcome, 24);
        String safeWhy = sanitize(safeReason, 160);

        log.warn("SECURITY_AUDIT timestamp={} correlationId={} actorId={} dairyId={} role={} capability={} outcome={} reason={}",
                ts, safeReq, safeActor, safeDairy, safeRole, safeCap, safeOut, safeWhy);

        if (meterRegistry != null) {
            meterRegistry.counter("smartdairy.ai.security.events",
                    "eventType", sanitize(eventType, 32),
                    "outcome", safeOut)
                    .increment();
        }
    }

    public Map<String, String> buildStructuredEvent(
            String eventType,
            String correlationId,
            String actorId,
            String dairyId,
            String role,
            String attemptedCapability,
            String outcome,
            String safeReason) {
        return Map.of(
                "timestamp", Instant.now().toString(),
                "eventType", sanitize(eventType, 32),
                "correlationId", sanitize(correlationId, 64),
                "actorId", sanitize(actorId, 64),
                "dairyId", sanitize(dairyId, 64),
                "role", sanitize(role, 24),
                "attemptedCapability", sanitize(attemptedCapability, 64),
                "outcome", sanitize(outcome, 24),
                "reason", sanitize(safeReason, 160)
        );
    }

    private static String sanitize(String raw, int maxLen) {
        if (!StringUtils.hasText(raw)) {
            return "unknown";
        }
        String cleaned = raw.replaceAll("[\\r\\n\\t]+", " ").trim();
        // Redact anything resembling Bearer/JWT tokens
        cleaned = cleaned.replaceAll("Bearer\\s+[A-Za-z0-9._-]+", "Bearer [REDACTED]");
        cleaned = cleaned.replaceAll("eyJ[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+", "[JWT_REDACTED]");
        return cleaned.length() > maxLen ? cleaned.substring(0, maxLen) : cleaned;
    }
}

