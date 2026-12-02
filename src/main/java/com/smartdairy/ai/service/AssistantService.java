package com.smartdairy.ai.service;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.config.ModelConfig;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.exception.AiServiceException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.prompt.SystemPromptTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Orchestrates prompt rendering, backend context enrichment, and LLM execution.
 */
@Service
public class AssistantService {

    private static final Logger log = LoggerFactory.getLogger(AssistantService.class);

    private final ChatClient chatClient;
    private final ModelConfig modelConfig;
    private final DairyBackendClient dairyBackendClient;
    private final SystemPromptTemplate systemPromptTemplate;

    public AssistantService(ChatClient chatClient,
                            ModelConfig modelConfig,
                            DairyBackendClient dairyBackendClient) {
        this.chatClient = chatClient;
        this.modelConfig = modelConfig;
        this.dairyBackendClient = dairyBackendClient;
        this.systemPromptTemplate = new SystemPromptTemplate(modelConfig.getDairyAssistantPromptResource());
    }

    @CircuitBreaker(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    public AssistantResponse chat(AssistantRequest request) {
        String tenantId = StringUtils.hasText(request.tenantId()) ? request.tenantId() : "default";
        String conversationId = StringUtils.hasText(request.conversationId())
                ? request.conversationId()
                : UUID.randomUUID().toString();

        String backendContext = dairyBackendClient.fetchFarmSummary(tenantId);
        String renderedSystemPrompt = systemPromptTemplate.render(Map.of(
                "tenantId", tenantId,
                "backendContext", backendContext
        ));

        String answer = chatClient.prompt()
                .system(renderedSystemPrompt)
                .user(request.message())
                .call()
                .content();

        return new AssistantResponse(
                answer,
                modelConfig.getModelName(),
                conversationId,
                Instant.now()
        );
    }

    @SuppressWarnings("unused")
    private AssistantResponse fallbackResponse(AssistantRequest request, Throwable throwable) {
        log.error("LLM assistant call failed: {}", throwable.getMessage(), throwable);
        throw new AiServiceException("The AI assistant is temporarily unavailable. Please try again shortly.", throwable);
    }
}

