package com.smartdairy.ai;

import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.exception.ResourceNotFoundException;
import com.smartdairy.ai.voice.AudioCacheService;
import com.smartdairy.ai.voice.InvalidVoiceInputException;
import com.smartdairy.ai.voice.SpeechPreparationService;
import com.smartdairy.ai.voice.SpeechService;
import com.smartdairy.ai.voice.TextToSpeechClient;
import com.smartdairy.ai.voice.dto.SpeechResponse;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SpeechServiceTest {

    private TextToSpeechClient ttsClient;
    private SpeechPreparationService preparationService;
    private AudioCacheService audioCacheService;
    private SpeechService speechService;

    @BeforeEach
    void setUp() {
        ttsClient = mock(TextToSpeechClient.class);
        preparationService = new SpeechPreparationService(300);
        audioCacheService = new AudioCacheService(300, 10);
        speechService = new SpeechService(
                ttsClient, preparationService, audioCacheService,
                "alloy", 1000, 5242880, 2);
    }

    @Test
    void generatesSpeechWithLanguageVoicePreparationAndUserScopedCache() {
        when(ttsClient.synthesize(anyString(), anyString(), anyString()))
                .thenReturn(new byte[]{0x49, 0x44, 0x33, 0x03});

        SpeechResponse first = speechService.generateSpeech(
                "**Total milk collection**: 850 L. Cow: 520 L.",
                "hi",
                "nova",
                "dairy-1",
                "user-1"
        );

        assertThat(first.success()).isTrue();
        assertThat(first.audioFormat()).isEqualTo("mp3");
        assertThat(first.language()).isEqualTo("hi");
        assertThat(first.voice()).isEqualTo("nova");
        assertThat(first.spokenText()).contains("850 litres");
        assertThat(first.audioUrl()).startsWith("/api/assistant/speech/audio/");

        // Second call for same user/dairy/text/lang/voice hits cache without calling provider
        SpeechResponse second = speechService.generateSpeech(
                "**Total milk collection**: 850 L. Cow: 520 L.",
                "hi",
                "nova",
                "dairy-1",
                "user-1"
        );
        assertThat(second.audioUrl()).isEqualTo(first.audioUrl());
        verify(ttsClient, times(1)).synthesize(anyString(), anyString(), anyString());

        // Different user cannot access user-1's audio
        String audioId = first.audioUrl().substring(first.audioUrl().lastIndexOf('/') + 1);
        assertThat(speechService.getAuthorizedAudio(audioId, "dairy-1", "user-1").bytes()).hasSize(4);
        assertThatThrownBy(() -> speechService.getAuthorizedAudio(audioId, "dairy-1", "user-2"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void validatesEmptyTextLengthLanguageAndVoice() {
        assertThatThrownBy(() -> speechService.generateSpeech("  ", "en", "default", "d1", "u1"))
                .isInstanceOf(InvalidVoiceInputException.class);

        assertThatThrownBy(() -> speechService.generateSpeech("x".repeat(1001), "en", "default", "d1", "u1"))
                .isInstanceOf(InvalidVoiceInputException.class);

        assertThatThrownBy(() -> speechService.generateSpeech("Hello", "fr", "default", "d1", "u1"))
                .isInstanceOf(InvalidVoiceInputException.class);

        assertThatThrownBy(() -> speechService.generateSpeech("Hello", "en", "unknown-voice", "d1", "u1"))
                .isInstanceOf(InvalidVoiceInputException.class);
    }

    @Test
    void nonBlockingAssistantWrapperReturnsFailedSpeechWithoutThrowingOnProviderError() {
        when(ttsClient.synthesize(anyString(), anyString(), anyString()))
                .thenThrow(new AiServiceException("TTS provider timeout"));

        SpeechResponse response = speechService.tryGenerateForAssistant(
                "Today 850 L collected.", "mr", "default", "dairy-1", "user-1");

        assertThat(response.success()).isFalse();
        assertThat(response.language()).isEqualTo("mr");
        assertThat(response.error()).contains("TTS provider timeout");
    }
}

