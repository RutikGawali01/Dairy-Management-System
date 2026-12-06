package com.smartdairy.ai.service;

import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.config.ModelConfig;
import com.smartdairy.ai.context.ContextResolver;
import com.smartdairy.ai.context.ConversationContext;
import com.smartdairy.ai.context.ConversationContextStore;
import com.smartdairy.ai.context.TemporalResolver;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.dto.AssistantResponseType;
import com.smartdairy.ai.dto.AssistantStreamEvent;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.exception.AiTimeoutException;
import com.smartdairy.ai.exception.ResourceNotFoundException;
import com.smartdairy.ai.execution.ExecutionProperties;
import com.smartdairy.ai.execution.RequestLatencyTracker;
import com.smartdairy.ai.execution.ResponseAssembler;
import com.smartdairy.ai.execution.SafeSseStreamWriter;
import com.smartdairy.ai.usage.ProviderUsageService;
import com.smartdairy.ai.execution.ToolExecutionBudget;
import com.smartdairy.ai.execution.ToolExecutionContext;
import com.smartdairy.ai.execution.ToolExecutionEngine;
import com.smartdairy.ai.execution.ToolExecutionGuard;
import com.smartdairy.ai.execution.ToolExecutionResult;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.dto.ToolResult;
import com.smartdairy.ai.voice.SpeechService;
import com.smartdairy.ai.voice.dto.SpeechResponse;
import com.smartdairy.ai.voice.dto.VoiceOutputMode;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.timelimiter.annotation.TimeLimiter;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.ToolResponseMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.prompt.SystemPromptTemplate;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeoutException;

/**
 * Orchestrates conversation resolution, structured business context resolution,
 * Spring AI ChatMemory, and an application-managed multi-tool reasoning loop
 * enforced by {@link ToolExecutionEngine}, {@link ToolExecutionGuard}, and {@link ResponseAssembler}.
 */
@Service
public class AssistantService {

    private static final Logger log = LoggerFactory.getLogger(AssistantService.class);

    private final ChatClient chatClient;
    private final ConversationService conversationService;
    private final ToolRegistry toolRegistry;
    private final SpeechService speechService;
    private final ToolExecutionEngine toolExecutionEngine;
    private final ToolExecutionGuard toolExecutionGuard;
    private final ExecutionProperties executionProperties;
    private final ConversationContextStore contextStore;
    private final ContextResolver contextResolver;
    private final ResponseAssembler responseAssembler;
    private final ChatMemory chatMemory;
    private ProviderUsageService providerUsageService;
    private MeterRegistry meterRegistry;
    private String configuredModel = "openrouter/free";
    private final SystemPromptTemplate systemPromptTemplate;

    public AssistantService(ChatClient chatClient,
                            ModelConfig modelConfig,
                            ConversationService conversationService,
                            ToolRegistry toolRegistry,
                            SpeechService speechService,
                            ToolExecutionEngine toolExecutionEngine,
                            ToolExecutionGuard toolExecutionGuard,
                            ExecutionProperties executionProperties) {
        this(
                chatClient,
                modelConfig,
                conversationService,
                toolRegistry,
                speechService,
                toolExecutionEngine,
                toolExecutionGuard,
                executionProperties,
                null,
                new ContextResolver(new TemporalResolver("Asia/Kolkata")),
                new ResponseAssembler(),
                null
        );
    }

    @Autowired
    public AssistantService(ChatClient chatClient,
                            ModelConfig modelConfig,
                            ConversationService conversationService,
                            ToolRegistry toolRegistry,
                            SpeechService speechService,
                            ToolExecutionEngine toolExecutionEngine,
                            ToolExecutionGuard toolExecutionGuard,
                            ExecutionProperties executionProperties,
                            ConversationContextStore contextStore,
                            ContextResolver contextResolver,
                            ResponseAssembler responseAssembler,
                            @Autowired(required = false) ChatMemory chatMemory) {
        this.chatClient = chatClient;
        this.conversationService = conversationService;
        this.toolRegistry = toolRegistry;
        this.speechService = speechService;
        this.toolExecutionEngine = toolExecutionEngine;
        this.toolExecutionGuard = toolExecutionGuard;
        this.executionProperties = executionProperties;
        this.contextStore = contextStore;
        this.contextResolver = contextResolver != null ? contextResolver : new ContextResolver(new TemporalResolver("Asia/Kolkata"));
        this.responseAssembler = responseAssembler != null ? responseAssembler : new ResponseAssembler();
        this.chatMemory = chatMemory;
        this.systemPromptTemplate = new SystemPromptTemplate(modelConfig.getDairyAssistantPromptResource());
    }

