package com.smartdairy.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.config.SecurityConfig;
import com.smartdairy.ai.controller.AssistantController;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.service.AssistantService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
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

    @Test
    void chatReturnsUnauthorizedWithoutApiKey() throws Exception {
        AssistantRequest request = new AssistantRequest("How is today's milk yield?", "farm-1", "conv-1");

        mockMvc.perform(post("/api/v1/assistant/chat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void chatReturnsBadRequestWhenMessageIsBlank() throws Exception {
        AssistantRequest request = new AssistantRequest("   ", "farm-1", "conv-1");

        mockMvc.perform(post("/api/v1/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Validation Failed"));
    }

    @Test
    void chatReturnsAssistantResponseWhenAuthorizedAndValid() throws Exception {
        AssistantRequest request = new AssistantRequest("How is today's milk yield?", "farm-1", "conv-1");
        AssistantResponse response = new AssistantResponse(
                "Today's yield is steady.",
                "gpt-4o-mini",
                "conv-1",
                Instant.parse("2026-12-02T04:00:00Z")
        );

        when(assistantService.chat(any(AssistantRequest.class))).thenReturn(response);

        mockMvc.perform(post("/api/v1/assistant/chat")
                        .header("X-API-KEY", "test-service-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.answer").value("Today's yield is steady."))
                .andExpect(jsonPath("$.model").value("gpt-4o-mini"))
                .andExpect(jsonPath("$.conversationId").value("conv-1"));
    }
}

