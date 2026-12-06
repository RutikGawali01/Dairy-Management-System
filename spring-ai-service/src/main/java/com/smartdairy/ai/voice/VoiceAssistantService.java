package com.smartdairy.ai.voice;

import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.service.AssistantService;
import com.smartdairy.ai.usage.ProviderUsageService;
import org.springframework.beans.factory.annotation.Autowired;
import com.smartdairy.ai.voice.dto.TranscriptionResult;
import com.smartdairy.ai.voice.dto.VoiceAssistantResponse;
import com.smartdairy.ai.voice.dto.VoiceOutputMode;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.util.concurrent.CompletableFuture;

/**
 * Orchestrates audio validation, Speech-to-Text transcription, transcript normalization/safety,
 * and delegation to the existing {@link AssistantService}.
 */
@Service
public class VoiceAssistantService {

    private static final Logger log = LoggerFactory.getLogger(VoiceAssistantService.class);

    private final AudioValidationService audioValidationService;
    private final SpeechToTextClient speechToTextClient;
    private final TranscriptProcessor transcriptProcessor;
    private final AssistantService assistantService;
    private final double minConfidence;
    private ProviderUsageService providerUsageService;

    @Autowired(required = false)
    public void setProviderUsageService(ProviderUsageService providerUsageService) {
        this.providerUsageService = providerUsageService;
    }

    public VoiceAssistantService(
            AudioValidationService audioValidationService,
            SpeechToTextClient speechToTextClient,
            TranscriptProcessor transcriptProcessor,
            AssistantService assistantService,
            @Value("${smartdairy.stt.min-confidence:0.45}") double minConfidence) {
        this.audioValidationService = audioValidationService;
        this.speechToTextClient = speechToTextClient;
        this.transcriptProcessor = transcriptProcessor;
        this.assistantService = assistantService;
        this.minConfidence = minConfidence;
    }

    public CompletableFuture<VoiceAssistantResponse> processVoice(
            MultipartFile audioFile,
            String languageHint,
            String dairyId,
            String userId,
            String conversationId,
            boolean confirmed) {

        long voiceStartNs = System.nanoTime();
        String requestId = TenantContext.getRequestId();
        byte[] audioBytes = audioValidationService.validateAndRead(audioFile);
        String filename = audioValidationService.resolveSafeFilename(audioFile);

        long sttStartNs = System.nanoTime();
        TranscriptionResult transcription = speechToTextClient.transcribe(
                audioBytes,
                filename,
                audioFile.getContentType(),
                languageHint
        );
        long sttMs = (System.nanoTime() - sttStartNs) / 1_000_000L;
        if (providerUsageService != null) {
            providerUsageService.recordSttUsage(
                    requestId, dairyId, "groq", "whisper-large-v3-turbo", 1, true, null, sttMs);
        }

        TranscriptProcessor.ProcessedTranscript processed =
                transcriptProcessor.process(transcription.text(), dairyId);

        boolean lowConfidence = transcription.confidence() != null && transcription.confidence() < minConfidence;

        if (processed.clarificationRequired()) {
            return CompletableFuture.completedFuture(new VoiceAssistantResponse(
                    processed.originalTranscript(),
                    processed.normalizedInterpretation(),
                    transcription.language(),
                    transcription.confidence(),
                    false,
                    true,
                    processed.clarificationReason() != null
                            ? processed.clarificationReason()
                            : "CLARIFICATION_REQUIRED",
                    processed.validatedValues(),
                    null
            ));
        }

        if ((processed.writeOperation() || lowConfidence) && !confirmed) {
            return CompletableFuture.completedFuture(new VoiceAssistantResponse(
                    processed.originalTranscript(),
                    processed.normalizedInterpretation(),
                    transcription.language(),
                    transcription.confidence(),
                    true,
                    false,
                    lowConfidence ? "LOW_CONFIDENCE_CONFIRMATION_REQUIRED" : "CONFIRMATION_REQUIRED",
                    processed.validatedValues(),
                    null
            ));
        }

        String resolvedSpeechLanguage = SpeechService.resolveSpokenLanguage(
                transcription.language(),
                StringUtils.hasText(languageHint) ? languageHint : processed.originalTranscript()
        );

        AssistantRequest chatRequest = new AssistantRequest(
                processed.originalTranscript(),
                dairyId,
                conversationId,
                userId,
                VoiceOutputMode.TEXT_AND_VOICE,
                resolvedSpeechLanguage,
                null
        );

        return assistantService.chat(chatRequest)
                .thenApply((AssistantResponse resp) -> {
                    long totalVoiceMs = (System.nanoTime() - voiceStartNs) / 1_000_000L;
                    log.info("voice_assistant_latency_breakdown requestId={} tenantId={} sttMs={} totalVoiceAssistantMs={}",
                            requestId, dairyId, sttMs, totalVoiceMs);
                    return new VoiceAssistantResponse(
                            processed.originalTranscript(),
                            processed.normalizedInterpretation(),
                            transcription.language(),
                            transcription.confidence(),
                            false,
                            false,
                            resp.status(),
                            processed.validatedValues(),
                            resp
                    );
                });
    }
}

