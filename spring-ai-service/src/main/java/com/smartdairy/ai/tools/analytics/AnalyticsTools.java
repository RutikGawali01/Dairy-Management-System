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

    @Tool(description = "Daily milk collection trends (entries, litres, amount, avg fat/SNF) for a date range.")
    public ToolResult getCollectionTrends(
            @ToolParam(description = "Start date (YYYY-MM-DD)", required = false) String startDate,
            @ToolParam(description = "End date (YYYY-MM-DD)", required = false) String endDate,
            @ToolParam(description = "Page >= 1", required = false) Integer page,
            @ToolParam(description = "Limit 1-100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getCollectionTrends", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getDailyAnalytics(tenantId, startDate, endDate, p, l);
        });
    }

    @Tool(description = "Expense and outflow breakdown by category for a date range.")
    public ToolResult getExpenseAnalysis(
            @ToolParam(description = "Start date (YYYY-MM-DD)", required = false) String startDate,
            @ToolParam(description = "End date (YYYY-MM-DD)", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getExpenseAnalysis", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getExpenseSummary(tenantId, startDate, endDate);
        });
    }

    @Tool(description = "Milk collection procurement summary (cost, not dairy sales revenue) for a date range.")
    public ToolResult getCollectionRevenueSummary(
            @ToolParam(description = "Start date (YYYY-MM-DD)", required = false) String startDate,
            @ToolParam(description = "End date (YYYY-MM-DD)", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getCollectionRevenueSummary", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getCollectionSummary(tenantId, startDate, endDate, 1, 20);
        });
    }

    @Tool(description = "PREFERRED cross-module farmer query: filter/rank farmers by milk collection, feed credit, advances, and pending payments.")
    public ToolResult getFarmerOutstandingSummary(
            @ToolParam(description = "Farmer ID", required = false) String farmerId,
            @ToolParam(description = "Numeric farmer code", required = false) Integer farmerCode,
            @ToolParam(description = "Start date (YYYY-MM-DD)", required = false) String startDate,
            @ToolParam(description = "End date (YYYY-MM-DD)", required = false) String endDate,
            @ToolParam(description = "Has milk in period", required = false) Boolean hasMilkCollection,
            @ToolParam(description = "Has feed credit", required = false) Boolean hasOutstandingFeed,
            @ToolParam(description = "Has advance balance", required = false) Boolean hasOutstandingAdvance,
            @ToolParam(description = "Has pending payment", required = false) Boolean hasPendingPayment,
            @ToolParam(description = "Bought feed on credit in period", required = false) Boolean purchasedFeedOnCreditInPeriod,
            @ToolParam(description = "COW or BUFFALO", required = false) String milkType,
            @ToolParam(description = "Sort: milkQuantity|milkCollectionAmount|feedOutstanding|advanceOutstanding|pendingPayment|farmerCode|farmerName", required = false) String sortBy,
            @ToolParam(description = "asc or desc", required = false) String sortOrder,
            @ToolParam(description = "Page >= 1", required = false) Integer page,
            @ToolParam(description = "Limit 1-100", required = false) Integer limit) {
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

    @Tool(description = "PREFERRED single-farmer consolidated summary: milk, feed, advances, settlements, and pending payment.")
    public ToolResult getFarmerBusinessSummary(
            @ToolParam(description = "Farmer ID", required = false) String farmerId,
            @ToolParam(description = "Farmer code (e.g. 101)", required = false) Integer farmerCode,
            @ToolParam(description = "Start date (YYYY-MM-DD)", required = false) String startDate,
            @ToolParam(description = "End date (YYYY-MM-DD)", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getFarmerBusinessSummary", ALLOWED_ROLES, tenantId -> {
            if (!StringUtils.hasText(farmerId) && farmerCode == null) {
                throw new IllegalArgumentException("Either farmerId or farmerCode is required");
            }
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getFarmerBusinessSummary(tenantId, farmerId, farmerCode, startDate, endDate);
        });
    }

    @Tool(description = "PREFERRED overall dairy business summary (milk, active farmers, feed, settlements, current balances) for a date range.")
    public ToolResult getBusinessOverview(
            @ToolParam(description = "Start date (YYYY-MM-DD)", required = false) String startDate,
            @ToolParam(description = "End date (YYYY-MM-DD)", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getBusinessOverview", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getBusinessOverview(tenantId, startDate, endDate);
        });
    }

    @Tool(description = "PREFERRED period comparison (e.g. this month vs last month) with backend deltas and % changes.")
    public ToolResult compareBusinessPeriods(
            @ToolParam(description = "Current start (YYYY-MM-DD)") String currentStartDate,
            @ToolParam(description = "Current end (YYYY-MM-DD)") String currentEndDate,
            @ToolParam(description = "Previous start (YYYY-MM-DD)") String previousStartDate,
            @ToolParam(description = "Previous end (YYYY-MM-DD)") String previousEndDate) {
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

