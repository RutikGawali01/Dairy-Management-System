package com.smartdairy.ai.tools;

import com.smartdairy.ai.execution.ExecutionProperties;
import com.smartdairy.ai.execution.ToolExecutionContext;
import com.smartdairy.ai.tools.analytics.AnalyticsTools;
import com.smartdairy.ai.tools.collection.CollectionTools;
import com.smartdairy.ai.tools.expense.ExpenseTools;
import com.smartdairy.ai.tools.farmer.FarmerTools;
import com.smartdairy.ai.tools.feed.FeedTools;
import com.smartdairy.ai.tools.payment.PaymentTools;
import com.smartdairy.ai.tools.registry.ToolDefinition;
import com.smartdairy.ai.tools.registry.ToolMetadata;
import org.springframework.ai.support.ToolCallbacks;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

/**
 * Server-controlled domain tool registry.
 * Maps each approved read-only tool to immutable {@link ToolMetadata} and its Spring AI {@link ToolCallback},
 * enforces role-based exposure, and supports execution-time re-authorization.
 */
@Component
public class ToolRegistry {

    private static final Set<String> ALL_DAIRY_ROLES = Set.of("OWNER", "ADMIN", "OPERATOR", "ACCOUNTANT", "MANAGER");
    private static final Set<String> FINANCE_ROLES = Set.of("OWNER", "ADMIN", "ACCOUNTANT", "MANAGER");
    private static final Set<String> INVENTORY_ROLES = Set.of("OWNER", "ADMIN", "MANAGER");

    private final Map<String, List<Object>> roleTools;
    private final Map<String, ToolDefinition> definitionsByName;

    public ToolRegistry(
            CollectionTools collectionTools,
            FarmerTools farmerTools,
            FeedTools feedTools,
            ExpenseTools expenseTools,
            AnalyticsTools analyticsTools) {
        this(collectionTools, farmerTools, null, feedTools, expenseTools, analyticsTools, new ExecutionProperties());
    }

    @Autowired
    public ToolRegistry(
            CollectionTools collectionTools,
            FarmerTools farmerTools,
            PaymentTools paymentTools,
            FeedTools feedTools,
            ExpenseTools expenseTools,
            AnalyticsTools analyticsTools,
            ExecutionProperties executionProperties) {

        List<Object> ownerTools = new ArrayList<>(List.of(collectionTools, farmerTools, feedTools, expenseTools, analyticsTools));
        List<Object> accountantTools = new ArrayList<>(List.of(farmerTools, expenseTools, analyticsTools));
        if (paymentTools != null) {
            ownerTools.add(paymentTools);
            accountantTools.add(paymentTools);
        }

        this.roleTools = Map.of(
                "OWNER", List.copyOf(ownerTools),
                "ADMIN", List.copyOf(ownerTools),
                "OPERATOR", List.of(collectionTools, farmerTools),
                "ACCOUNTANT", List.copyOf(accountantTools),
                "MANAGER", List.copyOf(ownerTools)
        );

        Duration timeout = executionProperties != null
                ? executionProperties.getBackendRequestTimeout()
                : Duration.ofSeconds(5);
        int maxResultBytes = executionProperties != null
                ? executionProperties.getMaxResultBytes()
                : 16384;

        Map<String, ToolDefinition> registry = new LinkedHashMap<>();
        registerDomainTools(registry, "collection", ALL_DAIRY_ROLES, timeout, maxResultBytes, collectionTools);
        registerDomainTools(registry, "farmer", ALL_DAIRY_ROLES, timeout, maxResultBytes, farmerTools);
        if (paymentTools != null) {
            registerDomainTools(registry, "payment", FINANCE_ROLES, timeout, maxResultBytes, paymentTools);
        }
        registerDomainTools(registry, "feed", INVENTORY_ROLES, timeout, maxResultBytes, feedTools);
        registerDomainTools(registry, "expense", FINANCE_ROLES, timeout, maxResultBytes, expenseTools);
        registerDomainTools(registry, "analytics", FINANCE_ROLES, timeout, maxResultBytes, analyticsTools);

        this.definitionsByName = Collections.unmodifiableMap(registry);
    }

    private void registerDomainTools(
            Map<String, ToolDefinition> registry,
            String domain,
            Set<String> requiredRoles,
            Duration timeout,
            int maxResultBytes,
            Object toolBean) {
        if (toolBean == null) {
            return;
        }
        for (ToolCallback callback : ToolCallbacks.from(toolBean)) {
            String name = callback.getToolDefinition().name();
            String description = callback.getToolDefinition().description();
            Set<String> effectiveRoles = ("getFarmerLedger".equals(name)
                    || "getFarmerBalance".equals(name)
                    || "getFarmerHistory".equals(name))
                    ? FINANCE_ROLES
                    : requiredRoles;
            ToolMetadata metadata = new ToolMetadata(
                    name,
                    domain,
                    description,
                    effectiveRoles,
                    true,
                    timeout,
                    maxResultBytes,
                    true
            );
            registry.put(name, new ToolDefinition(metadata, callback));
        }
    }

    public Object[] getToolsForRole(String role) {
        if (!StringUtils.hasText(role)) {
            return new Object[0];
        }
        return roleTools.getOrDefault(role.trim().toUpperCase(), List.of()).toArray();
    }

    public List<ToolCallback> getAuthorizedToolCallbacks(ToolExecutionContext context) {
        if (context == null || !StringUtils.hasText(context.getRole())) {
            return List.of();
        }
        return definitionsByName.values().stream()
                .filter(def -> def.metadata().readOnly() && def.metadata().isAuthorizedForRole(context.getRole()))
                .map(ToolDefinition::callback)
                .toList();
    }

    public Optional<ToolDefinition> findAuthorizedTool(String toolName, ToolExecutionContext context) {
        if (!StringUtils.hasText(toolName) || context == null) {
            return Optional.empty();
        }
        ToolDefinition def = definitionsByName.get(toolName.trim());
        if (def == null) {
            return Optional.empty();
        }
        if (!def.metadata().readOnly() || !def.metadata().isAuthorizedForRole(context.getRole())) {
            return Optional.empty();
        }
        return Optional.of(def);
    }

    public Optional<ToolDefinition> findTool(String toolName) {
        if (!StringUtils.hasText(toolName)) {
            return Optional.empty();
        }
        return Optional.ofNullable(definitionsByName.get(toolName.trim()));
    }

    public Map<String, ToolMetadata> getAllToolMetadata() {
        Map<String, ToolMetadata> result = new LinkedHashMap<>();
        definitionsByName.forEach((k, v) -> result.put(k, v.metadata()));
        return Collections.unmodifiableMap(result);
    }
}
