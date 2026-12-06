package com.smartdairy.ai.tools.expense;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.LocalDate;
import java.util.Set;

/**
 * Domain tools for daily and monthly dairy expense/outflow summaries.
 */
@Component
public class ExpenseTools {

    private static final String DOMAIN = "expense";
    private static final Set<String> ALLOWED_ROLES = Set.of("OWNER", "ADMIN", "ACCOUNTANT", "MANAGER");

    private final DairyBackendClient backendClient;
    private final ToolExecutionHelper executionHelper;

    public ExpenseTools(DairyBackendClient backendClient, ToolExecutionHelper executionHelper) {
        this.backendClient = backendClient;
        this.executionHelper = executionHelper;
    }

    @Tool(description = """
            Retrieve dairy expenses and outflows for a single day (defaults to today).
            Date must be in YYYY-MM-DD format.
            """)
    public ToolResult getDailyExpenses(
            @ToolParam(description = "Date in YYYY-MM-DD format (defaults to today)", required = false) String date) {
        return executionHelper.execute(DOMAIN, "getDailyExpenses", ALLOWED_ROLES, tenantId -> {
            String resolved = StringUtils.hasText(date) ? date.trim() : LocalDate.now().toString();
            ToolValidation.parseOptionalIsoDate(resolved, "date");
            return backendClient.getExpenseSummary(tenantId, resolved, resolved);
        });
    }

    @Tool(description = """
            Retrieve monthly or date-range dairy expense/outflow summary broken down by category
            (feed purchases, advances disbursed, and settlements). Dates must be in YYYY-MM-DD format.
            """)
    public ToolResult getMonthlyExpenses(
            @ToolParam(description = "Start date in YYYY-MM-DD format", required = false) String startDate,
            @ToolParam(description = "End date in YYYY-MM-DD format", required = false) String endDate) {
        return executionHelper.execute(DOMAIN, "getMonthlyExpenses", ALLOWED_ROLES, tenantId -> {
            ToolValidation.validateDateRange(startDate, endDate);
            return backendClient.getExpenseSummary(tenantId, startDate, endDate);
        });
    }
}