    public AssistantService(ChatClient chatClient,
                            ModelConfig modelConfig,
                            ConversationService conversationService,
                            ToolRegistry toolRegistry,
                            SpeechService speechService,
                            ToolExecutionEngine toolExecutionEngine,
                            ToolExecutionGuard toolExecutionGuard,
                            ExecutionProperties executionProperties,
                            ConversationContextStore contextStore,
                            ContextResolver contextResolver,
                            ResponseAssembler responseAssembler) {
        this(
                chatClient, modelConfig, conversationService, toolRegistry, speechService,
                toolExecutionEngine, toolExecutionGuard, executionProperties,
                contextStore, contextResolver, responseAssembler, null
        );
    }

    @TimeLimiter(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    @CircuitBreaker(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    public CompletableFuture<AssistantResponse> chat(AssistantRequest request) {
        String capturedRole = TenantContext.getRole();
        String capturedRequestId = TenantContext.getRequestId();
        return CompletableFuture.supplyAsync(() -> executeChat(request, capturedRole, capturedRequestId, null));
    }

    public void chatStream(
            AssistantRequest request,
            SafeSseStreamWriter writer,
            String capturedRole,
            String capturedRequestId) {
        CompletableFuture.runAsync(() -> {
            try {
                executeChat(request, capturedRole, capturedRequestId, writer);
            } catch (Exception ex) {
                log.warn("Streaming assistant error for requestId={}: {}", capturedRequestId, ex.getMessage());
                String code = (ex instanceof AiTimeoutException || ex instanceof TimeoutException || ex instanceof SocketTimeoutException)
                        ? "ASSISTANT_TIMEOUT"
                        : "ASSISTANT_ERROR";
                String msg = "ASSISTANT_TIMEOUT".equals(code)
                        ? "The request could not be completed in time."
                        : "Unable to complete your request right now. Please try again.";
                writer.emitTerminalError(code, msg);
            }
        });
    }

    private AssistantResponse executeChat(
            AssistantRequest request,
            String capturedRole,
            String capturedRequestId,
            SafeSseStreamWriter streamWriter) {
        String dairyId = StringUtils.hasText(request.tenantId()) ? request.tenantId().trim() : "default";
        String userId = StringUtils.hasText(request.userId()) ? request.userId().trim() : TenantContext.DEFAULT_USER_ID;
        String role = StringUtils.hasText(capturedRole) ? capturedRole.trim().toUpperCase() : TenantContext.DEFAULT_ROLE;
        String requestId = StringUtils.hasText(capturedRequestId) ? capturedRequestId : UUID.randomUUID().toString();
        RequestLatencyTracker latency = new RequestLatencyTracker(requestId);
        MDC.put("requestId", requestId);

        toolExecutionGuard.checkRateLimit(dairyId, userId);
        toolExecutionGuard.acquireConcurrencySlot();

        AiConversationEntity conversation = conversationService.resolveOrCreate(
                request.conversationId(),
                dairyId,
                userId,
                request.message()
        );

        if (streamWriter != null) {
            streamWriter.sendEvent(AssistantStreamEvent.requestAccepted(requestId, conversation.getId()));
            latency.markFirstProgress();
        }

        ConversationContext previousContext = contextStore != null
                ? contextStore.load(conversation, dairyId, userId)
                : ConversationContext.empty(conversation.getId(), userId, dairyId);
        ContextResolver.ResolutionResult resolution = contextResolver.resolve(request.message(), previousContext);

        if (resolution.clarificationRequired()) {
            try {
                ResponseAssembler.AssembledOutcome clarification = responseAssembler.assemble(null, List.of(), resolution);
                SpeechResponse speech = generateSpeechIfRequested(request, clarification.message(), dairyId, userId, latency);
                logLatencyBreakdown(requestId, latency, clarification.message());
                if (streamWriter != null) {
                    emitValidatedStreamOutcome(
                            streamWriter, requestId, conversation.getId(),
                            clarification.message(), clarification.status(),
                            AssistantResponseType.TEXT, null, speech, clarification.metadata(), latency
                    );
                }
                return AssistantResponse.withMetadata(
                        clarification.status(),
                        clarification.message(),
                        conversation.getId(),
                        AssistantResponseType.TEXT,
                        null,
                        speech,
                        clarification.metadata()
                );
            } finally {
                MDC.remove("requestId");
                toolExecutionGuard.releaseConcurrencySlot();
            }
        }

        ToolExecutionBudget budget = new ToolExecutionBudget(
                executionProperties.getMaxToolCalls(),
                executionProperties.getMaxRetryAttempts(),
                executionProperties.getMaxReasoningRounds()
        );
        ToolExecutionContext execContext = new ToolExecutionContext(
                requestId,
                conversation.getId(),
                userId,
                dairyId,
                role,
                Set.of(role),
                Instant.now().plus(executionProperties.getOverallTimeout()),
                budget
        );

        TenantContext.setContext(dairyId, userId, role, conversation.getId());
        TenantContext.setRequestId(requestId);
        List<ToolExecutionResult> allToolResults = new ArrayList<>();
        try {
            String summary = StringUtils.hasText(conversation.getSummary())
                    ? conversation.getSummary()
                    : "No prior summarized context.";
            String structuredContextSummary = responseAssembler.formatContextForPrompt(resolution);

            String renderedSystemPrompt = systemPromptTemplate.render(Map.of(
                    "tenantId", dairyId,
                    "userId", userId,
                    "conversationSummary", summary,
                    "structuredContextSummary", structuredContextSummary
            ));

            List<ToolCallback> authorizedCallbacks = toolRegistry.getAuthorizedToolCallbacks(execContext);
            ToolCallingChatOptions managedOptions = ToolCallingChatOptions.builder()
                    .toolCallbacks(authorizedCallbacks)
                    .internalToolExecutionEnabled(false)
                    .build();

            List<Message> history = chatMemory != null ? chatMemory.get(conversation.getId()) : List.of();
            List<Message> turnMessages = new ArrayList<>(history);
            turnMessages.add(new UserMessage(request.message()));

            var initialPrompt = chatClient.prompt()
                    .system(renderedSystemPrompt);
            if (history.isEmpty()) {
                initialPrompt = initialPrompt.user(request.message());
            } else {
                initialPrompt = initialPrompt.messages(turnMessages);
            }
            long initialLlmStartNs = System.nanoTime();
            ChatResponse response = initialPrompt
                    .options(managedOptions)
                    .call()
                    .chatResponse();
            recordLlmLatency(latency, response, initialLlmStartNs, true);

            while (response != null && response.hasToolCalls()) {
                if (streamWriter != null && streamWriter.isCancelled()) {
                    break;
                }
                if (!budget.tryAdvanceReasoningRound() || execContext.remainingTime().toMillis() <= 1000L) {
                    log.warn("Stopping tool-calling loop for requestId={} (rounds={}/{}, remainingMs={})",
                            requestId, budget.getReasoningRounds(), budget.getMaxReasoningRounds(),
                            execContext.remainingTime().toMillis());
                    turnMessages.add(new UserMessage(
                            "Tool execution limit reached. Synthesize the best answer using only the verified tool results already received."
                    ));
                    long fallbackStartNs = System.nanoTime();
                    response = synthesizeSafely(renderedSystemPrompt, turnMessages);
                    recordLlmLatency(latency, response, fallbackStartNs, false);
                    break;
                }

                AssistantMessage assistantMessage = response.getResult().getOutput();
                List<AssistantMessage.ToolCall> toolCalls = assistantMessage.getToolCalls();
                String pattern = toolCalls.size() > 1
                        ? "PARALLEL"
                        : (budget.getReasoningRounds() > 1 ? "SEQUENTIAL_OR_CONDITIONAL" : "SINGLE");

                long batchStartNs = System.nanoTime();
                ToolExecutionEngine.ToolProgressListener progressListener = streamWriter != null
                        ? new ToolExecutionEngine.ToolProgressListener() {
                            @Override
                            public void onToolStarted(String toolName, String domain) {
                                streamWriter.sendEvent(AssistantStreamEvent.toolStarted(requestId, domain));
                            }

                            @Override
                            public void onToolCompleted(ToolExecutionResult result) {
                                String safeStatus = result.status() != null ? result.status().name() : "UNKNOWN";
                                streamWriter.sendEvent(AssistantStreamEvent.toolCompleted(requestId, result.domain(), safeStatus));
                            }
                        }
                        : null;
                List<ToolExecutionResult> results = toolExecutionEngine.executeBatch(toolCalls, execContext, pattern, progressListener);
                long batchWallMs = (System.nanoTime() - batchStartNs) / 1_000_000L;
                latency.recordToolBatch(pattern, batchWallMs, results);
                allToolResults.addAll(results);

                List<ToolResponseMessage.ToolResponse> toolResponses = results.stream()
                        .map(r -> new ToolResponseMessage.ToolResponse(
                                r.toolCallId(),
                                r.toolName(),
                                r.serializedForModel()
                        ))
                        .toList();

                turnMessages.add(assistantMessage);
                turnMessages.add(new ToolResponseMessage(toolResponses));

                try {
                    long synthStartNs = System.nanoTime();
                    response = chatClient.prompt()
                            .system(renderedSystemPrompt)
                            .messages(turnMessages)
                            .options(managedOptions)
                            .call()
                            .chatResponse();
                    recordLlmLatency(latency, response, synthStartNs, false);
                } catch (Exception synthEx) {
                    if (!allToolResults.isEmpty()) {
                        log.warn("Model synthesis failed after tools ran for requestId={}: {}",
                                requestId, synthEx.getMessage());
                        response = null;
                        break;
                    }
                    throw synthEx;
                }
            }

            String rawAnswer = extractAnswer(response);
            ResponseAssembler.AssembledOutcome assembled = responseAssembler.assemble(rawAnswer, allToolResults, resolution);

            log.info("assistant_chat_completed requestId={} tenantId={} userId={} status={} rounds={} logicalTools={} physicalAttempts={}",
                    requestId, dairyId, userId, assembled.status(), budget.getReasoningRounds(),
                    budget.getLogicalToolCalls(), budget.getPhysicalAttempts());
            if (meterRegistry != null) {
                String modeTag = request.voiceOutputMode() != null ? request.voiceOutputMode().name() : "TEXT_ONLY";
                meterRegistry.counter("smartdairy.ai.requests",
                        "status", assembled.status() != null ? assembled.status() : "COMPLETED",
                        "mode", modeTag)
                        .increment();
                if ("PARTIAL".equalsIgnoreCase(assembled.status())) {
                    meterRegistry.counter("smartdairy.ai.partial.responses").increment();
                }
            }

            ToolResult lastTool = execContext.getLastSuccessfulToolResult();
            if (contextStore != null) {
                contextStore.saveValidatedContext(conversation.getId(), dairyId, userId, resolution.context(), lastTool);
            }
            if (chatMemory != null && StringUtils.hasText(assembled.message())) {
                chatMemory.add(conversation.getId(), List.of(
                        new UserMessage(request.message()),
                        new AssistantMessage(assembled.message())
                ));
            }

            AssistantResponseType responseType = (lastTool != null && lastTool.success())
                    ? mapResponseType(lastTool.domain())
                    : AssistantResponseType.TEXT;
            var responseData = (lastTool != null && lastTool.success()) ? lastTool.data() : null;
            SpeechResponse speech = generateSpeechIfRequested(request, assembled.message(), dairyId, userId, latency);
            if (streamWriter != null) {
                emitValidatedStreamOutcome(
                        streamWriter, requestId, conversation.getId(),
                        assembled.message(), assembled.status(),
                        responseType, responseData, speech, assembled.metadata(), latency
                );
            }
            logLatencyBreakdown(requestId, latency, assembled.message());

            return AssistantResponse.withMetadata(
                    assembled.status(),
                    assembled.message(),
                    conversation.getId(),
                    responseType,
                    responseData,
                    speech,
                    assembled.metadata()
            );
        } finally {
            MDC.remove("requestId");
            TenantContext.clear();
            toolExecutionGuard.releaseConcurrencySlot();
        }
    }

    private ChatResponse synthesizeSafely(String renderedSystemPrompt, List<Message> turnMessages) {
        try {
            return chatClient.prompt()
                    .system(renderedSystemPrompt)
                    .messages(turnMessages)
                    .options(ToolCallingChatOptions.builder()
                            .toolCallbacks(List.of())
                            .internalToolExecutionEnabled(false)
                            .build())
                    .call()
                    .chatResponse();
        } catch (Exception ex) {
            log.warn("Fallback synthesis call failed, returning deterministic summary: {}", ex.getMessage());
            return null;
        }
    }

    private SpeechResponse generateSpeechIfRequested(
            AssistantRequest request,
            String answer,
            String dairyId,
            String userId,
            RequestLatencyTracker latency) {
        VoiceOutputMode mode = request.voiceOutputMode() != null
                ? request.voiceOutputMode()
                : VoiceOutputMode.TEXT_ONLY;
        if (mode == VoiceOutputMode.VOICE_ONLY || mode == VoiceOutputMode.TEXT_AND_VOICE) {
            long ttsStartNs = System.nanoTime();
            SpeechResponse speech = speechService.tryGenerateForAssistant(
                    answer,
                    request.language(),
                    request.voice(),
                    dairyId,
                    userId,
                    request.message()
            );
            latency.setTtsMs((System.nanoTime() - ttsStartNs) / 1_000_000L);
            return speech;
        }
        return null;
    }

    @Autowired(required = false)
    public void setProviderUsageService(ProviderUsageService providerUsageService) {
        this.providerUsageService = providerUsageService;
    }

    @Autowired(required = false)
    public void setMeterRegistry(MeterRegistry meterRegistry) {
        this.meterRegistry = meterRegistry;
    }

    @org.springframework.beans.factory.annotation.Value("${spring.ai.openai.chat.options.model:openrouter/free}")
    public void setConfiguredModel(String configuredModel) {
        if (StringUtils.hasText(configuredModel)) {
            this.configuredModel = configuredModel;
        }
    }

    private void recordLlmLatency(
            RequestLatencyTracker latency,
            ChatResponse response,
            long startNs,
            boolean isInitial) {
        long durationMs = (System.nanoTime() - startNs) / 1_000_000L;
        Long inTokens = null;
        Long outTokens = null;
        if (response != null && response.getMetadata() != null && response.getMetadata().getUsage() != null) {
            var usage = response.getMetadata().getUsage();
            if (usage.getPromptTokens() != null) {
                inTokens = usage.getPromptTokens().longValue();
            }
            if (usage.getCompletionTokens() != null) {
                outTokens = usage.getCompletionTokens().longValue();
            }
        }
        latency.recordLlmCall(durationMs, isInitial, inTokens != null ? inTokens : 0L, outTokens != null ? outTokens : 0L);
        if (providerUsageService != null) {
            int attemptNum = latency.getLlmCallCount();
            providerUsageService.recordLlmUsage(
                    latency.getRequestId(),
                    TenantContext.getTenantId(),
                    "openrouter",
                    configuredModel,
                    attemptNum,
                    response != null,
                    inTokens,
                    null,
                    outTokens,
                    durationMs
            );
        }
    }

    private void emitValidatedStreamOutcome(
            SafeSseStreamWriter writer,
            String requestId,
            String conversationId,
            String message,
            String status,
            AssistantResponseType responseType,
            com.fasterxml.jackson.databind.JsonNode responseData,
            SpeechResponse speech,
            AssistantResponse.ResponseMetadata metadata,
            RequestLatencyTracker latency) {
        if (writer.isCancelled()) {
            return;
        }
        if (StringUtils.hasText(message)) {
            int chunkSize = 96;
            int len = message.length();
            for (int i = 0; i < len; i += chunkSize) {
                if (writer.isCancelled()) {
                    return;
                }
                int end = Math.min(len, i + chunkSize);
                if (end < len) {
                    int spaceIdx = message.lastIndexOf(' ', end);
                    if (spaceIdx > i + 24) {
                        end = spaceIdx + 1;
                    }
                }
                latency.markFirstTextDelta();
                writer.sendEvent(AssistantStreamEvent.textDelta(requestId, message.substring(i, end)));
            }
        }
        if (responseData != null && responseType != null && responseType != AssistantResponseType.TEXT) {
            writer.sendEvent(AssistantStreamEvent.contentBlock(requestId, responseType.name(), responseData));
        }
        boolean isComplete = metadata == null || metadata.isComplete();
        writer.completeWith(AssistantStreamEvent.responseCompleted(
                requestId,
                conversationId,
                status,
                isComplete,
                speech,
                metadata
        ));
    }

    private void logLatencyBreakdown(
            String requestId,
            RequestLatencyTracker latency,
            String message) {
        int payloadBytes = message != null ? message.getBytes(StandardCharsets.UTF_8).length : 0;
        long totalMs = latency.elapsedTotalMs();
        if (meterRegistry != null) {
            meterRegistry.timer("smartdairy.ai.request.duration")
                    .record(totalMs, java.util.concurrent.TimeUnit.MILLISECONDS);
        }
        log.info("assistant_latency_breakdown requestId={} timing={}", requestId, latency.toMetadataMap(payloadBytes));
    }

    private String extractAnswer(ChatResponse response) {
        if (response == null || response.getResult() == null || response.getResult().getOutput() == null) {
            return "";
        }
        String text = response.getResult().getOutput().getText();
        return text != null ? text : "";
    }

    private static AssistantResponseType mapResponseType(String domain) {
        if (domain == null) {
            return AssistantResponseType.TEXT;
        }
        return switch (domain.toLowerCase()) {
            case "collection" -> AssistantResponseType.COLLECTION_SUMMARY;
            case "farmer" -> AssistantResponseType.FARMER_DETAILS;
            case "feed" -> AssistantResponseType.INVENTORY_SUMMARY;
            case "expense", "analytics", "payment" -> AssistantResponseType.ANALYTICS;
            default -> AssistantResponseType.TEXT;
        };
    }

    @SuppressWarnings("unused")
    private CompletableFuture<AssistantResponse> fallbackResponse(AssistantRequest request, Throwable throwable) {
        if (throwable instanceof ResourceNotFoundException rnf) {
            return CompletableFuture.failedFuture(rnf);
        }
        if (throwable instanceof AiServiceException ase) {
            return CompletableFuture.failedFuture(ase);
        }
        if (meterRegistry != null) {
            meterRegistry.counter("smartdairy.ai.llm.errors").increment();
        }
        if (throwable instanceof CallNotPermittedException) {
            log.warn("LLM circuit breaker open: {}", throwable.getMessage());
            return CompletableFuture.failedFuture(
                    new AiServiceException("The AI assistant is temporarily unavailable due to high error rate. Please try again shortly.", throwable)
            );
        }
        if (isTimeout(throwable)) {
            log.warn("LLM assistant call timed out: {}", throwable.getMessage());
            return CompletableFuture.failedFuture(
                    new AiTimeoutException("The AI assistant request timed out. Please try again.", throwable)
            );
        }
        log.error("LLM assistant call failed: {}", throwable.getMessage());
        return CompletableFuture.failedFuture(
                new AiServiceException("The AI assistant is temporarily unavailable. Please try again shortly.", throwable)
        );
    }

    private static boolean isTimeout(Throwable throwable) {
        Throwable current = throwable;
        while (current != null) {
            if (current instanceof TimeoutException || current instanceof SocketTimeoutException) {
                return true;
            }
            current = current.getCause();
        }
        return false;
    }
}
