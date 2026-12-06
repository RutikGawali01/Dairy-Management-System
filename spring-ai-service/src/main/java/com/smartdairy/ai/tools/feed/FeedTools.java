package com.smartdairy.ai.tools.feed;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Domain tools for feed inventory stock and valuation queries.
 */
@Component
public class FeedTools {

    private static final String DOMAIN = "feed";
    private static final Set<String> ALLOWED_ROLES = Set.of("OWNER", "ADMIN", "OPERATOR", "ACCOUNTANT", "MANAGER");

    private final DairyBackendClient backendClient;
    private final ToolExecutionHelper executionHelper;

    public FeedTools(DairyBackendClient backendClient, ToolExecutionHelper executionHelper) {
        this.backendClient = backendClient;
        this.executionHelper = executionHelper;
    }

    @Tool(description = """
            Retrieve available feed inventory stock quantities, dealer names, and valuation
            for the authorized dairy.
            """)
    public ToolResult getFeedStock(
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getFeedStock", ALLOWED_ROLES, tenantId -> {
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getFeedStock(tenantId, p, l);
        });
    }
}

