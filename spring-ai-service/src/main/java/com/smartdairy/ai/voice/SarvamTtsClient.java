package com.smartdairy.ai.voice;

import com.smartdairy.ai.exception.AiServiceException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;

/**
 * Sarvam AI Text-to-Speech client calling {@code POST /text-to-speech} (Bulbul v3).
 * Supports Indian languages including English ({@code en-IN}), Hindi ({@code hi-IN}),
 * and Marathi ({@code mr-IN}), returning decoded MP3 audio bytes.
 */
@Component
@ConditionalOnProperty(name = "smartdairy.tts.provider", havingValue = "sarvam")
public class SarvamTtsClient implements TextToSpeechClient {

    private static final Logger log = LoggerFactory.getLogger(SarvamTtsClient.class);

    private static final Map<String, String> LANGUAGE_CODE_MAP = Map.of(
            "en", "en-IN",
            "hi", "hi-IN",
            "mr", "mr-IN"
    );

    private static final Map<String, String> VOICE_SPEAKER_MAP = Map.of(
            "echo", "amit",
            "fable", "rahul",
            "onyx", "rohan",
            "nova", "ritu",
            "shimmer", "priya"
    );

    private final RestClient ttsRestClient;
    private final String apiKey;
    private final String model;
    private final String defaultSpeaker;

    @Autowired
    public SarvamTtsClient(
            @Value("${smartdairy.tts.sarvam.base-url:https://api.sarvam.ai}") String baseUrl,
            @Value("${smartdairy.tts.api-key:}") String apiKey,
            @Value("${smartdairy.tts.sarvam.model:bulbul:v3}") String model,
            @Value("${smartdairy.tts.sarvam.default-speaker:shubh}") String defaultSpeaker,
            @Value("${smartdairy.tts.timeout-seconds:15}") long timeoutSeconds) {
        this(buildRestClient(baseUrl, timeoutSeconds), apiKey, model, defaultSpeaker);
    }

    SarvamTtsClient(RestClient ttsRestClient, String apiKey, String model, String defaultSpeaker) {
        this.ttsRestClient = ttsRestClient;
        this.apiKey = apiKey;
        this.model = model;
        this.defaultSpeaker = StringUtils.hasText(defaultSpeaker) ? defaultSpeaker.trim().toLowerCase() : "shubh";
    }

    private static RestClient buildRestClient(String baseUrl, long timeoutSeconds) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(timeoutSeconds));
        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }

    @Override
    @CircuitBreaker(name = "ttsProvider", fallbackMethod = "fallbackSynthesize")
    public byte[] synthesize(String text, String language, String voice) {
        if (!StringUtils.hasText(apiKey)) {
            throw new AiServiceException("Text-to-Speech provider API key (TTS_API_KEY) is not configured");
        }

        String targetLanguageCode = resolveTargetLanguageCode(language);
        String speaker = resolveSpeaker(voice);

        Map<String, Object> payload = Map.of(
                "text", text,
                "target_language_code", targetLanguageCode,
                "model", model,
                "speaker", speaker,
                "output_audio_codec", "mp3",
                "pace", 1.0
        );

        SarvamTtsResponse response = ttsRestClient.post()
                .uri("/text-to-speech")
                .header("api-subscription-key", apiKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .body(SarvamTtsResponse.class);

        if (response == null || response.audios() == null || response.audios().isEmpty()
                || !StringUtils.hasText(response.audios().get(0))) {
            throw new AiServiceException("Sarvam TTS provider returned an empty audio payload");
        }

        byte[] audio = Base64.getDecoder().decode(response.audios().get(0));
        if (audio.length == 0) {
            throw new AiServiceException("Sarvam TTS provider returned an empty audio payload");
        }
        return audio;
    }

    String resolveTargetLanguageCode(String language) {
        if (!StringUtils.hasText(language)) {
            return "en-IN";
        }
        return LANGUAGE_CODE_MAP.getOrDefault(language.trim().toLowerCase(), "en-IN");
    }

    String resolveSpeaker(String voice) {
        if (!StringUtils.hasText(voice)) {
            return defaultSpeaker;
        }
        String normalized = voice.trim().toLowerCase();
        if ("default".equals(normalized) || "alloy".equals(normalized)) {
            return defaultSpeaker;
        }
        return VOICE_SPEAKER_MAP.getOrDefault(normalized, normalized);
    }

    @SuppressWarnings("unused")
    private byte[] fallbackSynthesize(String text, String language, String voice, Throwable throwable) {
        if (throwable instanceof AiServiceException ase) {
            throw ase;
        }
        log.warn("Sarvam TTS provider call failed: {}", throwable.getMessage());
        throw new AiServiceException("Text-to-Speech service is temporarily unavailable.", throwable);
    }

    record SarvamTtsResponse(String request_id, List<String> audios) {
    }
}

