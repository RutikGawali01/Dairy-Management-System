package com.smartdairy.ai.service;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.config.ModelConfig;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.exception.AiTimeoutException;
import com.smartdairy.ai.tools.ToolRegistry;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import io.github.resilience4j.timelimiter.annotation.TimeLimiter;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.prompt.SystemPromptTemplate;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.net.SocketTimeoutException;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeoutException;

/**
 * Orchestrates prompt rendering, role-scoped tool registration, and resilient LLM execution.
 */
@Service
public class AssistantService {

    private static final Logger log = LoggerFactory.getLogger(AssistantService.class);

    private final ChatClient chatClient;
    private final DairyBackendClient dairyBackendClient;
    private final ToolRegistry toolRegistry;
    private final SystemPromptTemplate systemPromptTemplate;

    public AssistantService(ChatClient chatClient,
                            ModelConfig modelConfig,
                            DairyBackendClient dairyBackendClient,
                            ToolRegistry toolRegistry) {
        this.chatClient = chatClient;
        this.dairyBackendClient = dairyBackendClient;
        this.toolRegistry = toolRegistry;
        this.systemPromptTemplate = new SystemPromptTemplate(modelConfig.getDairyAssistantPromptResource());
    }

    @TimeLimiter(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    @CircuitBreaker(name = "llmAssistant", fallbackMethod = "fallbackResponse")
    public CompletableFuture<AssistantResponse> chat(AssistantRequest request) {
        return CompletableFuture.supplyAsync(() -> executeChat(request));
    }

    private AssistantResponse executeChat(AssistantRequest request) {
        String tenantId = StringUtils.hasText(request.tenantId()) ? request.tenantId() : "default";
        TenantContext.setContext(tenantId, TenantContext.DEFAULT_ROLE);
        try {
            String backendContext = dairyBackendClient.fetchFarmSummary(tenantId);

            String renderedSystemPrompt = systemPromptTemplate.render(Map.of(
                    "tenantId", tenantId,
                    "backendContext", backendContext
            ));

            Object[] authorizedTools = toolRegistry.getToolsForRole(TenantContext.getRole());

            String answer = chatClient.prompt()
                    .system(renderedSystemPrompt)
                    .user(request.message())
                    .tools(authorizedTools)
                    .call()
                    .content();

            return AssistantResponse.completed(answer);
        } finally {
            TenantContext.clear();
        }
    }

    @SuppressWarnings("unused")
    private CompletableFuture<AssistantResponse> fallbackResponse(AssistantRequest request, Throwable throwable) {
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
