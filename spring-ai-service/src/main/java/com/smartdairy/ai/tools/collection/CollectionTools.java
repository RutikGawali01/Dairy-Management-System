package com.smartdairy.ai.tools.collection;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Domain tools for milk collection queries (today's collection, date-range summary, farmer history).
 */
@Component
public class CollectionTools {

    private static final String DOMAIN = "collection";
    private static final Set<String> ALLOWED_ROLES = Set.of("OWNER", "ADMIN", "OPERATOR", "ACCOUNTANT", "MANAGER");

    private final DairyBackendClient backendClient;
    private final ToolExecutionHelper executionHelper;

    public CollectionTools(DairyBackendClient backendClient, ToolExecutionHelper executionHelper) {
        this.backendClient = backendClient;
        this.executionHelper = executionHelper;
    }

    @Tool(description = """
            Retrieve today's milk collection summary (total litres, amount, average fat/SNF, shift breakdown)
            and paginated collection entries for the authorized dairy.
            """)
    public ToolResult getTodayCollection(
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getTodayCollection", ALLOWED_ROLES, tenantId -> {
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getTodayCollection(tenantId, p, l);
        });
    }

    @Tool(description = """
            Retrieve milk collection summary and paginated entries for a specified date range.
            Dates must be in YYYY-MM-DD format.
            """)
    public ToolResult getCollectionByDateRange(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate,
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getCollectionByDateRange", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getCollectionSummary(tenantId, startDate, endDate, p, l);
        });
    }

    @Tool(description = """
            Retrieve milk collection history for a specific farmer within a specified date range.
            Requires an authorized farmer identifier or farmer code.
            """)
    public ToolResult getFarmerHistory(
            @ToolParam(description = "Farmer identifier or numeric farmer code (e.g. 105)") String farmerId,
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getFarmerHistory", ALLOWED_ROLES, tenantId -> {
            String validFarmerId = ToolValidation.requireNonBlank(farmerId, "farmerId");
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getFarmerLedger(tenantId, validFarmerId, startDate, endDate);
        });
    }
}

