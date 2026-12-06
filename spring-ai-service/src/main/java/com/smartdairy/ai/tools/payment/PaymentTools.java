package com.smartdairy.ai.tools.payment;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolValidation;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Read-only domain tools for farmer pending settlement/payment queries.
 */
@Component
public class PaymentTools {

    private static final String DOMAIN = "payment";
    private static final Set<String> ALLOWED_ROLES = Set.of("OWNER", "ADMIN", "ACCOUNTANT", "MANAGER");

    private final DairyBackendClient backendClient;
    private final ToolExecutionHelper executionHelper;

    public PaymentTools(DairyBackendClient backendClient, ToolExecutionHelper executionHelper) {
        this.backendClient = backendClient;
        this.executionHelper = executionHelper;
    }

    @Tool(description = """
            Retrieve pending unsettled farmer payments (total pending amount, unsettled entry count,
            litres, and gross pending amount per farmer) for the authorized dairy.
            """)
    public ToolResult getPendingPayments(
            @ToolParam(description = "Page number starting at 1", required = false) Integer page,
            @ToolParam(description = "Page size between 1 and 100", required = false) Integer limit) {
        return executionHelper.execute(DOMAIN, "getPendingPayments", ALLOWED_ROLES, tenantId -> {
            int p = ToolValidation.normalizePage(page);
            int l = ToolValidation.normalizeLimit(limit);
            return backendClient.getPendingPayments(tenantId, p, l);
        });
    }
}

