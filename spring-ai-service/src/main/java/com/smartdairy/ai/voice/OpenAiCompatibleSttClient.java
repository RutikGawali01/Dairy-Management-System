package com.smartdairy.ai.voice;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.exception.AiServiceException;
import com.smartdairy.ai.voice.dto.TranscriptionResult;
import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.MediaType;
import org.springframework.http.client.MultipartBodyBuilder;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.Set;

/**
 * OpenAI-compatible Whisper Speech-to-Text client (supports Groq Whisper, OpenAI Whisper,
 * or any compatible {@code /audio/transcriptions} endpoint).
 */
@Component
public class OpenAiCompatibleSttClient implements SpeechToTextClient {

    private static final Logger log = LoggerFactory.getLogger(OpenAiCompatibleSttClient.class);
    private static final Set<String> EXPLICIT_LANGUAGES = Set.of("en", "hi", "mr");

    private static final String DEFAULT_MIXED_PROMPT =
            "Smart Dairy Assistant. Mixed Marathi, Hindi, and English dairy terms: "
                    + "milk collection, cow, buffalo, fat, SNF, rate, litre, farmer, ledger, payment, feed stock, "
                    + "दूध संकलन, गाय, म्हैस, शेतकरी, पेमेंट, आजचे, दाखवा, किती, दूध कलेक्शन, किसान, बकाया.";

    private final RestClient sttRestClient;
    private final ObjectMapper objectMapper;
    private final String apiKey;
    private final String model;
    private final String prompt;

    public OpenAiCompatibleSttClient(
            ObjectMapper objectMapper,
            @Value("${smartdairy.stt.base-url:https://api.groq.com/openai/v1}") String baseUrl,
            @Value("${smartdairy.stt.api-key:}") String apiKey,
            @Value("${smartdairy.stt.model:whisper-large-v3-turbo}") String model,
            @Value("${smartdairy.stt.prompt:}") String prompt) {
        this.objectMapper = objectMapper;
        this.apiKey = apiKey;
        this.model = model;
        this.prompt = StringUtils.hasText(prompt) ? prompt : DEFAULT_MIXED_PROMPT;

        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(25));

        this.sttRestClient = RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }

    @Override
    @CircuitBreaker(name = "sttProvider", fallbackMethod = "fallbackTranscribe")
    public TranscriptionResult transcribe(
            byte[] audioBytes,
            String filename,
            String contentType,
            String languageHint) {
        if (!StringUtils.hasText(apiKey)) {
            throw new AiServiceException("Speech-to-Text provider API key (STT_API_KEY) is not configured");
        }

        MultipartBodyBuilder bodyBuilder = new MultipartBodyBuilder();
        ByteArrayResource resource = new ByteArrayResource(audioBytes) {
            @Override
            public String getFilename() {
                return filename;
            }
        };

        MediaType fileMediaType = MediaType.APPLICATION_OCTET_STREAM;
        if (StringUtils.hasText(contentType)) {
            try {
                fileMediaType = MediaType.parseMediaType(contentType);
            } catch (Exception ignored) {
                fileMediaType = MediaType.APPLICATION_OCTET_STREAM;
            }
        }

        bodyBuilder.part("file", resource).contentType(fileMediaType);
        bodyBuilder.part("model", model);
        bodyBuilder.part("response_format", "verbose_json");
        if (StringUtils.hasText(prompt)) {
            bodyBuilder.part("prompt", prompt);
        }

        if (StringUtils.hasText(languageHint) && EXPLICIT_LANGUAGES.contains(languageHint.trim().toLowerCase())) {
            bodyBuilder.part("language", languageHint.trim().toLowerCase());
        }

        String rawResponse = sttRestClient.post()
                .uri("/audio/transcriptions")
                .header("Authorization", "Bearer " + apiKey)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(bodyBuilder.build())
                .retrieve()
                .body(String.class);

        return parseResponse(rawResponse, languageHint);
    }

    private TranscriptionResult parseResponse(String rawResponse, String fallbackLanguage) {
        try {
            JsonNode root = objectMapper.readTree(rawResponse);
            String text = root.path("text").asText("").trim();
            String language = root.has("language") && !root.get("language").isNull()
                    ? root.get("language").asText()
                    : (StringUtils.hasText(fallbackLanguage) ? fallbackLanguage : "auto");

            Double confidence = null;
            JsonNode segments = root.path("segments");
            if (segments.isArray() && !segments.isEmpty()) {
                double sumLogProb = 0.0;
                int count = 0;
                for (JsonNode seg : segments) {
                    if (seg.has("avg_logprob")) {
                        sumLogProb += seg.get("avg_logprob").asDouble();
                        count++;
                    }
                }
                if (count > 0) {
                    double avgLogProb = sumLogProb / count;
                    // Map logprob (-2..0) roughly into [0, 1]
                    confidence = Math.max(0.0, Math.min(1.0, Math.exp(avgLogProb)));
                }
            }

            return new TranscriptionResult(text, language, confidence);
        } catch (Exception ex) {
            throw new AiServiceException("Failed to parse Speech-to-Text provider response", ex);
        }
    }

    @SuppressWarnings("unused")
    private TranscriptionResult fallbackTranscribe(
            byte[] audioBytes,
            String filename,
            String contentType,
            String languageHint,
            Throwable throwable) {
        if (throwable instanceof AiServiceException ase) {
            throw ase;
        }
        log.error("STT provider call failed: {}", throwable.getMessage());
        throw new AiServiceException("Speech transcription service is temporarily unavailable.", throwable);
    }
}

