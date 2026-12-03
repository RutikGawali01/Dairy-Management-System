package com.smartdairy.ai.service;

import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.config.ModelConfig;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.dto.AssistantResponseType;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.exception.AiTimeoutException;
import com.smartdairy.ai.exception.ResourceNotFoundException;
import com.smartdairy.ai.tools.ToolRegistry;
import com.smartdairy.ai.tools.dto.ToolResult;
import com.smartdairy.ai.voice.SpeechService;
import com.smartdairy.ai.voice.dto.SpeechResponse;
import com.smartdairy.ai.voice.dto.VoiceOutputMode;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.timelimiter.annotation.TimeLimiter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.ai.chat.prompt.SystemPromptTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.net.SocketTimeoutException;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeoutException;

/**
 * Orchestrates conversation resolution, Spring AI ChatMemory, role-scoped tool registration,
 * and resilient LLM execution.
 */
@Service
public class AssistantService {

    private static final Logger log = LoggerFactory.getLogger(AssistantService.class);

    private final ChatClient chatClient;
    private final ConversationService conversationService;
    private final ToolRegistry toolRegistry;
    private final SpeechService speechService;
    private final SystemPromptTemplate systemPromptTemplate;

    public AssistantService(ChatClient chatClient,
                            ModelConfig modelConfig,
                            ConversationService conversationService,
                            ToolRegistry toolRegistry,
                            SpeechService speechService) {
        this.chatClient = chatClient;
        this.conversationService = conversationService;
        this.toolRegistry = toolRegistry;
        this.speechService = speechService;
        this.systemPromptTemplate = new SystemPromptTemplate(modelConfig.getDairyAssistantPromptResource());
    }

    @TimeLimiter(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    @CircuitBreaker(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    public CompletableFuture<AssistantResponse> chat(AssistantRequest request) {
        return CompletableFuture.supplyAsync(() -> executeChat(request));
    }

    private AssistantResponse executeChat(AssistantRequest request) {
        String dairyId = StringUtils.hasText(request.tenantId()) ? request.tenantId().trim() : "default";
        String userId = StringUtils.hasText(request.userId()) ? request.userId().trim() : TenantContext.DEFAULT_USER_ID;

        AiConversationEntity conversation = conversationService.resolveOrCreate(
                request.conversationId(),
                dairyId,
                userId,
                request.message()
        );

        TenantContext.setContext(dairyId, userId, TenantContext.DEFAULT_ROLE, conversation.getId());
        try {
            String summary = StringUtils.hasText(conversation.getSummary())
                    ? conversation.getSummary()
                    : "No prior summarized context.";

            String renderedSystemPrompt = systemPromptTemplate.render(Map.of(
                    "tenantId", dairyId,
                    "userId", userId,
                    "conversationSummary", summary
            ));

            Object[] authorizedTools = toolRegistry.getToolsForRole(TenantContext.getRole());

            String answer = chatClient.prompt()
                    .system(renderedSystemPrompt)
                    .user(request.message())
                    .advisors(a -> a.param(ChatMemory.CONVERSATION_ID, conversation.getId()))
                    .tools(authorizedTools)
                    .call()
                    .content();

            ToolResult lastTool = TenantContext.getLastToolResult();
            AssistantResponseType responseType = (lastTool != null && lastTool.success())
                    ? mapResponseType(lastTool.domain())
                    : AssistantResponseType.TEXT;
            var responseData = (lastTool != null && lastTool.success()) ? lastTool.data() : null;

            SpeechResponse speech = null;
            VoiceOutputMode mode = request.voiceOutputMode() != null
                    ? request.voiceOutputMode()
                    : VoiceOutputMode.TEXT_ONLY;
            if (mode == VoiceOutputMode.VOICE_ONLY || mode == VoiceOutputMode.TEXT_AND_VOICE) {
                speech = speechService.tryGenerateForAssistant(
                        answer,
                        request.language(),
                        request.voice(),
                        dairyId,
                        userId,
                        request.message()
                );
            }

            return AssistantResponse.completed(
                    answer,
                    conversation.getId(),
                    responseType,
                    responseData,
                    speech
            );
        } finally {
            TenantContext.clear();
        }
    }

    private static AssistantResponseType mapResponseType(String domain) {
        if (domain == null) {
            return AssistantResponseType.TEXT;
        }
        return switch (domain.toLowerCase()) {
            case "collection" -> AssistantResponseType.COLLECTION_SUMMARY;
            case "farmer" -> AssistantResponseType.FARMER_DETAILS;
            case "feed" -> AssistantResponseType.INVENTORY_SUMMARY;
            case "expense", "analytics" -> AssistantResponseType.ANALYTICS;
            default -> AssistantResponseType.TEXT;
        };
    }

    @SuppressWarnings("unused")
    private CompletableFuture<AssistantResponse> fallbackResponse(AssistantRequest request, Throwable throwable) {
        if (throwable instanceof ResourceNotFoundException rnf) {
            return CompletableFuture.failedFuture(rnf);
        }
        if (isTimeout(throwable)) {
            log.warn("LLM assistant call timed out: {}", throwable.getMessage());
            return CompletableFuture.failedFuture(
                    new AiTimeoutException("The AI assistant request timed out. Please try again.", throwable)
            );
        }
        log.error("LLM assistant call failed: {}", throwable.getMessage(), throwable);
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
