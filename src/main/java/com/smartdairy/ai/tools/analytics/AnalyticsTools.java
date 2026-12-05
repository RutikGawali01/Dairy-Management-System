package com.smartdairy.ai.tools.analytics;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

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
            Retrieve milk collection procurement summary within a date range (YYYY-MM-DD).
            Note: milk collection amount is procurement cost, not dairy sales revenue.
            """)
    public ToolResult getCollectionRevenueSummary(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getCollectionRevenueSummary", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getCollectionSummary(tenantId, startDate, endDate, 1, 20);
        });
    }

    @Tool(description = """
            PREFERRED for cross-module farmer questions: find and rank farmers by milk collection,
            outstanding feed credit, outstanding advances, and pending payments in a single aggregated query.
            Use this instead of calling per-farmer tools repeatedly.
            """)
    public ToolResult getFarmerOutstandingSummary(
            @ToolParam(description = "Optional farmer ID", required = false) String farmerId,
            @ToolParam(description = "Optional numeric farmer code", required = false) Integer farmerCode,
            @ToolParam(description = "Period start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "Period end date in YYYY-MM-DD format", required = false) String endDate,
            @ToolParam(description = "Filter farmers with milk collection in period", required = false) Boolean hasMilkCollection,
            @ToolParam(description = "Filter farmers with current outstanding feed credit", required = false) Boolean hasOutstandingFeed,
            @ToolParam(description = "Filter farmers with current outstanding advances", required = false) Boolean hasOutstandingAdvance,
            @ToolParam(description = "Filter farmers with unsettled pending milk payments", required = false) Boolean hasPendingPayment,
            @ToolParam(description = "Filter farmers who purchased feed on credit during period", required = false) Boolean purchasedFeedOnCreditInPeriod,
            @ToolParam(description = "Optional milk type filter: COW or BUFFALO", required = false) String milkType,
            @ToolParam(description = "Sort field: milkQuantity, milkCollectionAmount, feedOutstanding, advanceOutstanding, pendingPayment, farmerCode, farmerName", required = false) String sortBy,
            @ToolParam(description = "Sort order: asc or desc", required = false) String sortOrder,
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getFarmerOutstandingSummary", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            String normalizedMilkType = validateOptionalMilkType(milkType);
            String normalizedSortBy = validateOptionalSortBy(sortBy);
            String normalizedSortOrder = validateOptionalSortOrder(sortOrder);
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getFarmerOutstandingSummary(
                    tenantId, farmerId, farmerCode, startDate, endDate,
                    hasMilkCollection, hasOutstandingFeed, hasOutstandingAdvance,
                    hasPendingPayment, purchasedFeedOnCreditInPeriod,
                    normalizedMilkType, normalizedSortBy, normalizedSortOrder, p, l
            );
        });
    }

    @Tool(description = """
            PREFERRED for a single farmer's consolidated financial summary (milk procurement, feed purchases,
            outstanding feed credit, advances issued, outstanding advance balance, finalized settlements, and pending payment).
            """)
    public ToolResult getFarmerBusinessSummary(
            @ToolParam(description = "Farmer ID", required = false) String farmerId,
            @ToolParam(description = "Numeric farmer code (e.g. 101)", required = false) Integer farmerCode,
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getFarmerBusinessSummary", ALLOWED_ROLES, tenantId -> {
            if (!StringUtils.hasText(farmerId) && farmerCode == null) {
                throw new IllegalArgumentException("Either farmerId or farmerCode is required");
            }
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getFarmerBusinessSummary(tenantId, farmerId, farmerCode, startDate, endDate);
        });
    }

    @Tool(description = """
            PREFERRED for overall dairy business summary over a date range: milk collection totals,
            active supplying farmers, feed sales, feed purchases, finalized settlements, and current outstanding balances.
            """)
    public ToolResult getBusinessOverview(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getBusinessOverview", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getBusinessOverview(tenantId, startDate, endDate);
        });
    }

    @Tool(description = """
            PREFERRED for comparing two business periods (e.g., this month vs last month) with backend-computed
            deltas and percentage changes. All 4 dates must be in YYYY-MM-DD format.
            """)
    public ToolResult compareBusinessPeriods(
            @ToolParam(description = "Current period start date (YYYY-MM-DD)") String currentStartDate,
            @ToolParam(description = "Current period end date (YYYY-MM-DD)") String currentEndDate,
            @ToolParam(description = "Previous period start date (YYYY-MM-DD)") String previousStartDate,
            @ToolParam(description = "Previous period end date (YYYY-MM-DD)") String previousEndDate) {
        return executionHelper.execute(DOMAIN, "compareBusinessPeriods", ALLOWED_ROLES, tenantId -> {
            String cs = ToolValidation.requireNonBlank(currentStartDate, "currentStartDate");
            String ce = ToolValidation.requireNonBlank(currentEndDate, "currentEndDate");
            String ps = ToolValidation.requireNonBlank(previousStartDate, "previousStartDate");
            String pe = ToolValidation.requireNonBlank(previousEndDate, "previousEndDate");
            ToolValidation.validateDateRange(cs, ce);
            ToolValidation.validateDateRange(ps, pe);
            return backendClient.compareBusinessPeriods(tenantId, cs, ce, ps, pe);
        });
    }

    private String validateOptionalMilkType(String milkType) {
        if (!StringUtils.hasText(milkType)) {
            return null;
        }
        String norm = milkType.trim().toUpperCase();
        if (!"COW".equals(norm) && !"BUFFALO".equals(norm)) {
            throw new IllegalArgumentException("milkType must be COW or BUFFALO");
        }
        return norm;
    }

    private String validateOptionalSortBy(String sortBy) {
        if (!StringUtils.hasText(sortBy)) {
            return null;
        }
        String trimmed = sortBy.trim();
        Set<String> allowed = Set.of(
                "milkQuantity", "milkCollectionAmount", "feedOutstanding",
                "advanceOutstanding", "pendingPayment", "farmerCode", "farmerName"
        );
        if (!allowed.contains(trimmed)) {
            throw new IllegalArgumentException("Unsupported sortBy field: " + trimmed);
        }
        return trimmed;
    }

    private String validateOptionalSortOrder(String sortOrder) {
        if (!StringUtils.hasText(sortOrder)) {
            return null;
        }
        String norm = sortOrder.trim().toLowerCase();
        if (!"asc".equals(norm) && !"desc".equals(norm)) {
            throw new IllegalArgumentException("sortOrder must be asc or desc");
        }
        return norm;
    }
}

