package com.smartdairy.ai.usage;

import com.smartdairy.ai.entity.AiProviderUsageEntity;
import com.smartdairy.ai.repository.AiProviderUsageRepository;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.util.concurrent.TimeUnit;

/**
 * Records per-dairy provider usage (LLM, STT, TTS) and estimated costs.
 * Monitoring failures are logged and never fail assistant requests.
 */
@Service
public class ProviderUsageService {

    private static final Logger log = LoggerFactory.getLogger(ProviderUsageService.class);

    private final AiProviderUsageRepository repository;
    private final ProviderCostCalculator costCalculator;
    private final MeterRegistry meterRegistry;

    public ProviderUsageService(
            AiProviderUsageRepository repository,
            ProviderCostCalculator costCalculator,
            @Autowired(required = false) MeterRegistry meterRegistry) {
        this.repository = repository;
        this.costCalculator = costCalculator;
        this.meterRegistry = meterRegistry;
    }

    public void recordLlmUsage(
            String requestId,
            String dairyId,
            String provider,
            String model,
            int attemptNumber,
            boolean success,
            Long inputTokens,
            Long cachedInputTokens,
            Long outputTokens,
            long latencyMs) {
        try {
            String safeReqId = StringUtils.hasText(requestId) ? requestId : "unknown";
            String safeDairy = StringUtils.hasText(dairyId) ? dairyId : "default";
            if (repository.existsByRequestIdAndServiceTypeAndAttemptNumber(safeReqId, "LLM", attemptNumber)) {
                return;
            }
            boolean measured = inputTokens != null && outputTokens != null;
            ProviderCostCalculator.CostEstimate estimate = costCalculator.calculateLlmCost(
                    model, inputTokens, cachedInputTokens, outputTokens);

            AiProviderUsageEntity entity = new AiProviderUsageEntity();
            entity.setRequestId(safeReqId);
            entity.setDairyId(safeDairy);
            entity.setServiceType("LLM");
            entity.setProvider(provider != null ? provider : "openai-compatible");
            entity.setModel(model != null ? model : "unknown");
            entity.setAttemptNumber(attemptNumber);
            entity.setSuccess(success);
            entity.setUsageMeasured(measured);
            entity.setInputTokens(inputTokens);
            entity.setCachedInputTokens(cachedInputTokens);
            entity.setOutputTokens(outputTokens);
            entity.setLatencyMs(Math.max(0L, latencyMs));
            entity.setEstimatedCost(estimate.estimatedCost());
            entity.setCurrency(estimate.currency());
            entity.setPricingVersion(estimate.pricingVersion());
            repository.save(entity);

            recordMetrics("LLM", entity.getProvider(), entity.getModel(), success, latencyMs);
            if (meterRegistry != null && measured) {
                meterRegistry.counter("smartdairy.ai.provider.tokens", "kind", "input", "model", entity.getModel())
                        .increment(inputTokens);
                meterRegistry.counter("smartdairy.ai.provider.tokens", "kind", "output", "model", entity.getModel())
                        .increment(outputTokens);
            }
        } catch (Exception ex) {
            log.warn("Failed to record LLM usage for requestId={}: {}", requestId, ex.getMessage());
        }
    }

    public void recordSttUsage(
            String requestId,
            String dairyId,
            String provider,
            String model,
            int attemptNumber,
            boolean success,
            Double audioDurationSeconds,
            long latencyMs) {
        try {
            String safeReqId = StringUtils.hasText(requestId) ? requestId : "unknown";
            String safeDairy = StringUtils.hasText(dairyId) ? dairyId : "default";
            if (repository.existsByRequestIdAndServiceTypeAndAttemptNumber(safeReqId, "STT", attemptNumber)) {
                return;
            }
            boolean measured = audioDurationSeconds != null && audioDurationSeconds >= 0;
            ProviderCostCalculator.CostEstimate estimate = costCalculator.calculateSttCost(provider, audioDurationSeconds);

            AiProviderUsageEntity entity = new AiProviderUsageEntity();
            entity.setRequestId(safeReqId);
            entity.setDairyId(safeDairy);
            entity.setServiceType("STT");
            entity.setProvider(provider != null ? provider : "groq-whisper");
            entity.setModel(model != null ? model : "whisper-large-v3-turbo");
            entity.setAttemptNumber(attemptNumber);
            entity.setSuccess(success);
            entity.setUsageMeasured(measured);
            entity.setAudioDurationSeconds(audioDurationSeconds);
            entity.setLatencyMs(Math.max(0L, latencyMs));
            entity.setEstimatedCost(estimate.estimatedCost());
            entity.setCurrency(estimate.currency());
            entity.setPricingVersion(estimate.pricingVersion());
            repository.save(entity);

            recordMetrics("STT", entity.getProvider(), entity.getModel(), success, latencyMs);
        } catch (Exception ex) {
            log.warn("Failed to record STT usage for requestId={}: {}", requestId, ex.getMessage());
        }
    }

    public void recordTtsUsage(
            String requestId,
            String dairyId,
            String provider,
            String model,
            int attemptNumber,
            boolean success,
            Integer characters,
            long latencyMs) {
        try {
            String safeReqId = StringUtils.hasText(requestId) ? requestId : "unknown";
            String safeDairy = StringUtils.hasText(dairyId) ? dairyId : "default";
            if (repository.existsByRequestIdAndServiceTypeAndAttemptNumber(safeReqId, "TTS", attemptNumber)) {
                return;
            }
            boolean measured = characters != null && characters >= 0;
            ProviderCostCalculator.CostEstimate estimate = costCalculator.calculateTtsCost(provider, characters);

            AiProviderUsageEntity entity = new AiProviderUsageEntity();
            entity.setRequestId(safeReqId);
            entity.setDairyId(safeDairy);
            entity.setServiceType("TTS");
            entity.setProvider(provider != null ? provider : "openai");
            entity.setModel(model != null ? model : "tts-1");
            entity.setAttemptNumber(attemptNumber);
            entity.setSuccess(success);
            entity.setUsageMeasured(measured);
            entity.setTtsCharacters(characters);
            entity.setLatencyMs(Math.max(0L, latencyMs));
            entity.setEstimatedCost(estimate.estimatedCost());
            entity.setCurrency(estimate.currency());
            entity.setPricingVersion(estimate.pricingVersion());
            repository.save(entity);

            recordMetrics("TTS", entity.getProvider(), entity.getModel(), success, latencyMs);
        } catch (Exception ex) {
            log.warn("Failed to record TTS usage for requestId={}: {}", requestId, ex.getMessage());
        }
    }

    private void recordMetrics(String serviceType, String provider, String model, boolean success, long latencyMs) {
        if (meterRegistry == null) {
            return;
        }
        String status = success ? "SUCCESS" : "FAILED";
        meterRegistry.counter("smartdairy.ai.provider.calls",
                "serviceType", serviceType,
                "provider", provider,
                "model", model,
                "status", status)
                .increment();
        meterRegistry.timer("smartdairy.ai.provider.latency",
                "serviceType", serviceType,
                "provider", provider)
                .record(Math.max(0L, latencyMs), TimeUnit.MILLISECONDS);
    }
}

