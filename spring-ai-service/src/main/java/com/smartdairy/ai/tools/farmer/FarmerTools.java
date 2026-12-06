package com.smartdairy.ai.tools.farmer;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Domain tools for farmer lookup, consolidated ledger, and advance balance queries.
 */
@Component
public class FarmerTools {

    private static final String DOMAIN = "farmer";
    private static final Set<String> ALLOWED_ROLES = Set.of("OWNER", "ADMIN", "OPERATOR", "ACCOUNTANT", "MANAGER");

    private final DairyBackendClient backendClient;
    private final ToolExecutionHelper executionHelper;

    public FarmerTools(DairyBackendClient backendClient, ToolExecutionHelper executionHelper) {
        this.backendClient = backendClient;
        this.executionHelper = executionHelper;
    }

    @Tool(description = """
            Search farmers in the authorized dairy by farmer code, name, or mobile number.
            """)
    public ToolResult searchFarmers(
            @ToolParam(description = "Farmer code, name, or mobile search term", required = false) String query,
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "searchFarmers", ALLOWED_ROLES, tenantId -> {
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.searchFarmers(tenantId, query, p, l);
        });
    }

    @Tool(description = """
            Retrieve a farmer's consolidated milk, feed, and advance ledger for a date range.
            Requires an authorized farmer ID or code.
            """)
    public ToolResult getFarmerLedger(
            @ToolParam(description = "Farmer ID or numeric farmer code (e.g. 105)") String farmerId,
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getFarmerLedger", ALLOWED_ROLES, tenantId -> {
            String validFarmerId = ToolValidation.requireNonBlank(farmerId, "farmerId");
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getFarmerLedger(tenantId, validFarmerId, startDate, endDate);
        });
    }

    @Tool(description = """
            Retrieve a farmer's advance balance and feed outstanding summary.
            Requires an authorized farmer ID or code.
            """)
    public ToolResult getFarmerBalance(
            @ToolParam(description = "Farmer ID or numeric farmer code (e.g. 105)") String farmerId) {
        return executionHelper.execute(DOMAIN, "getFarmerBalance", ALLOWED_ROLES, tenantId -> {
            String validFarmerId = ToolValidation.requireNonBlank(farmerId, "farmerId");
            return backendClient.getFarmerLedger(tenantId, validFarmerId, null, null);
        });
    }
}

