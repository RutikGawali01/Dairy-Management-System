package com.smartdairy.ai;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.DairyBackendClient;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.service.AssistantService;
import com.smartdairy.ai.voice.AudioValidationService;
import com.smartdairy.ai.voice.InvalidVoiceInputException;
import com.smartdairy.ai.voice.SpeechToTextClient;
import com.smartdairy.ai.voice.TranscriptProcessor;
import com.smartdairy.ai.voice.VoiceAssistantService;
import com.smartdairy.ai.voice.dto.TranscriptionResult;
import com.smartdairy.ai.voice.dto.VoiceAssistantResponse;
import com.smartdairy.ai.voice.dto.VoiceOutputMode;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

import java.math.BigDecimal;
import java.util.concurrent.CompletableFuture;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class VoiceAssistantTest {

    private AudioValidationService audioValidationService;
    private SpeechToTextClient sttClient;
    private DairyBackendClient backendClient;
    private TranscriptProcessor transcriptProcessor;
    private AssistantService assistantService;
    private VoiceAssistantService voiceAssistantService;

    private static final byte[] VALID_WEBM_BYTES = new byte[]{
            0x1A, 0x45, (byte) 0xDF, (byte) 0xA3, 0x01, 0x02, 0x03, 0x04
    };

    @BeforeEach
    void setUp() {
        audioValidationService = new AudioValidationService(1024 * 1024);
        sttClient = mock(SpeechToTextClient.class);
        backendClient = mock(DairyBackendClient.class);
        transcriptProcessor = new TranscriptProcessor(backendClient, new ObjectMapper());
        assistantService = mock(AssistantService.class);
        voiceAssistantService = new VoiceAssistantService(
                audioValidationService, sttClient, transcriptProcessor, assistantService, 0.45);
    }

    @Test
    void rejectsEmptyOrUnsupportedAudioByMagicBytes() {
        MockMultipartFile empty = new MockMultipartFile("audio", "empty.webm", "audio/webm", new byte[0]);
        MockMultipartFile fakeText = new MockMultipartFile("audio", "fake.webm", "audio/webm", "hello".getBytes());

        assertThatThrownBy(() -> audioValidationService.validateAndRead(empty))
                .isInstanceOf(InvalidVoiceInputException.class)
                .hasMessageContaining("empty");

        assertThatThrownBy(() -> audioValidationService.validateAndRead(fakeText))
                .isInstanceOf(InvalidVoiceInputException.class)
                .hasMessageContaining("Unsupported audio");
    }

    @Test
    void rejectsEmptyTranscriptAndInvalidNumericalValues() {
        assertThatThrownBy(() -> transcriptProcessor.process("   ", "dairy-1"))
                .isInstanceOf(InvalidVoiceInputException.class)
                .hasMessageContaining("empty");

        assertThatThrownBy(() -> transcriptProcessor.process("Farmer 105, -5 litres, FAT 4.2", "dairy-1"))
                .isInstanceOf(InvalidVoiceInputException.class)
                .hasMessageContaining("Invalid milk quantity");

        assertThatThrownBy(() -> transcriptProcessor.process("Farmer 105, 12 litres, FAT 25.0", "dairy-1"))
                .isInstanceOf(InvalidVoiceInputException.class)
                .hasMessageContaining("Invalid FAT");
    }

    @Test
    void preservesOriginalTranscriptAndExactNumbersForWriteCommandAndRequiresConfirmation() throws Exception {
        when(backendClient.searchFarmers("dairy-1", "105", 1, 5))
                .thenReturn("{\"success\":true,\"data\":{\"items\":[{\"id\":\"f1\",\"code\":105,\"name\":\"Ramesh\"}]}}");

        MockMultipartFile audio = new MockMultipartFile("audio", "cmd.webm", "audio/webm", VALID_WEBM_BYTES);
        when(sttClient.transcribe(any(), anyString(), any(), any()))
                .thenReturn(new TranscriptionResult("Farmer 105, 12 litres, FAT 4.2, SNF 8.5.", "en", 0.92));

        VoiceAssistantResponse resp = voiceAssistantService
                .processVoice(audio, "en", "dairy-1", "user-1", "conv-1", false)
                .get();

        assertThat(resp.originalTranscript()).isEqualTo("Farmer 105, 12 litres, FAT 4.2, SNF 8.5.");
        assertThat(resp.confirmationRequired()).isTrue();
        assertThat(resp.status()).isEqualTo("CONFIRMATION_REQUIRED");
        assertThat(resp.validatedValues().get("farmerId")).isEqualTo("105");
        assertThat(resp.validatedValues().get("quantityLitres")).isEqualTo(new BigDecimal("12"));
        assertThat(resp.validatedValues().get("fat")).isEqualTo(new BigDecimal("4.2"));
        assertThat(resp.validatedValues().get("snf")).isEqualTo(new BigDecimal("8.5"));
        verify(assistantService, never()).chat(any());
    }

    @Test
    void detectsUnknownFarmerAndRequestsClarification() throws Exception {
        when(backendClient.searchFarmers("dairy-1", "999", 1, 5))
                .thenReturn("{\"success\":true,\"data\":{\"items\":[]}}");

        MockMultipartFile audio = new MockMultipartFile("audio", "cmd.webm", "audio/webm", VALID_WEBM_BYTES);
        when(sttClient.transcribe(any(), anyString(), any(), any()))
                .thenReturn(new TranscriptionResult("Show collection for farmer 999.", "en", 0.90));

        VoiceAssistantResponse resp = voiceAssistantService
                .processVoice(audio, "en", "dairy-1", "user-1", "conv-1", false)
                .get();

        assertThat(resp.clarificationRequired()).isTrue();
        assertThat(resp.status()).isEqualTo("UNKNOWN_FARMER");
        verify(assistantService, never()).chat(any());
    }

    @Test
    void delegatesMultilingualReadOnlyCommandToAssistantServiceWithConversationContext() throws Exception {
        MockMultipartFile audio = new MockMultipartFile("audio", "hi.webm", "audio/webm", VALID_WEBM_BYTES);
        when(sttClient.transcribe(any(), anyString(), any(), anyString()))
                .thenReturn(new TranscriptionResult("आज का दूध कलेक्शन दिखाओ।", "hi", 0.95));
        when(assistantService.chat(any(AssistantRequest.class)))
                .thenReturn(CompletableFuture.completedFuture(
                        AssistantResponse.completed("आज कुल 850 लीटर दूध संकलित हुआ।", "conv-77")
                ));

        VoiceAssistantResponse resp = voiceAssistantService
                .processVoice(audio, "hi", "dairy-1", "user-1", "conv-77", false)
                .get();

        assertThat(resp.originalTranscript()).isEqualTo("आज का दूध कलेक्शन दिखाओ।");
        assertThat(resp.detectedLanguage()).isEqualTo("hi");
        assertThat(resp.confirmationRequired()).isFalse();
        assertThat(resp.assistantResponse().conversationId()).isEqualTo("conv-77");
        verify(assistantService).chat(new AssistantRequest(
                "आज का दूध कलेक्शन दिखाओ।",
                "dairy-1",
                "conv-77",
                "user-1",
                VoiceOutputMode.TEXT_AND_VOICE,
                "hi",
                null
        ));
    }

    @Test
    void requestsConfirmationWhenTranscriptionConfidenceIsLow() throws Exception {
        MockMultipartFile audio = new MockMultipartFile("audio", "noisy.webm", "audio/webm", VALID_WEBM_BYTES);
        when(sttClient.transcribe(any(), anyString(), any(), any()))
                .thenReturn(new TranscriptionResult("Show today's milk collection", "en", 0.25));

        VoiceAssistantResponse resp = voiceAssistantService
                .processVoice(audio, "en", "dairy-1", "user-1", "conv-1", false)
                .get();

        assertThat(resp.confirmationRequired()).isTrue();
        assertThat(resp.status()).isEqualTo("LOW_CONFIDENCE_CONFIRMATION_REQUIRED");
        verify(assistantService, never()).chat(any());
    }
}

