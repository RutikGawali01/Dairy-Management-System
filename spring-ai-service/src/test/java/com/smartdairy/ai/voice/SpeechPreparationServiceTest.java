package com.smartdairy.ai.voice;

import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SpeechPreparationServiceTest {

    @Test
    void convertsMarkdownTablesAndLocalizesUnitsInMarathiFallback() {
        SpeechPreparationService service = new SpeechPreparationService(800);
        String markdown = """
                🥛 **आजचे दूध संकलन:**
                | प्रकार | प्रमाण | रक्कम |
                | --- | --- | --- |
                | गाय | 520 L | ₹18200 |
                | म्हैस | 330 L | ₹16500 |
                """;

        String spoken = service.prepareForSpeech(markdown, "mr");

        assertThat(spoken)
                .doesNotContain("|")
                .doesNotContain("**")
                .doesNotContain("🥛")
                .contains("520 लीटर")
                .contains("रुपये 18200")
                .contains("330 लीटर");
    }

    @Test
    void usesLlmRewriteForStructuredTableWhenChatClientAvailable() {
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callSpec = mock(ChatClient.CallResponseSpec.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient> provider = mock(ObjectProvider.class);

        when(provider.getIfAvailable()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callSpec);
        when(callSpec.content()).thenReturn("आज एकूण 850 लीटर दूध संकलन झाले आहे.");

        SpeechPreparationService service = new SpeechPreparationService(800, provider);
        String markdown = "| Type | Litres |\n| --- | --- |\n| Cow | 520 L |\n| Buffalo | 330 L |";

        String spoken = service.prepareForSpeech(markdown, "mr");

        assertThat(spoken).isEqualTo("आज एकूण 850 लीटर दूध संकलन झाले आहे.");
        verify(chatClient).prompt();
    }

    @Test
    void fallsBackToRuleBasedCleanupWhenLlmRewriteThrows() {
        ChatClient chatClient = mock(ChatClient.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient> provider = mock(ObjectProvider.class);

        when(provider.getIfAvailable()).thenReturn(chatClient);
        when(chatClient.prompt()).thenThrow(new RuntimeException("LLM timeout"));

        SpeechPreparationService service = new SpeechPreparationService(800, provider);
        String markdown = "| Type | Litres |\n| --- | --- |\n| Cow | 520 L |";

        String spoken = service.prepareForSpeech(markdown, "en");

        assertThat(spoken).contains("Type: Cow, Litres: 520 litres.");
    }

    @Test
    void skipsLlmForShortPlainResponses() {
        ChatClient chatClient = mock(ChatClient.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(chatClient);

        SpeechPreparationService service = new SpeechPreparationService(800, provider);
        String spoken = service.prepareForSpeech("Today total collection is 850 L.", "en");

        assertThat(spoken).isEqualTo("Today total collection is 850 litres.");
        verify(chatClient, never()).prompt();
    }

    @Test
    void passesOwnerQuestionToLlmForFocusedSpokenSummary() {
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callSpec = mock(ChatClient.CallResponseSpec.class);
        @SuppressWarnings("unchecked")
        ObjectProvider<ChatClient> provider = mock(ObjectProvider.class);

        when(provider.getIfAvailable()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callSpec);
        when(callSpec.content()).thenReturn("आज गाईचे दूध 520 लीटर झाले आहे.");

        SpeechPreparationService service = new SpeechPreparationService(800, provider);
        String multiLineAnswer = "Cow: 520 L\nBuffalo: 330 L\nTotal: 850 L";

        String spoken = service.prepareForSpeech(multiLineAnswer, "mr", "फक्त गाईचे दूध किती झाले?");

        assertThat(spoken).isEqualTo("आज गाईचे दूध 520 लीटर झाले आहे.");
        verify(requestSpec).user(org.mockito.ArgumentMatchers.contains("Owner's Question: फक्त गाईचे दूध किती झाले?"));
    }
}

