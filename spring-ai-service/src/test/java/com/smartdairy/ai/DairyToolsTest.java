package com.smartdairy.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.repository.AiToolExecutionRepository;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.analytics.AnalyticsTools;
import com.smartdairy.ai.tools.collection.CollectionTools;
import com.smartdairy.ai.tools.dto.ToolResult;
import com.smartdairy.ai.tools.expense.ExpenseTools;
import com.smartdairy.ai.tools.farmer.FarmerTools;
import com.smartdairy.ai.tools.feed.FeedTools;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.client.HttpClientErrorException;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class DairyToolsTest {

    private DairyBackendClient backendClient;
    private CollectionTools collectionTools;
    private FarmerTools farmerTools;
    private FeedTools feedTools;
    private ExpenseTools expenseTools;
    private AnalyticsTools analyticsTools;

    @BeforeEach
    void setUp() {
        backendClient = mock(DairyBackendClient.class);
        AiToolExecutionRepository toolRepo = mock(AiToolExecutionRepository.class);
        ToolExecutionHelper helper = new ToolExecutionHelper(new ObjectMapper(), toolRepo);
        collectionTools = new CollectionTools(backendClient, helper);
        farmerTools = new FarmerTools(backendClient, helper);
        feedTools = new FeedTools(backendClient, helper);
        expenseTools = new ExpenseTools(backendClient, helper);
        analyticsTools = new AnalyticsTools(backendClient, helper);

        TenantContext.setContext("dairy-1", "OWNER");
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void returnsStructuredResultForValidCollectionAndFeedAndAnalyticsCalls() {
        when(backendClient.getTodayCollection("dairy-1", 1, 10))
                .thenReturn("{\"success\":true,\"data\":{\"summary\":{\"totalLitres\":420.5}}}");
        when(backendClient.getFeedStock("dairy-1", 1, 10))
                .thenReturn("{\"success\":true,\"data\":{\"totalStockQuantity\":50}}");
        when(backendClient.getDailyAnalytics("dairy-1", "2026-12-01", "2026-12-02", 1, 20))
                .thenReturn("{\"success\":true,\"data\":{\"items\":[]}}");

        ToolResult collection = collectionTools.getTodayCollection(null, null);
        ToolResult feed = feedTools.getFeedStock(null, null);
        ToolResult analytics = analyticsTools.getCollectionTrends("2026-12-01", "2026-12-02", 1, 20);

        assertThat(collection.success()).isTrue();
        assertThat(collection.data().path("summary").path("totalLitres").asDouble()).isEqualTo(420.5);
        assertThat(feed.success()).isTrue();
        assertThat(analytics.success()).isTrue();

        verify(backendClient).getTodayCollection("dairy-1", 1, 10);
        verify(backendClient).getFeedStock("dairy-1", 1, 10);
        verify(backendClient).getDailyAnalytics("dairy-1", "2026-12-01", "2026-12-02", 1, 20);
    }

    @Test
    void rejectsMissingFarmerIdParameter() {
        ToolResult result = farmerTools.getFarmerLedger("   ", null, null);

        assertThat(result.success()).isFalse();
        assertThat(result.error()).contains("farmerId must not be blank");
    }

    @Test
    void rejectsInvalidDateFormatAndInvertedDateRange() {
        ToolResult badFormat = collectionTools.getCollectionByDateRange("02-12-2026", null, 1, 20);
        ToolResult invertedRange = expenseTools.getMonthlyExpenses("2026-12-10", "2026-12-01");

        assertThat(badFormat.success()).isFalse();
        assertThat(badFormat.error()).contains("YYYY-MM-DD");

        assertThat(invertedRange.success()).isFalse();
        assertThat(invertedRange.error()).contains("startDate must be on or before endDate");
    }

    @Test
    void handlesUnknownFarmer404FromBackend() {
        byte[] body = "{\"success\":false,\"message\":\"Farmer not found or access denied\"}"
                .getBytes(StandardCharsets.UTF_8);
        when(backendClient.getFarmerLedger("dairy-1", "9999", null, null))
                .thenThrow(HttpClientErrorException.create(
                        HttpStatus.NOT_FOUND, "Not Found", HttpHeaders.EMPTY, body, StandardCharsets.UTF_8));

        ToolResult result = farmerTools.getFarmerBalance("9999");

        assertThat(result.success()).isFalse();
        assertThat(result.error()).isEqualTo("Farmer not found or access denied");
    }

    @Test
    void blocksUnauthorizedToolForOperatorRole() {
        TenantContext.setContext("dairy-1", "OPERATOR");

        ToolResult expenseResult = expenseTools.getDailyExpenses("2026-12-02");
        ToolResult analyticsResult = analyticsTools.getExpenseAnalysis("2026-12-01", "2026-12-02");

        assertThat(expenseResult.success()).isFalse();
        assertThat(expenseResult.error()).contains("not authorized");
        assertThat(analyticsResult.success()).isFalse();
        assertThat(analyticsResult.error()).contains("not authorized");
    }

    @Test
    void handlesBackendErrorEnvelopeGracefully() {
        when(backendClient.getTodayCollection("dairy-1", 1, 20))
                .thenReturn("{\"error\":\"Dairy backend is temporarily unavailable\"}");

        ToolResult result = collectionTools.getTodayCollection(1, 20);

        assertThat(result.success()).isFalse();
        assertThat(result.error()).isEqualTo("Dairy backend is temporarily unavailable");
    }
}

