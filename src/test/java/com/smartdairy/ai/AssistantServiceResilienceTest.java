package com.smartdairy.ai;

import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.exception.AiTimeoutException;
import com.smartdairy.ai.service.AssistantService;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.util.concurrent.ExecutionException;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "resilience4j.timelimiter.instances.llmAssistant.timeout-duration=800ms"
})
class AssistantServiceResilienceTest {

    @Autowired
    private AssistantService assistantService;

    @MockitoBean
    private ChatClient chatClient;

    @MockitoBean
    private DairyBackendClient dairyBackendClient;

    @Test
    void triggersAiTimeoutExceptionWhenLlmExceedsTimeLimiter() {
        when(dairyBackendClient.fetchFarmSummary(anyString())).thenReturn("All systems nominal.");

        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callResponseSpec = mock(ChatClient.CallResponseSpec.class);

        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.advisors(any(Consumer.class))).thenReturn(requestSpec);
        when(requestSpec.tools(any(Object[].class))).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callResponseSpec);
        when(callResponseSpec.content()).thenAnswer(invocation -> {
            Thread.sleep(1500);
            return "Too late";
        });

        assertThatThrownBy(() -> assistantService.chat(new AssistantRequest("Hello")).get())
                .isInstanceOf(ExecutionException.class)
                .hasCauseInstanceOf(AiTimeoutException.class);
    }

    @Test
    void registersAuthorizedToolsForConversation() throws Exception {
        when(dairyBackendClient.fetchFarmSummary("dairy-1")).thenReturn("All systems nominal.");

        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callResponseSpec = mock(ChatClient.CallResponseSpec.class);

        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.advisors(any(Consumer.class))).thenReturn(requestSpec);
        when(requestSpec.tools(any(Object[].class))).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callResponseSpec);
        when(callResponseSpec.content()).thenReturn("Collected 420.5 L today and feed stock is 50 bags.");

        AssistantResponse response = assistantService
                .chat(new AssistantRequest("Show today's collection and feed stock", "dairy-1", null))
                .get();

        assertThat(response.status()).isEqualTo("COMPLETED");
        assertThat(response.response()).contains("420.5 L");
        verify(requestSpec, atLeastOnce()).tools(any(Object[].class));
    }
}

