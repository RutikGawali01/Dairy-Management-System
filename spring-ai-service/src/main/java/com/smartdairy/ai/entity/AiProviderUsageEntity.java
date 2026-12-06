package com.smartdairy.ai.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Per-dairy provider usage and estimated cost record, deduplicated by
 * (requestId, serviceType, attemptNumber).
 */
@Entity
@Table(
        name = "ai_provider_usage",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_provider_usage_req_svc_att", columnNames = {"request_id", "service_type", "attempt_number"})
        },
        indexes = {
                @Index(name = "idx_provider_usage_dairy_created", columnList = "dairy_id,created_at"),
                @Index(name = "idx_provider_usage_request", columnList = "request_id")
        }
)
public class AiProviderUsageEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    @Column(length = 36)
    private String id;

    @Column(name = "request_id", nullable = false, length = 80)
    private String requestId;

    @Column(name = "dairy_id", nullable = false, length = 64)
    private String dairyId;

    @Column(name = "service_type", nullable = false, length = 16)
    private String serviceType; // LLM, STT, TTS

    @Column(nullable = false, length = 64)
    private String provider;

    @Column(nullable = false, length = 128)
    private String model;

    @Column(name = "attempt_number", nullable = false)
    private int attemptNumber;

    @Column(nullable = false)
    private boolean success;

    @Column(name = "usage_measured", nullable = false)
    private boolean usageMeasured;

    @Column(name = "input_tokens")
    private Long inputTokens;

    @Column(name = "cached_input_tokens")
    private Long cachedInputTokens;

    @Column(name = "output_tokens")
    private Long outputTokens;

    @Column(name = "audio_duration_seconds")
    private Double audioDurationSeconds;

    @Column(name = "tts_characters")
    private Integer ttsCharacters;

    @Column(name = "latency_ms", nullable = false)
    private long latencyMs;

    @Column(name = "estimated_cost", precision = 14, scale = 8)
    private BigDecimal estimatedCost;

    @Column(length = 12)
    private String currency;

    @Column(name = "pricing_version", length = 32)
    private String pricingVersion;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @PrePersist
    void onCreate() {
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public String getId() {
        return id;
    }

    public String getRequestId() {
        return requestId;
    }

    public void setRequestId(String requestId) {
        this.requestId = requestId;
    }

    public String getDairyId() {
        return dairyId;
    }

    public void setDairyId(String dairyId) {
        this.dairyId = dairyId;
    }

    public String getServiceType() {
        return serviceType;
    }

    public void setServiceType(String serviceType) {
        this.serviceType = serviceType;
    }

    public String getProvider() {
        return provider;
    }

    public void setProvider(String provider) {
        this.provider = provider;
    }

    public String getModel() {
        return model;
    }

    public void setModel(String model) {
        this.model = model;
    }

    public int getAttemptNumber() {
        return attemptNumber;
    }

    public void setAttemptNumber(int attemptNumber) {
        this.attemptNumber = attemptNumber;
    }

    public boolean isSuccess() {
        return success;
    }

    public void setSuccess(boolean success) {
        this.success = success;
    }

    public boolean isUsageMeasured() {
        return usageMeasured;
    }

    public void setUsageMeasured(boolean usageMeasured) {
        this.usageMeasured = usageMeasured;
    }

    public Long getInputTokens() {
        return inputTokens;
    }

    public void setInputTokens(Long inputTokens) {
        this.inputTokens = inputTokens;
    }

    public Long getCachedInputTokens() {
        return cachedInputTokens;
    }

    public void setCachedInputTokens(Long cachedInputTokens) {
        this.cachedInputTokens = cachedInputTokens;
    }

    public Long getOutputTokens() {
        return outputTokens;
    }

    public void setOutputTokens(Long outputTokens) {
        this.outputTokens = outputTokens;
    }

    public Double getAudioDurationSeconds() {
        return audioDurationSeconds;
    }

    public void setAudioDurationSeconds(Double audioDurationSeconds) {
        this.audioDurationSeconds = audioDurationSeconds;
    }

    public Integer getTtsCharacters() {
        return ttsCharacters;
    }

    public void setTtsCharacters(Integer ttsCharacters) {
        this.ttsCharacters = ttsCharacters;
    }

    public long getLatencyMs() {
        return latencyMs;
    }

    public void setLatencyMs(long latencyMs) {
        this.latencyMs = latencyMs;
    }

    public BigDecimal getEstimatedCost() {
        return estimatedCost;
    }

    public void setEstimatedCost(BigDecimal estimatedCost) {
        this.estimatedCost = estimatedCost;
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        this.currency = currency;
    }

    public String getPricingVersion() {
        return pricingVersion;
    }

    public void setPricingVersion(String pricingVersion) {
        this.pricingVersion = pricingVersion;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}

