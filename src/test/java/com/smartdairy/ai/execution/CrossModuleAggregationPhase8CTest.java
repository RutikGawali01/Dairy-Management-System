package com.smartdairy.ai.execution;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.config.ModelConfig;
import com.smartdairy.ai.context.ContextResolver;
import com.smartdairy.ai.context.TemporalResolver;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.repository.AiToolExecutionRepository;
import com.smartdairy.ai.service.AssistantService;
import com.smartdairy.ai.service.ConversationService;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.analytics.AnalyticsTools;
import com.smartdairy.ai.tools.collection.CollectionTools;
import com.smartdairy.ai.tools.expense.ExpenseTools;
import com.smartdairy.ai.tools.farmer.FarmerTools;
import com.smartdairy.ai.tools.feed.FeedTools;
import com.smartdairy.ai.tools.payment.PaymentTools;
import com.smartdairy.ai.voice.SpeechService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CrossModuleAggregationPhase8CTest {

    private ObjectMapper objectMapper;
    private DairyBackendClient backendClient;
    private ToolRegistry toolRegistry;
    private ExecutionProperties properties;
    private ToolExecutionGuard guard;
    private ThreadPoolTaskExecutor executor;
    private ToolExecutionEngine engine;

    @BeforeEach
    void setUp() {
        objectMapper = new ObjectMapper().findAndRegisterModules();
        backendClient = mock(DairyBackendClient.class);
        ToolExecutionHelper helper = new ToolExecutionHelper(objectMapper, mock(AiToolExecutionRepository.class));

        properties = new ExecutionProperties();
        properties.setMaxToolCalls(8);
        properties.setMaxReasoningRounds(5);
        properties.setBackendRequestTimeout(Duration.ofSeconds(5));
        properties.setOverallTimeout(Duration.ofSeconds(30));
        properties.setMaxRetryAttempts(1);
        properties.setMaxDetailedRecords(100);
        properties.setMaxParallelTools(4);
        properties.setRateLimitPerMinute(200);

        toolRegistry = new ToolRegistry(
                new CollectionTools(backendClient, helper),
                new FarmerTools(backendClient, helper),
                new PaymentTools(backendClient, helper),
                new FeedTools(backendClient, helper),
                new ExpenseTools(backendClient, helper),
                new AnalyticsTools(backendClient, helper),
                properties
        );
        guard = new ToolExecutionGuard(objectMapper, properties);
        executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(4);
        executor.setMaxPoolSize(4);
        executor.initialize();
        engine = new ToolExecutionEngine(toolRegistry, guard, properties, objectMapper, executor, null);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
        executor.shutdown();
    }

    private ToolExecutionContext contextFor(String role) {
        return new ToolExecutionContext(
                "req-8c", "conv-8c", "user-1", "dairy-1", role, Set.of(role),
                Instant.now().plusSeconds(30),
                new ToolExecutionBudget(8, 1, 5)
        );
    }

    @Test
    void registersAllCrossModuleAggregationToolsAsReadOnlyAndEnforcesRbac() {
        for (String name : List.of(
                "getFarmerOutstandingSummary",
                "getFarmerBusinessSummary",
                "getBusinessOverview",
                "compareBusinessPeriods")) {
            var meta = toolRegistry.findTool(name).orElseThrow().metadata();
            assertThat(meta.readOnly()).isTrue();
            assertThat(meta.domain()).isEqualTo("analytics");
            assertThat(meta.isAuthorizedForRole("OWNER")).isTrue();
            assertThat(meta.isAuthorizedForRole("ACCOUNTANT")).isTrue();
            assertThat(meta.isAuthorizedForRole("OPERATOR")).isFalse();
        }

        ToolExecutionResult denied = engine.executeSingle(
                new AssistantMessage.ToolCall("c1", "function", "getFarmerOutstandingSummary", "{}"),
                contextFor("OPERATOR"),
                "SINGLE"
        );
        assertThat(denied.success()).isFalse();
        assertThat(denied.status()).isEqualTo(ToolStatus.PERMISSION_DENIED);
    }

    @Test
    void rejectsInvalidSortAndMilkTypeArgumentsServerSide() {
        ToolExecutionContext owner = contextFor("OWNER");

        ToolExecutionResult badSort = engine.executeSingle(
                new AssistantMessage.ToolCall("c1", "function", "getFarmerOutstandingSummary",
                        "{\"sortBy\":\"DROP TABLE Customer\"}"),
                owner, "SINGLE"
        );
        assertThat(badSort.success()).isFalse();
        assertThat(badSort.status()).isEqualTo(ToolStatus.VALIDATION_FAILED);

        ToolExecutionResult badMilk = engine.executeSingle(
                new AssistantMessage.ToolCall("c2", "function", "getFarmerOutstandingSummary",
                        "{\"milkType\":\"GOAT\"}"),
                owner, "SINGLE"
        );
        assertThat(badMilk.success()).isFalse();
        assertThat(badMilk.status()).isEqualTo(ToolStatus.VALIDATION_FAILED);

        ToolExecutionResult missingFarmer = engine.executeSingle(
                new AssistantMessage.ToolCall("c3", "function", "getFarmerBusinessSummary", "{}"),
                owner, "SINGLE"
        );
        assertThat(missingFarmer.success()).isFalse();
        assertThat(missingFarmer.status()).isEqualTo(ToolStatus.VALIDATION_FAILED);
    }

    @Test
    void executesEndToEndCrossModuleFarmerOutstandingQueryInSingleToolCall() throws Exception {
        when(backendClient.getFarmerOutstandingSummary(
                "dairy-1", null, null, null, null,
                null, true, true, null, null,
                null, null, null, 1, 10))
                .thenReturn("""
                        {"data":{"farmers":[{"farmerId":"f1","farmerCode":"101","farmerName":"Ramesh","feedOutstanding":"1200.00","advanceOutstanding":"2500.00"}],"datasetSummary":{"matchingFarmers":1}}}
                        """);

        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callSpec = mock(ChatClient.CallResponseSpec.class);

        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.messages(anyList())).thenReturn(requestSpec);
        when(requestSpec.advisors(any(Consumer.class))).thenReturn(requestSpec);
        when(requestSpec.options(any(ChatOptions.class))).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callSpec);

        AssistantMessage round1 = new AssistantMessage("", Map.of(), List.of(
                new AssistantMessage.ToolCall("tc-agg", "function", "getFarmerOutstandingSummary",
                        "{\"hasOutstandingFeed\":true,\"hasOutstandingAdvance\":true}")
        ));
        AssistantMessage finalMsg = new AssistantMessage(
                "Farmer 101 (Ramesh) has ₹1,200.00 outstanding feed credit and ₹2,500.00 outstanding advances."
        );
        when(callSpec.chatResponse()).thenReturn(
                new ChatResponse(List.of(new Generation(round1))),
                new ChatResponse(List.of(new Generation(finalMsg)))
        );

        ConversationService convService = mock(ConversationService.class);
        AiConversationEntity conv = new AiConversationEntity();
        conv.setId("conv-8c");
        conv.setDairyId("dairy-1");
        conv.setUserId("user-1");
        conv.setExpiresAt(Instant.now().plusSeconds(3600));
        when(convService.resolveOrCreate(any(), eq("dairy-1"), eq("user-1"), anyString())).thenReturn(conv);

        ModelConfig modelConfig = mock(ModelConfig.class);
        when(modelConfig.getDairyAssistantPromptResource())
                .thenReturn(new ByteArrayResource("Tenant {tenantId} User {userId} {structuredContextSummary} {conversationSummary}".getBytes()));

        AssistantService assistantService = new AssistantService(
                chatClient, modelConfig, convService, toolRegistry,
                mock(SpeechService.class), engine, guard, properties,
                null, new ContextResolver(new TemporalResolver("Asia/Kolkata")), new ResponseAssembler()
        );

        TenantContext.setContext("dairy-1", "user-1", "OWNER", "conv-8c");
        AssistantResponse resp = assistantService.chat(
                new AssistantRequest("Find farmers with outstanding feed credit and pending advances", "dairy-1", "conv-8c", "user-1")
        ).get();

        assertThat(resp.status()).isEqualTo("COMPLETED");
        assertThat(resp.response()).contains("1,200.00").contains("2,500.00");
        assertThat(resp.metadata().availableDomains()).containsExactly("analytics");
        verify(backendClient).getFarmerOutstandingSummary(
                "dairy-1", null, null, null, null,
                null, true, true, null, null,
                null, null, null, 1, 10);
    }

    @Test
    void executesPeriodComparisonWithValidatedDates() {
        when(backendClient.compareBusinessPeriods("dairy-1", "2026-12-01", "2026-12-05", "2026-11-01", "2026-11-30"))
                .thenReturn("{\"data\":{\"comparisons\":{\"milkLitres\":{\"current\":\"500.00\",\"previous\":\"400.00\",\"percentChange\":\"25.00\"}}}}");

        ToolExecutionResult res = engine.executeSingle(
                new AssistantMessage.ToolCall("c1", "function", "compareBusinessPeriods",
                        "{\"currentStartDate\":\"2026-12-01\",\"currentEndDate\":\"2026-12-05\",\"previousStartDate\":\"2026-11-01\",\"previousEndDate\":\"2026-11-30\"}"),
                contextFor("OWNER"), "SINGLE"
        );

        assertThat(res.success()).isTrue();
        assertThat(res.serializedForModel()).contains("25.00");
    }
}

