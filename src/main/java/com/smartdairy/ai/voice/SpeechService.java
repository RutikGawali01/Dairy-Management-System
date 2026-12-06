package com.smartdairy.ai.voice;

import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.exception.ResourceNotFoundException;
import com.smartdairy.ai.usage.ProviderUsageService;
import com.smartdairy.ai.voice.dto.SpeechResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.Set;
import java.util.concurrent.Semaphore;

/**
 * Orchestrates speech preparation, language/voice validation, concurrency limits,
 * short-lived user-scoped caching, and TTS provider invocation.
 */
@Service
public class SpeechService {

    private static final Logger log = LoggerFactory.getLogger(SpeechService.class);

    private static final Set<String> SUPPORTED_LANGUAGES = Set.of("en", "hi", "mr", "auto");
    private static final Set<String> SUPPORTED_VOICES = Set.of(
            "default", "alloy", "echo", "fable", "onyx", "nova", "shimmer"
    );

    private final TextToSpeechClient ttsClient;
    private final SpeechPreparationService preparationService;
    private final AudioCacheService audioCacheService;
    private final String defaultVoice;
    private final int maxInputChars;
    private final int maxAudioBytes;
    private final Semaphore concurrencyLimiter;
    private ProviderUsageService providerUsageService;

    @Autowired(required = false)
    public void setProviderUsageService(ProviderUsageService providerUsageService) {
        this.providerUsageService = providerUsageService;
    }

    public SpeechService(
            TextToSpeechClient ttsClient,
            SpeechPreparationService preparationService,
            AudioCacheService audioCacheService,
            @Value("${smartdairy.tts.default-voice:alloy}") String defaultVoice,
            @Value("${smartdairy.tts.max-input-chars:4000}") int maxInputChars,
            @Value("${smartdairy.tts.max-audio-bytes:5242880}") int maxAudioBytes,
            @Value("${smartdairy.tts.max-concurrent:4}") int maxConcurrent) {
        this.ttsClient = ttsClient;
        this.preparationService = preparationService;
        this.audioCacheService = audioCacheService;
        this.defaultVoice = defaultVoice;
        this.maxInputChars = maxInputChars;
        this.maxAudioBytes = maxAudioBytes;
        this.concurrencyLimiter = new Semaphore(Math.max(1, maxConcurrent));
    }

    public SpeechResponse generateSpeech(
            String rawText,
            String language,
            String voice,
            String dairyId,
            String userId) {
        return generateSpeech(rawText, language, voice, dairyId, userId, null);
    }

    public SpeechResponse generateSpeech(
            String rawText,
            String language,
            String voice,
            String dairyId,
            String userId,
            String userQuery) {
        if (!StringUtils.hasText(rawText)) {
            throw new InvalidVoiceInputException("Speech text must not be empty");
        }
        if (rawText.length() > maxInputChars) {
            throw new InvalidVoiceInputException("Speech text exceeds maximum allowed length of " + maxInputChars);
        }

        String resolvedLang = resolveSpokenLanguage(language, rawText);
        String resolvedVoice = resolveVoice(voice);
        String spokenText = preparationService.prepareForSpeech(rawText, resolvedLang, userQuery);
        if (!StringUtils.hasText(spokenText)) {
            throw new InvalidVoiceInputException("No speakable text available after formatting");
        }

        AudioCacheService.CachedAudio cached = audioCacheService.findByKey(
                dairyId, userId, resolvedLang, resolvedVoice, spokenText
        );
        if (cached != null) {
            return SpeechResponse.ok(
                    "/api/assistant/speech/audio/" + cached.audioId(),
                    cached.format(),
                    cached.language(),
                    resolvedVoice,
                    spokenText
            );
        }

        if (!concurrencyLimiter.tryAcquire()) {
            throw new AiServiceException("Speech generation is busy. Please try again shortly.");
        }
        try {
            long ttsStartNs = System.nanoTime();
            byte[] audioBytes = ttsClient.synthesize(spokenText, resolvedLang, resolvedVoice);
            long ttsMs = (System.nanoTime() - ttsStartNs) / 1_000_000L;
            if (providerUsageService != null) {
                providerUsageService.recordTtsUsage(
                        TenantContext.getRequestId(), dairyId, "tts", resolvedVoice, 1,
                        audioBytes != null && audioBytes.length > 0, spokenText.length(), ttsMs);
            }
            if (audioBytes == null || audioBytes.length == 0 || audioBytes.length > maxAudioBytes) {
                throw new AiServiceException("Generated audio failed size/format validation");
            }

            AudioCacheService.CachedAudio stored = audioCacheService.put(
                    dairyId, userId, resolvedLang, resolvedVoice, spokenText, audioBytes, "mp3"
            );
            return SpeechResponse.ok(
                    "/api/assistant/speech/audio/" + stored.audioId(),
                    stored.format(),
                    stored.language(),
                    resolvedVoice,
                    spokenText
            );
        } finally {
            concurrencyLimiter.release();
        }
    }

