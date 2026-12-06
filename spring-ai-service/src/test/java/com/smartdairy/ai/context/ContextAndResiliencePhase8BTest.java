package com.smartdairy.ai.context;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.config.ModelConfig;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.execution.ExecutionProperties;
import com.smartdairy.ai.execution.ResponseAssembler;
import com.smartdairy.ai.execution.ToolExecutionBudget;
import com.smartdairy.ai.execution.ToolExecutionContext;
import com.smartdairy.ai.execution.ToolExecutionEngine;
import com.smartdairy.ai.execution.ToolExecutionGuard;
import com.smartdairy.ai.execution.ToolExecutionResult;
import com.smartdairy.ai.execution.ToolStatus;
import com.smartdairy.ai.repository.AiConversationRepository;
import com.smartdairy.ai.repository.AiToolExecutionRepository;
import com.smartdairy.ai.service.AssistantService;
import com.smartdairy.ai.service.ConversationService;
import com.smartdairy.ai.tools.ToolExecutionHelper;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.analytics.AnalyticsTools;
import com.smartdairy.ai.tools.collection.CollectionTools;
import com.smartdairy.ai.tools.dto.ToolResult;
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

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ContextAndResiliencePhase8BTest {

    private TemporalResolver temporalResolver;
    private ContextResolver contextResolver;
    private ObjectMapper objectMapper;
    private DairyBackendClient backendClient;
    private ToolExecutionEngine engine;
    private ToolExecutionGuard guard;
    private ExecutionProperties properties;
    private ThreadPoolTaskExecutor executor;
    private ToolRegistry toolRegistry;

    @BeforeEach
    void setUp() {
        Clock fixedClock = Clock.fixed(Instant.parse("2026-12-05T10:00:00Z"), ZoneId.of("Asia/Kolkata"));
        temporalResolver = new TemporalResolver(ZoneId.of("Asia/Kolkata"), fixedClock);
        contextResolver = new ContextResolver(temporalResolver);
        objectMapper = new ObjectMapper().findAndRegisterModules();
        backendClient = mock(DairyBackendClient.class);

        properties = new ExecutionProperties();
        properties.setMaxToolCalls(8);
        properties.setMaxReasoningRounds(5);
        properties.setBackendRequestTimeout(Duration.ofSeconds(5));
        properties.setOverallTimeout(Duration.ofSeconds(30));
        properties.setMaxRetryAttempts(0);
        properties.setMaxDetailedRecords(50);

        ToolExecutionHelper helper = new ToolExecutionHelper(objectMapper, mock(AiToolExecutionRepository.class));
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
        executor.setCorePoolSize(2);
        executor.setMaxPoolSize(2);
        executor.initialize();
        engine = new ToolExecutionEngine(toolRegistry, guard, properties, objectMapper, executor, null);
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
        executor.shutdown();
    }

    @Test
    void resolvesPronounFollowUpAndHistoricalBalanceSemanticsDeterministically() {
        // Turn 1: Farmer 101 this month
        var turn1 = contextResolver.resolve("Show milk collection for farmer code 101 this month", null);
        assertThat(turn1.clarificationRequired()).isFalse();
        assertThat(turn1.context().farmerReference().farmerCode()).isEqualTo("101");
        assertThat(turn1.context().selectedPeriod().startDate()).isEqualTo("2026-12-01");
        assertThat(turn1.context().selectedPeriod().endDate()).isEqualTo("2026-12-05");

        // Turn 2: Pronoun follow-up for pending advances (should retain farmer 101, clear activity period)
        var turn2 = contextResolver.resolve("Does he have pending advances?", turn1.context());
        assertThat(turn2.clarificationRequired()).isFalse();
        assertThat(turn2.context().farmerReference().farmerCode()).isEqualTo("101");
        assertThat(turn2.context().requestedMetric()).isEqualTo("OUTSTANDING_ADVANCES");
        assertThat(turn2.context().selectedPeriod()).isNull();

        // Turn 3: "What about last month?" on outstanding advances -> flags historical balance request
        var turn3 = contextResolver.resolve("What about last month?", turn2.context());
        assertThat(turn3.context().farmerReference().farmerCode()).isEqualTo("101");
        assertThat(turn3.context().selectedPeriod().startDate()).isEqualTo("2026-11-01");
        assertThat(turn3.context().selectedPeriod().endDate()).isEqualTo("2026-11-30");
        assertThat(turn3.historicalBalanceRequested()).isTrue();

        // Turn 4: Farmer replacement -> 102 replaces 101
        var turn4 = contextResolver.resolve("What about farmer 102?", turn3.context());
        assertThat(turn4.context().farmerReference().farmerCode()).isEqualTo("102");

        // Turn 5: Topic reset clears farmer filter
        var turn5 = contextResolver.resolve("Now show total dairy expenses", turn4.context());
        assertThat(turn5.context().farmerReference()).isNull();
        assertThat(turn5.context().requestedMetric()).isEqualTo("EXPENSES");
    }

    @Test
    void requiresClarificationForMissingPronounOrAmbiguousDebtCategory() {
        var missingFarmer = contextResolver.resolve("Does he have pending advances?", null);
        assertThat(missingFarmer.clarificationRequired()).isTrue();

        var withFarmer = contextResolver.resolve("Show farmer code 101 collection", null);
        var ambiguousDebt = contextResolver.resolve("How much does he owe?", withFarmer.context());
        assertThat(ambiguousDebt.clarificationRequired()).isTrue();
        assertThat(ambiguousDebt.clarificationMessage()).contains("advances");
    }

    @Test
    void enforcesCrossTenantCrossUserExpiryAndOptimisticConcurrencyInContextStore() throws Exception {
        AiConversationRepository repo = mock(AiConversationRepository.class);
        ConversationContextStore store = new ConversationContextStore(repo, objectMapper);

        ConversationContext stored = new ConversationContext(
                "conv-1", "user-A", "dairy-A",
                new ConversationContext.FarmerReference("f-1", "101", "Ramesh"),
                null, null, null, null, "MILK_COLLECTION",
                ConversationContext.TemporalSemantics.ACTIVITY_PERIOD, Map.of(), 2L, Instant.now()
        );
        AiConversationEntity entity = new AiConversationEntity();
        entity.setId("conv-1");
        entity.setDairyId("dairy-A");
        entity.setUserId("user-A");
        entity.setExpiresAt(Instant.now().plusSeconds(3600));
        entity.setVersion(2L);
        entity.setContextJson(objectMapper.writeValueAsString(stored));

        // Cross-tenant and cross-user access must return empty context
        assertThat(store.load(entity, "dairy-B", "user-A").farmerReference()).isNull();
        assertThat(store.load(entity, "dairy-A", "user-B").farmerReference()).isNull();

        // Expired conversation returns empty context
        entity.setExpiresAt(Instant.now().minusSeconds(10));
        assertThat(store.load(entity, "dairy-A", "user-A").farmerReference()).isNull();

        // Stale version must NOT overwrite newer context
        entity.setExpiresAt(Instant.now().plusSeconds(3600));
        entity.setVersion(5L);
        when(repo.findByIdAndDairyIdAndUserId("conv-1", "dairy-A", "user-A")).thenReturn(Optional.of(entity));
        ConversationContext staleUpdate = new ConversationContext(
                "conv-1", "user-A", "dairy-A", null, null, null, null, null, null, null, Map.of(), 2L, Instant.now()
        );
        store.saveValidatedContext("conv-1", "dairy-A", "user-A", staleUpdate, null);
        verify(repo, never()).save(any());
    }

    @Test
    void handlesPartialToolFailuresAndAssemblesMetadataAndWarning() {
        ResponseAssembler assembler = new ResponseAssembler();
        ToolExecutionResult okCollection = new ToolExecutionResult(
                "c1", "getTodayCollection", "collection", true, ToolStatus.SUCCESS,
                ToolResult.ok("collection", "getTodayCollection", objectMapper.createObjectNode().put("totalLitres", 420)),
                "{}", false, 1, false, false, 1, 20L, Instant.now(), null, null
        );
        ToolExecutionResult failedExpense = new ToolExecutionResult(
                "c2", "getExpenseSummary", "expense", false, ToolStatus.TIMEOUT,
                ToolResult.error("expense", "getExpenseSummary", "Read timed out"),
                "{}", false, 0, false, true, 1, 5000L, Instant.now(), "TIMEOUT", "Read timed out"
        );

        var partial = assembler.assemble("Today's milk collection was 420 L.", List.of(okCollection, failedExpense), null);
        assertThat(partial.status()).isEqualTo("PARTIAL");
        assertThat(partial.metadata().isComplete()).isFalse();
        assertThat(partial.metadata().availableDomains()).containsExactly("collection");
        assertThat(partial.metadata().unavailableDomains()).containsExactly("expense");
        assertThat(partial.message()).contains("expense");

        var allFailed = assembler.assemble(null, List.of(failedExpense), null);
        assertThat(allFailed.status()).isEqualTo("FAILED");
    }

    @Test
    void skipsDependentFarmerToolsWhenPrerequisiteSearchFailsAndDistinguishesNoRecords() {
        when(backendClient.searchFarmers("dairy-1", "101", 1, 10))
                .thenReturn("{\"error\":\"Dairy backend is temporarily unavailable\"}");
        when(backendClient.getFeedStock("dairy-1", 1, 10))
                .thenReturn("{\"data\":{\"items\":[]}}");

        ToolExecutionContext ctx = new ToolExecutionContext(
                "req-dep", "conv-1", "user-1", "dairy-1", "OWNER", Set.of("OWNER"),
                Instant.now().plusSeconds(30), new ToolExecutionBudget(8, 0, 5)
        );

        ToolExecutionResult searchRes = engine.executeSingle(
                new AssistantMessage.ToolCall("c1", "function", "searchFarmers", "{\"query\":\"101\"}"),
                ctx, "SEQUENTIAL"
        );
        assertThat(searchRes.success()).isFalse();

        // Dependent ledger call must be skipped without hitting backendClient
        ToolExecutionResult ledgerRes = engine.executeSingle(
                new AssistantMessage.ToolCall("c2", "function", "getFarmerLedger", "{\"farmerId\":\"101\"}"),
                ctx, "SEQUENTIAL"
        );
        assertThat(ledgerRes.success()).isFalse();
        assertThat(ledgerRes.status()).isEqualTo(ToolStatus.DEPENDENCY_FAILED);
        verify(backendClient, never()).getFarmerLedger(any(), any(), any(), any());

        // Empty array from backend is NO_RECORDS (success = true), not failure
        ToolExecutionResult emptyFeed = engine.executeSingle(
                new AssistantMessage.ToolCall("c3", "function", "getFeedStock", "{}"),
                ctx, "SINGLE"
        );
        assertThat(emptyFeed.success()).isTrue();
        assertThat(emptyFeed.status()).isEqualTo(ToolStatus.NO_RECORDS);
    }

    @Test
    void returnsDeterministicSummaryWhenFinalModelSynthesisFailsAfterToolSuccess() throws Exception {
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

        when(backendClient.getTodayCollection("dairy-1", 1, 10))
                .thenReturn("{\"data\":{\"totalLitres\":650}}");

        AssistantMessage round1Call = new AssistantMessage("", Map.of(), List.of(
                new AssistantMessage.ToolCall("tc-1", "function", "getTodayCollection", "{}")
        ));
        when(callSpec.chatResponse())
                .thenReturn(new ChatResponse(List.of(new Generation(round1Call))))
                .thenThrow(new RuntimeException("LLM synthesis failed"));

        ConversationService convService = mock(ConversationService.class);
        AiConversationEntity conv = new AiConversationEntity();
        conv.setId("conv-synth-fail");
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
                null, contextResolver, new ResponseAssembler()
        );

        TenantContext.setContext("dairy-1", "user-1", "OWNER", "conv-synth-fail");
        AssistantResponse resp = assistantService.chat(
                new AssistantRequest("Show today's milk collection", "dairy-1", "conv-synth-fail", "user-1")
        ).get();

        assertThat(resp.status()).isEqualTo("COMPLETED");
        assertThat(resp.response()).contains("totalLitres=650");
        assertThat(resp.metadata().availableDomains()).containsExactly("collection");
    }
}

