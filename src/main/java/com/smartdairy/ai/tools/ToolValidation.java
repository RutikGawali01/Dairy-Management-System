package com.smartdairy.ai.tools;

import com.smartdairy.ai.client.TenantContext;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Set;

/**
 * Shared input, date, and permission validation helpers for all AI tools.
 */
public final class ToolValidation {

    private ToolValidation() {
    }

    public static String requireTenant() {
        String tenantId = TenantContext.getTenantId();
        if (!StringUtils.hasText(tenantId)) {
            throw new IllegalStateException("Authenticated dairy tenant context is missing");
        }
        return tenantId;
    }

    public static void requireAnyRole(Set<String> allowedRoles) {
        String role = TenantContext.getRole();
        if (!allowedRoles.contains(role)) {
            throw new SecurityException("Role '" + role + "' is not authorized to invoke this tool");
        }
    }

    public static String requireNonBlank(String value, String fieldName) {
        if (!StringUtils.hasText(value)) {
            throw new IllegalArgumentException(fieldName + " must not be blank");
        }
        return value.trim();
    }

    public static LocalDate parseOptionalIsoDate(String value, String fieldName) {
        if (!StringUtils.hasText(value)) {
            return null;
        }
        try {
            return LocalDate.parse(value.trim());
        } catch (DateTimeParseException ex) {
            throw new IllegalArgumentException(fieldName + " must be a valid date in YYYY-MM-DD format");
        }
    }

    public static void validateDateRange(String startDate, String endDate) {
        LocalDate start = parseOptionalIsoDate(startDate, "startDate");
        LocalDate end = parseOptionalIsoDate(endDate, "endDate");
        if (start != null && end != null && start.isAfter(end)) {
            throw new IllegalArgumentException("startDate must be on or before endDate");
        }
    }

    public static int normalizePage(Integer page) {
        int resolved = page != null ? page : 1;
        if (resolved < 1) {
            throw new IllegalArgumentException("page must be >= 1");
        }
        return resolved;
    }

    public static int normalizeLimit(Integer limit) {
        int resolved = limit != null ? limit : 10;
        if (resolved < 1 || resolved > 100) {
            throw new IllegalArgumentException("limit must be between 1 and 100");
        }
        return resolved;
    }
}