    /**
     * Non-throwing wrapper used by AssistantService so TTS failures never fail the AI text response.
     */
    public SpeechResponse tryGenerateForAssistant(
            String rawText,
            String language,
            String voice,
            String dairyId,
            String userId) {
        return tryGenerateForAssistant(rawText, language, voice, dairyId, userId, null);
    }

    public SpeechResponse tryGenerateForAssistant(
            String rawText,
            String language,
            String voice,
            String dairyId,
            String userId,
            String userQuery) {
        try {
            return generateSpeech(rawText, language, voice, dairyId, userId, userQuery);
        } catch (AiServiceException | InvalidVoiceInputException ex) {
            log.warn("Non-blocking TTS failure for dairy '{}': {}", dairyId, ex.getMessage());
            return SpeechResponse.failed(resolveLanguageSafe(language), ex.getMessage());
        } catch (Exception ex) {
            log.warn("Non-blocking TTS failure for dairy '{}': {}", dairyId, ex.getClass().getSimpleName());
            return SpeechResponse.failed(resolveLanguageSafe(language), "Voice playback is temporarily unavailable.");
        }
    }

    public AudioCacheService.CachedAudio getAuthorizedAudio(String audioId, String dairyId, String userId) {
        AudioCacheService.CachedAudio entry = audioCacheService.getOwned(audioId, dairyId, userId);
        if (entry == null) {
            throw new ResourceNotFoundException("Audio clip not found or expired");
        }
        return entry;
    }

    public static String resolveSpokenLanguage(String language, String sampleText) {
        if (!StringUtils.hasText(language)) {
            return inferLanguageFromText(sampleText, "en");
        }
        String normalized = language.trim().toLowerCase();
        if ("auto".equals(normalized)) {
            return inferLanguageFromText(sampleText, "en");
        }
        if ("mr".equals(normalized) || "mr-in".equals(normalized) || "marathi".equals(normalized)) {
            return "mr";
        }
        if ("hi".equals(normalized) || "hi-in".equals(normalized) || "hindi".equals(normalized)) {
            return "hi";
        }
        if ("en".equals(normalized) || "en-in".equals(normalized) || "english".equals(normalized)) {
            // If UI passed "en" by default but the actual response/transcript is in Devanagari, speak in Marathi/Hindi
            String inferred = inferLanguageFromText(sampleText, "en");
            return "en".equals(inferred) ? "en" : inferred;
        }
        throw new InvalidVoiceInputException("Unsupported language: " + language + ". Supported: en, hi, mr, auto");
    }

    private static String inferLanguageFromText(String text, String fallback) {
        if (!StringUtils.hasText(text)) {
            return fallback;
        }
        boolean hasDevanagari = text.chars().anyMatch(ch -> ch >= 0x0900 && ch <= 0x097F);
        if (!hasDevanagari) {
            return fallback;
        }
        // Marathi-specific character (ळ) or common Marathi words
        if (text.indexOf('\u0933') >= 0
                || text.contains("आहे")
                || text.contains("नाही")
                || text.contains("आजचे")
                || text.contains("दाखवा")
                || text.contains("संकलन")
                || text.contains("मला")
                || text.contains("तुमचे")
                || text.contains("रुपये")
                || text.contains("झाले")) {
            return "mr";
        }
        return "hi";
    }

    private String resolveLanguage(String language) {
        return resolveSpokenLanguage(language, null);
    }

    private String resolveLanguageSafe(String language) {
        try {
            return resolveLanguage(language);
        } catch (Exception ignored) {
            return "en";
        }
    }

    private String resolveVoice(String voice) {
        if (!StringUtils.hasText(voice) || "default".equalsIgnoreCase(voice.trim())) {
            return defaultVoice;
        }
        String normalized = voice.trim().toLowerCase();
        if (!SUPPORTED_VOICES.contains(normalized)) {
            throw new InvalidVoiceInputException("Unsupported voice: " + voice);
        }
        return normalized;
    }
}

