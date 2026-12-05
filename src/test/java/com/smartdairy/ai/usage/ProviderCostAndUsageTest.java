package com.smartdairy.ai.usage;

import com.smartdairy.ai.entity.AiProviderUsageEntity;
import com.smartdairy.ai.repository.AiProviderUsageRepository;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class ProviderCostAndUsageTest {

    @Test
    void decimalSafeCostCalculationHandlesCachedTokensSttAndTts() {
        ProviderPricingProperties props = new ProviderPricingProperties();
        props.setCurrency("USD");
        props.setPricingVersion("2026-12-v1");

        ProviderPricingProperties.LlmPricing llm = new ProviderPricingProperties.LlmPricing();
        llm.setInputPerMillion(new BigDecimal("0.15"));
        llm.setCachedInputPerMillion(new BigDecimal("0.075"));
        llm.setOutputPerMillion(new BigDecimal("0.60"));
        props.setLlm(Map.of("gpt-4o-mini", llm));

        ProviderPricingProperties.SttPricing stt = new ProviderPricingProperties.SttPricing();
        stt.setPerMinute(new BigDecimal("0.006"));
        props.setStt(Map.of("groq", stt));

        ProviderPricingProperties.TtsPricing tts = new ProviderPricingProperties.TtsPricing();
        tts.setPerMillionChars(new BigDecimal("15.00"));
        props.setTts(Map.of("openai", tts));

        ProviderCostCalculator calc = new ProviderCostCalculator(props);

        // 1000 input (400 cached, 600 uncached) + 500 output:
        // (600/1e6 * 0.15) + (400/1e6 * 0.075) + (500/1e6 * 0.60) = 0.00009 + 0.00003 + 0.0003 = 0.00042000
        var llmEst = calc.calculateLlmCost("gpt-4o-mini", 1000L, 400L, 500L);
        assertTrue(llmEst.costKnown());
        assertEquals(0, new BigDecimal("0.00042000").compareTo(llmEst.estimatedCost()));

        // 30s STT -> 0.5 min * 0.006 = 0.00300000
        var sttEst = calc.calculateSttCost("groq", 30.0);
        assertTrue(sttEst.costKnown());
        assertEquals(0, new BigDecimal("0.00300000").compareTo(sttEst.estimatedCost()));

        // 200 chars TTS -> 200/1e6 * 15 = 0.00300000
        var ttsEst = calc.calculateTtsCost("openai", 200);
        assertTrue(ttsEst.costKnown());
        assertEquals(0, new BigDecimal("0.00300000").compareTo(ttsEst.estimatedCost()));

        // Unknown model or missing usage -> costKnown=false, estimatedCost=null (not zero)
        var unknownModel = calc.calculateLlmCost("openrouter/free", 1000L, null, 200L);
        assertFalse(unknownModel.costKnown());
        assertNull(unknownModel.estimatedCost());

        var unknownUsage = calc.calculateLlmCost("gpt-4o-mini", null, null, null);
        assertFalse(unknownUsage.costKnown());
        assertNull(unknownUsage.estimatedCost());
    }

    @Test
    void usageServicePreventsDuplicatesPerAttemptAndSwallowsMonitoringFailures() {
        AiProviderUsageRepository repo = mock(AiProviderUsageRepository.class);
        ProviderPricingProperties props = new ProviderPricingProperties();
        ProviderCostCalculator calc = new ProviderCostCalculator(props);
        SimpleMeterRegistry registry = new SimpleMeterRegistry();
        ProviderUsageService service = new ProviderUsageService(repo, calc, registry);

        when(repo.existsByRequestIdAndServiceTypeAndAttemptNumber("req-1", "LLM", 1))
                .thenReturn(false)
                .thenReturn(true);

        service.recordLlmUsage("req-1", "dairy-1", "openrouter", "openrouter/free", 1, true, 500L, null, 100L, 420L);
        service.recordLlmUsage("req-1", "dairy-1", "openrouter", "openrouter/free", 1, true, 500L, null, 100L, 420L);

        verify(repo, times(1)).save(any(AiProviderUsageEntity.class));

        // Monitoring failure must not throw
        when(repo.existsByRequestIdAndServiceTypeAndAttemptNumber("req-2", "STT", 1))
                .thenThrow(new RuntimeException("DB unavailable"));
        assertDoesNotThrow(() -> service.recordSttUsage("req-2", "dairy-1", "groq", "whisper", 1, true, 5.0, 300L));
    }
}

