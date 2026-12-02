package com.smartdairy.ai.tools;

import com.smartdairy.ai.tools.analytics.AnalyticsTools;
import com.smartdairy.ai.tools.collection.CollectionTools;
import com.smartdairy.ai.tools.expense.ExpenseTools;
import com.smartdairy.ai.tools.farmer.FarmerTools;
import com.smartdairy.ai.tools.feed.FeedTools;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.List;
import java.util.Map;

/**
 * Resolves the authorized Spring AI tool instances for a trusted authenticated role.
 * Tool availability is never derived from the user's prompt text.
 */
@Component
public class ToolRegistry {

    private final Map<String, List<Object>> roleTools;

    public ToolRegistry(
            CollectionTools collectionTools,
            FarmerTools farmerTools,
            FeedTools feedTools,
            ExpenseTools expenseTools,
            AnalyticsTools analyticsTools) {

        List<Object> allReadTools = List.of(
                collectionTools,
                farmerTools,
                feedTools,
                expenseTools,
                analyticsTools
        );

        this.roleTools = Map.of(
                "OWNER", allReadTools,
                "ADMIN", allReadTools,
                "OPERATOR", List.of(collectionTools, farmerTools),
                "ACCOUNTANT", List.of(farmerTools, expenseTools, analyticsTools),
                "MANAGER", allReadTools
        );
    }

    public Object[] getToolsForRole(String role) {
        if (!StringUtils.hasText(role)) {
            return new Object[0];
        }
        return roleTools.getOrDefault(role.trim().toUpperCase(), List.of()).toArray();
    }
}

