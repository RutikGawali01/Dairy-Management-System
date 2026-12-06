package com.smartdairy.ai.tools.registry;

import java.time.Duration;
import java.util.Set;

/**
 * Immutable server-controlled metadata describing an approved read-only tool.
 */
public record ToolMetadata(
        String name,
        String domain,
        String description,
        Set<String> requiredRoles,
        boolean readOnly,
        Duration timeout,
        int maxResultSize,
        boolean retryEligible
) {
    public boolean isAuthorizedForRole(String role) {
        if (role == null || role.isBlank()) {
            return false;
        }
        return requiredRoles.contains(role.trim().toUpperCase());
    }
}

