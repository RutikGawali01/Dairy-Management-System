package com.smartdairy.ai.client;

import org.springframework.util.StringUtils;

/**
 * Holds the immutable authenticated dairy/tenant ID and role for the current request.
 * Tools read from this context so the LLM can never choose its own dairy ID or role.
 */
public final class TenantContext {

    public static final String DEFAULT_ROLE = "OWNER";

    private static final ThreadLocal<String> CURRENT_TENANT = new ThreadLocal<>();
    private static final ThreadLocal<String> CURRENT_ROLE = new ThreadLocal<>();

    private TenantContext() {
    }

    public static void setContext(String tenantId, String role) {
        CURRENT_TENANT.set(StringUtils.hasText(tenantId) ? tenantId.trim() : "default");
        CURRENT_ROLE.set(StringUtils.hasText(role) ? role.trim().toUpperCase() : DEFAULT_ROLE);
    }

    public static void setTenantId(String tenantId) {
        setContext(tenantId, DEFAULT_ROLE);
    }

    public static String getTenantId() {
        return CURRENT_TENANT.get();
    }

    public static String getRole() {
        String role = CURRENT_ROLE.get();
        return StringUtils.hasText(role) ? role : DEFAULT_ROLE;
    }

    public static void clear() {
        CURRENT_TENANT.remove();
        CURRENT_ROLE.remove();
    }
}
