package com.smartdairy.ai.tools;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.client.TenantContext;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * Read-only Spring AI tools backed by the Node.js {@code /api/ai/*} endpoints.
 * Tenant/dairy ID is always read from {@link TenantContext} so the LLM can never
 * choose or override its own dairy ID or role.
 */
@Component
public class DairyReadTools {

    private final DairyBackendClient backendClient;

    public DairyReadTools(DairyBackendClient backendClient) {
        this.backendClient = backendClient;
    }

    private static String requireTenant() {
        String tenantId = TenantContext.getTenantId();
        return StringUtils.hasText(tenantId) ? tenantId : "default";
    }

    @Tool(description = "Get today's milk collection summary and paginated entries for the dairy")
    public String getTodayCollection(
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size (1-100)", required = false) Integer limit) {
        return backendClient.getTodayCollection(
                requireTenant(),
                page != null ? page : 1,
                limit != null ? limit : 20
        );
    }

    @Tool(description = "Get milk collection summary for a date range (YYYY-MM-DD)")
    public String getCollectionSummary(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return backendClient.getCollectionSummary(requireTenant(), startDate, endDate, 1, 20);
    }

    @Tool(description = "Search farmers by code, name, or mobile number")
    public String searchFarmers(
            @ToolParam(description = "Farmer code, name, or mobile search term", required = false) String query) {
        return backendClient.searchFarmers(requireTenant(), query, 1, 20);
    }

    @Tool(description = "Get a farmer's consolidated milk, feed, and advance ledger by farmer ID or code")
    public String getFarmerLedger(
            @ToolParam(description = "Farmer ID or farmer code (e.g. 105)") String farmerIdOrCode,
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return backendClient.getFarmerLedger(requireTenant(), farmerIdOrCode, startDate, endDate);
    }

    @Tool(description = "Get pending farmer payments and total pending payout amount")
    public String getPendingPayments() {
        return backendClient.getPendingPayments(requireTenant(), 1, 20);
    }

    @Tool(description = "Get available feed inventory stock and valuation")
    public String getFeedStock() {
        return backendClient.getFeedStock(requireTenant(), 1, 20);
    }

    @Tool(description = "Get dairy expense/outflow summary (feed purchases, advances, settlements) for a date range")
    public String getExpenseSummary(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return backendClient.getExpenseSummary(requireTenant(), startDate, endDate);
    }

    @Tool(description = "Get daily milk collection analytics trends for a date range (YYYY-MM-DD)")
    public String getDailyAnalytics(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return backendClient.getDailyAnalytics(requireTenant(), startDate, endDate, 1, 20);
    }
}

