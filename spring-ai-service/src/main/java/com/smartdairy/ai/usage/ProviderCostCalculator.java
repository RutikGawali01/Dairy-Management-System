package com.smartdairy.ai.usage;

import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Decimal-safe provider cost estimator using externally configured pricing.
 */
@Component
public class ProviderCostCalculator {

    private static final BigDecimal ONE_MILLION = new BigDecimal("1000000");
    private static final BigDecimal SIXTY = new BigDecimal("60");
    private static final int SCALE = 8;

    private final ProviderPricingProperties pricing;

    public ProviderCostCalculator(ProviderPricingProperties pricing) {
        this.pricing = pricing;
    }

    public CostEstimate calculateLlmCost(
            String modelKey,
            Long inputTokens,
            Long cachedInputTokens,
            Long outputTokens) {
        if (modelKey == null || inputTokens == null || outputTokens == null) {
            return CostEstimate.unknown(pricing.getCurrency(), pricing.getPricingVersion());
        }
        ProviderPricingProperties.LlmPricing rate = pricing.getLlm().get(modelKey);
        if (rate == null || rate.getInputPerMillion() == null || rate.getOutputPerMillion() == null) {
            return CostEstimate.unknown(pricing.getCurrency(), pricing.getPricingVersion());
        }

        long cached = cachedInputTokens != null ? Math.max(0L, Math.min(cachedInputTokens, inputTokens)) : 0L;
        long uncached = Math.max(0L, inputTokens - cached);

        BigDecimal inputCost = BigDecimal.valueOf(uncached)
                .divide(ONE_MILLION, 12, RoundingMode.HALF_UP)
                .multiply(rate.getInputPerMillion());

        BigDecimal cachedRate = rate.getCachedInputPerMillion() != null
                ? rate.getCachedInputPerMillion()
                : rate.getInputPerMillion();
        BigDecimal cachedCost = BigDecimal.valueOf(cached)
                .divide(ONE_MILLION, 12, RoundingMode.HALF_UP)
                .multiply(cachedRate);

        BigDecimal outputCost = BigDecimal.valueOf(Math.max(0L, outputTokens))
                .divide(ONE_MILLION, 12, RoundingMode.HALF_UP)
                .multiply(rate.getOutputPerMillion());

        BigDecimal total = inputCost.add(cachedCost).add(outputCost).setScale(SCALE, RoundingMode.HALF_UP);
        return new CostEstimate(total, pricing.getCurrency(), pricing.getPricingVersion(), true);
    }

    public CostEstimate calculateSttCost(String providerKey, Double audioDurationSeconds) {
        if (providerKey == null || audioDurationSeconds == null || audioDurationSeconds < 0) {
            return CostEstimate.unknown(pricing.getCurrency(), pricing.getPricingVersion());
        }
        ProviderPricingProperties.SttPricing rate = pricing.getStt().get(providerKey);
        if (rate == null || rate.getPerMinute() == null) {
            return CostEstimate.unknown(pricing.getCurrency(), pricing.getPricingVersion());
        }
        BigDecimal minutes = BigDecimal.valueOf(audioDurationSeconds).divide(SIXTY, 12, RoundingMode.HALF_UP);
        BigDecimal total = minutes.multiply(rate.getPerMinute()).setScale(SCALE, RoundingMode.HALF_UP);
        return new CostEstimate(total, pricing.getCurrency(), pricing.getPricingVersion(), true);
    }

    public CostEstimate calculateTtsCost(String providerKey, Integer characters) {
        if (providerKey == null || characters == null || characters < 0) {
            return CostEstimate.unknown(pricing.getCurrency(), pricing.getPricingVersion());
        }
        ProviderPricingProperties.TtsPricing rate = pricing.getTts().get(providerKey);
        if (rate == null || rate.getPerMillionChars() == null) {
            return CostEstimate.unknown(pricing.getCurrency(), pricing.getPricingVersion());
        }
        BigDecimal total = BigDecimal.valueOf(characters)
                .divide(ONE_MILLION, 12, RoundingMode.HALF_UP)
                .multiply(rate.getPerMillionChars())
                .setScale(SCALE, RoundingMode.HALF_UP);
        return new CostEstimate(total, pricing.getCurrency(), pricing.getPricingVersion(), true);
    }

    public record CostEstimate(
            BigDecimal estimatedCost,
            String currency,
            String pricingVersion,
            boolean costKnown
    ) {
        public static CostEstimate unknown(String currency, String pricingVersion) {
            return new CostEstimate(null, currency, pricingVersion, false);
        }
    }
}

