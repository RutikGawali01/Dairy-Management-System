package com.smartdairy.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.config.SecurityConfig;
import com.smartdairy.ai.controller.AssistantController;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.exception.AiTimeoutException;
import com.smartdairy.ai.service.AssistantService;
import com.smartdairy.ai.service.ConversationService;
import com.smartdairy.ai.voice.SpeechService;
import com.smartdairy.ai.voice.VoiceAssistantService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeoutException;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(AssistantController.class)
@Import(SecurityConfig.class)
@ActiveProfiles("test")
class AssistantControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @MockitoBean
    private AssistantService assistantService;

    @MockitoBean
    private ConversationService conversationService;

    @MockitoBean
    private VoiceAssistantService voiceAssistantService;

    @MockitoBean
    private SpeechService speechService;

    @Test
    void chatReturnsUnauthorizedWithProblemDetailWhenApiKeyMissing() throws Exception {
        AssistantRequest request = new AssistantRequest("Hello, what can you do?");

        mockMvc.perform(post("/api/assistant/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Unauthorized"))
                .andExpect(jsonPath("$.status").value(401))
                .andExpect(jsonPath("$.detail").value("Invalid or missing API key"))
                .andExpect(jsonPath("$.timestamp").exists());
    }

    @Test
    void chatReturnsUnauthorizedWhenApiKeyInvalid() throws Exception {
        AssistantRequest request = new AssistantRequest("Hello, what can you do?");

        mockMvc.perform(post("/api/assistant/chat")
                        .header("X-API-KEY", "wrong-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.title").value("Unauthorized"))
                .andExpect(jsonPath("$.status").value(401));
    }

    @Test
    void chatReturnsBadRequestWhenMessageIsBlank() throws Exception {
        AssistantRequest request = new AssistantRequest("   ");

        mockMvc.perform(post("/api/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Validation Failed"))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.timestamp").exists());
    }

    @Test
    void chatReturnsBadRequestWhenJsonIsMalformed() throws Exception {
        mockMvc.perform(post("/api/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{invalid-json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Malformed Request"))
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.timestamp").exists());
    }

    @Test
    void chatReturnsCompletedResponseWhenAuthorizedAndValid() throws Exception {
        AssistantRequest request = new AssistantRequest("Hello, what can you do?");
        AssistantResponse response = AssistantResponse.completed(
                "I can help you manage milk collection, farmers, payments, feed inventory and reports."
        );

        when(assistantService.chat(any(AssistantRequest.class)))
                .thenReturn(CompletableFuture.completedFuture(response));

        MvcResult mvcResult = mockMvc.perform(post("/api/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(request().asyncStarted())
                .andReturn();

        mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.response")
                        .value("I can help you manage milk collection, farmers, payments, feed inventory and reports."))
                .andExpect(jsonPath("$.status").value("COMPLETED"));
    }

    @Test
    void chatReturnsGatewayTimeoutWhenModelTimesOut() throws Exception {
        AssistantRequest request = new AssistantRequest("Hello, what can you do?");

        when(assistantService.chat(any(AssistantRequest.class)))
                .thenReturn(CompletableFuture.failedFuture(
                        new AiTimeoutException("The AI assistant request timed out. Please try again.",
                                new TimeoutException("Did not observe any item within 30s"))
                ));

        MvcResult mvcResult = mockMvc.perform(post("/api/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(request().asyncStarted())
                .andReturn();

        mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isGatewayTimeout())
                .andExpect(jsonPath("$.title").value("AI Request Timeout"))
                .andExpect(jsonPath("$.status").value(504))
                .andExpect(jsonPath("$.timestamp").exists());
    }

    @Test
    void chatReturnsServiceUnavailableWhenAiProviderFails() throws Exception {
        AssistantRequest request = new AssistantRequest("Hello, what can you do?");

        when(assistantService.chat(any(AssistantRequest.class)))
                .thenReturn(CompletableFuture.failedFuture(
                        new AiServiceException("The AI assistant is temporarily unavailable. Please try again shortly.")
                ));

        MvcResult mvcResult = mockMvc.perform(post("/api/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(request().asyncStarted())
                .andReturn();

        mockMvc.perform(asyncDispatch(mvcResult))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.title").value("AI Service Unavailable"))
                .andExpect(jsonPath("$.status").value(503))
                .andExpect(jsonPath("$.timestamp").exists());
    }
}
