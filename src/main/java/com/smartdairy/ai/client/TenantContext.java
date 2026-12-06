package com.smartdairy.ai.client;

import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.util.StringUtils;

/**
 * Holds the immutable authenticated dairy/tenant ID, user ID, role, active conversation ID,
 * and last tool execution result for the current request.
 */
public final class TenantContext {

    public static final String DEFAULT_ROLE = "OPERATOR";
    public static final String DEFAULT_USER_ID = "default-user";

    private static final ThreadLocal<String> CURRENT_TENANT = new ThreadLocal<>();
    private static final ThreadLocal<String> CURRENT_USER = new ThreadLocal<>();
    private static final ThreadLocal<String> CURRENT_ROLE = new ThreadLocal<>();
    private static final ThreadLocal<String> CURRENT_CONVERSATION = new ThreadLocal<>();
    private static final ThreadLocal<String> CURRENT_REQUEST_ID = new ThreadLocal<>();
    private static final ThreadLocal<ToolResult> LAST_TOOL_RESULT = new ThreadLocal<>();

    private TenantContext() {
    }

    public static void setContext(String tenantId, String userId, String role, String conversationId) {
        CURRENT_TENANT.set(StringUtils.hasText(tenantId) ? tenantId.trim() : "default");
        CURRENT_USER.set(StringUtils.hasText(userId) ? userId.trim() : DEFAULT_USER_ID);
        CURRENT_ROLE.set(StringUtils.hasText(role) ? role.trim().toUpperCase() : DEFAULT_ROLE);
        if (StringUtils.hasText(conversationId)) {
            CURRENT_CONVERSATION.set(conversationId.trim());
        } else {
            CURRENT_CONVERSATION.remove();
        }
    }

    public static void setContext(String tenantId, String role) {
        setContext(tenantId, DEFAULT_USER_ID, role, null);
    }

    public static void setTenantId(String tenantId) {
        setContext(tenantId, DEFAULT_USER_ID, DEFAULT_ROLE, null);
    }

    public static String getTenantId() {
        return CURRENT_TENANT.get();
    }

    public static String getUserId() {
        String userId = CURRENT_USER.get();
        return StringUtils.hasText(userId) ? userId : DEFAULT_USER_ID;
    }

    public static String getRole() {
        String role = CURRENT_ROLE.get();
        return StringUtils.hasText(role) ? role : DEFAULT_ROLE;
    }

    public static String getConversationId() {
        return CURRENT_CONVERSATION.get();
    }

    public static void setRequestId(String requestId) {
        if (StringUtils.hasText(requestId)) {
            CURRENT_REQUEST_ID.set(requestId.trim());
        } else {
            CURRENT_REQUEST_ID.remove();
        }
    }

    public static String getRequestId() {
        return CURRENT_REQUEST_ID.get();
    }

    public static void setLastToolResult(ToolResult result) {
        LAST_TOOL_RESULT.set(result);
    }

    public static ToolResult getLastToolResult() {
        return LAST_TOOL_RESULT.get();
    }

    public static void clear() {
        CURRENT_TENANT.remove();
        CURRENT_USER.remove();
        CURRENT_ROLE.remove();
        CURRENT_CONVERSATION.remove();
        CURRENT_REQUEST_ID.remove();
        LAST_TOOL_RESULT.remove();
    }
}
