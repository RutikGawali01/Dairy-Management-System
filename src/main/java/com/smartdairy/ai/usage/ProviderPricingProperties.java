package com.smartdairy.ai.usage;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.Map;

/**
 * Externally configurable provider pricing rates for estimated cost monitoring.
 * These are estimation rates only and never represent confirmed provider invoices.
 */
@ConfigurationProperties(prefix = "smartdairy.pricing")
public class ProviderPricingProperties {

    private String pricingVersion = "2026-12-v1";
    private String currency = "USD";
    private Map<String, LlmPricing> llm = new HashMap<>();
    private Map<String, SttPricing> stt = new HashMap<>();
    private Map<String, TtsPricing> tts = new HashMap<>();

    public String getPricingVersion() {
        return pricingVersion;
    }

    public void setPricingVersion(String pricingVersion) {
        if (pricingVersion != null && !pricingVersion.isBlank()) {
            this.pricingVersion = pricingVersion;
        }
    }

    public String getCurrency() {
        return currency;
    }

    public void setCurrency(String currency) {
        if (currency != null && !currency.isBlank()) {
            this.currency = currency;
        }
    }

    public Map<String, LlmPricing> getLlm() {
        return llm;
    }

    public void setLlm(Map<String, LlmPricing> llm) {
        this.llm = llm != null ? llm : new HashMap<>();
    }

    public Map<String, SttPricing> getStt() {
        return stt;
    }

    public void setStt(Map<String, SttPricing> stt) {
        this.stt = stt != null ? stt : new HashMap<>();
    }

    public Map<String, TtsPricing> getTts() {
        return tts;
    }

    public void setTts(Map<String, TtsPricing> tts) {
        this.tts = tts != null ? tts : new HashMap<>();
    }

    public static class LlmPricing {
        private BigDecimal inputPerMillion;
        private BigDecimal cachedInputPerMillion;
        private BigDecimal outputPerMillion;

        public BigDecimal getInputPerMillion() {
            return inputPerMillion;
        }

        public void setInputPerMillion(BigDecimal inputPerMillion) {
            this.inputPerMillion = inputPerMillion;
        }

        public BigDecimal getCachedInputPerMillion() {
            return cachedInputPerMillion;
        }

        public void setCachedInputPerMillion(BigDecimal cachedInputPerMillion) {
            this.cachedInputPerMillion = cachedInputPerMillion;
        }

        public BigDecimal getOutputPerMillion() {
            return outputPerMillion;
        }

        public void setOutputPerMillion(BigDecimal outputPerMillion) {
            this.outputPerMillion = outputPerMillion;
        }
    }

    public static class SttPricing {
        private BigDecimal perMinute;

        public BigDecimal getPerMinute() {
            return perMinute;
        }

        public void setPerMinute(BigDecimal perMinute) {
            this.perMinute = perMinute;
        }
    }

    public static class TtsPricing {
        private BigDecimal perMillionChars;

        public BigDecimal getPerMillionChars() {
            return perMillionChars;
        }

        public void setPerMillionChars(BigDecimal perMillionChars) {
            this.perMillionChars = perMillionChars;
        }
    }
}

