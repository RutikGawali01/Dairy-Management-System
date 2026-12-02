package com.smartdairy.ai;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.repository.AiToolExecutionRepository;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.analytics.AnalyticsTools;
import com.smartdairy.ai.tools.collection.CollectionTools;
import com.smartdairy.ai.tools.expense.ExpenseTools;
import com.smartdairy.ai.tools.farmer.FarmerTools;
import com.smartdairy.ai.tools.feed.FeedTools;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class ToolRegistryTest {

    private ToolRegistry registry;

    @BeforeEach
    void setUp() {
        DairyBackendClient client = mock(DairyBackendClient.class);
        ToolExecutionHelper helper = new ToolExecutionHelper(new ObjectMapper(), mock(AiToolExecutionRepository.class));
        registry = new ToolRegistry(
                new CollectionTools(client, helper),
                new FarmerTools(client, helper),
                new FeedTools(client, helper),
                new ExpenseTools(client, helper),
                new AnalyticsTools(client, helper)
        );
    }

    @Test
    void ownerReceivesAllAuthorizedReadTools() {
        Object[] tools = registry.getToolsForRole("OWNER");
        assertThat(tools).hasSize(5);
        assertThat(tools).hasAtLeastOneElementOfType(CollectionTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(FarmerTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(FeedTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(ExpenseTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(AnalyticsTools.class);
    }

    @Test
    void operatorReceivesOnlyCollectionAndFarmerTools() {
        Object[] tools = registry.getToolsForRole("OPERATOR");
        assertThat(tools).hasSize(2);
        assertThat(tools).hasAtLeastOneElementOfType(CollectionTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(FarmerTools.class);
    }

    @Test
    void accountantReceivesFarmerExpenseAndAnalyticsTools() {
        Object[] tools = registry.getToolsForRole("ACCOUNTANT");
        assertThat(tools).hasSize(3);
        assertThat(tools).hasAtLeastOneElementOfType(FarmerTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(ExpenseTools.class);
        assertThat(tools).hasAtLeastOneElementOfType(AnalyticsTools.class);
    }

    @Test
    void unknownOrBlankRoleReceivesNoTools() {
        assertThat(registry.getToolsForRole("FARMER")).isEmpty();
        assertThat(registry.getToolsForRole("")).isEmpty();
        assertThat(registry.getToolsForRole(null)).isEmpty();
    }
}

