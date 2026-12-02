package com.smartdairy.ai.tools.analytics;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Domain tools for daily collection trends, expense analysis, and dairy summary analytics.
 */
@Component
public class AnalyticsTools {

    private static final String DOMAIN = "analytics";
    private static final Set<String> ALLOWED_ROLES = Set.of("OWNER", "ADMIN", "ACCOUNTANT", "MANAGER");

    private final DairyBackendClient backendClient;
    private final ToolExecutionHelper executionHelper;

    public AnalyticsTools(DairyBackendClient backendClient, ToolExecutionHelper executionHelper) {
        this.backendClient = backendClient;
        this.executionHelper = executionHelper;
    }

    @Tool(description = """
            Retrieve daily milk collection trends (entries, litres, amount, average fat/SNF per day)
            for a specified date range in YYYY-MM-DD format.
            """)
    public ToolResult getCollectionTrends(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate,
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getCollectionTrends", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getDailyAnalytics(tenantId, startDate, endDate, p, l);
        });
    }

    @Tool(description = """
            Retrieve expense and outflow breakdown across categories for a date range in YYYY-MM-DD format.
            """)
    public ToolResult getExpenseAnalysis(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getExpenseAnalysis", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getExpenseSummary(tenantId, startDate, endDate);
        });
    }

    @Tool(description = """
            Retrieve milk collection revenue summary for profit/loss comparison within a date range (YYYY-MM-DD).
            Combine with getExpenseAnalysis to compare inflows and outflows.
            """)
    public ToolResult getCollectionRevenueSummary(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getCollectionRevenueSummary", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getCollectionSummary(tenantId, startDate, endDate, 1, 20);
        });
    }
}

