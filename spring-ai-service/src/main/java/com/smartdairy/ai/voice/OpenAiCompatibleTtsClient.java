package com.smartdairy.ai.voice;

import com.smartdairy.ai.exception.AiServiceException;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.Map;

/**
 * OpenAI-compatible Text-to-Speech client calling {@code POST /audio/speech}.
 * Configurable for OpenAI TTS ({@code tts-1} / {@code gpt-4o-mini-tts}), Groq TTS,
 * or any compatible TTS endpoint.
 */
@Component
@ConditionalOnProperty(name = "smartdairy.tts.provider", havingValue = "openai", matchIfMissing = true)
public class OpenAiCompatibleTtsClient implements TextToSpeechClient {

    private static final Logger log = LoggerFactory.getLogger(OpenAiCompatibleTtsClient.class);

    private final RestClient ttsRestClient;
    private final String apiKey;
    private final String model;

    public OpenAiCompatibleTtsClient(
            @Value("${smartdairy.tts.base-url:https://api.openai.com/v1}") String baseUrl,
            @Value("${smartdairy.tts.api-key:}") String apiKey,
            @Value("${smartdairy.tts.model:tts-1}") String model,
            @Value("${smartdairy.tts.timeout-seconds:15}") long timeoutSeconds) {
        this.apiKey = apiKey;
        this.model = model;

        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(timeoutSeconds));

        this.ttsRestClient = RestClient.builder()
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

        Map<String, Object> payload = Map.of(
                "model", model,
                "input", text,
                "voice", voice,
                "response_format", "mp3"
        );

        byte[] audio = ttsRestClient.post()
                .uri("/audio/speech")
                .header("Authorization", "Bearer " + apiKey)
                .contentType(MediaType.APPLICATION_JSON)
                .body(payload)
                .retrieve()
                .body(byte[].class);

        if (audio == null || audio.length == 0) {
            throw new AiServiceException("TTS provider returned an empty audio payload");
        }
        return audio;
    }

    @SuppressWarnings("unused")
    private byte[] fallbackSynthesize(String text, String language, String voice, Throwable throwable) {
        if (throwable instanceof AiServiceException ase) {
            throw ase;
        }
        log.warn("TTS provider call failed: {}", throwable.getMessage());
        throw new AiServiceException("Text-to-Speech service is temporarily unavailable.", throwable);
    }
}

