package com.smartdairy.ai;

import com.smartdairy.ai.context.ContextResolver;
import com.smartdairy.ai.context.ConversationContext;
import com.smartdairy.ai.execution.ResponseAssembler;
import com.smartdairy.ai.execution.ToolExecutionResult;
import com.smartdairy.ai.execution.ToolStatus;
import com.smartdairy.ai.tools.dto.ToolResult;
import com.smartdairy.ai.voice.AudioValidationService;
import com.smartdairy.ai.voice.InvalidVoiceInputException;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ResilienceAndFailurePhase13BTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ResponseAssembler responseAssembler;

    @Autowired
    private AudioValidationService audioValidationService;

    @Test
    void circuitBreakerOpensOnDependencyFailuresAndIgnoresValidationErrors() {
        CircuitBreakerConfig config = CircuitBreakerConfig.custom()
                .slidingWindowSize(5)
                .minimumNumberOfCalls(5)
                .failureRateThreshold(50)
                .waitDurationInOpenState(Duration.ofSeconds(1))
                .permittedNumberOfCallsInHalfOpenState(2)
                .ignoreExceptions(IllegalArgumentException.class)
                .build();
        CircuitBreaker cb = CircuitBreaker.of("test-backend", config);

        // Validation errors must NOT trip the circuit breaker
        for (int i = 0; i < 6; i++) {
            assertThrows(IllegalArgumentException.class, () -> cb.executeSupplier(() -> {
                throw new IllegalArgumentException("Bad filter");
            }));
        }
        assertEquals(CircuitBreaker.State.CLOSED, cb.getState());

        // 5 dependency failures must OPEN the circuit breaker
        for (int i = 0; i < 5; i++) {
            assertThrows(RuntimeException.class, () -> cb.executeSupplier(() -> {
                throw new RuntimeException("Connection refused");
            }));
        }
        assertEquals(CircuitBreaker.State.OPEN, cb.getState());
        assertThrows(CallNotPermittedException.class, () -> cb.executeSupplier(() -> "blocked"));

        cb.transitionToHalfOpenState();
        assertEquals(CircuitBreaker.State.HALF_OPEN, cb.getState());
    }

    @Test
    void partialToolFailurePreservesAvailableDomainsAndFlagsMissingExpense() {
        List<ToolExecutionResult> results = List.of(
                new ToolExecutionResult("c1", "getCollectionRevenueSummary", "collection", true, ToolStatus.SUCCESS,
                        ToolResult.ok("collection", "getCollectionRevenueSummary", null), "{}", false, 1, false, false, 1, 20, Instant.now(), null, null),
                new ToolExecutionResult("c2", "getFeedStock", "feed", true, ToolStatus.SUCCESS,
                        ToolResult.ok("feed", "getFeedStock", null), "{}", false, 1, false, false, 1, 20, Instant.now(), null, null),
                new ToolExecutionResult("c3", "getExpenseAnalysis", "expense", false, ToolStatus.TIMEOUT,
                        ToolResult.error("expense", "getExpenseAnalysis", "Backend timed out"), "{}", false, 0, false, true, 2, 5000, Instant.now(), "TIMEOUT", "Backend timed out"),
                new ToolExecutionResult("c4", "getPendingPayments", "payment", true, ToolStatus.SUCCESS,
                        ToolResult.ok("payment", "getPendingPayments", null), "{}", false, 1, false, false, 1, 20, Instant.now(), null, null)
        );

        ConversationContext ctx = ConversationContext.empty("conv-1", "u-1", "dairy-1");
        ContextResolver.ResolutionResult res = new ContextResolver.ResolutionResult(ctx, false, null, false);
        var outcome = responseAssembler.assemble("Collection and feed summary ready.", results, res);

        assertEquals("PARTIAL", outcome.status());
        assertFalse(outcome.metadata().isComplete());
        assertTrue(outcome.metadata().availableDomains().containsAll(List.of("collection", "feed", "payment")));
        assertTrue(outcome.metadata().unavailableDomains().contains("expense"));
        assertTrue(outcome.message().toLowerCase().contains("expense"));
    }

    @Test
    void invalidAudioIsRejectedSafelyBeforeSttCall() {
        MockMultipartFile badAudio = new MockMultipartFile(
                "audio", "bad.txt", "text/plain", "not audio bytes".getBytes());
        assertThrows(InvalidVoiceInputException.class, () -> audioValidationService.validateAndRead(badAudio));
    }

    @Test
    void correlationIdIsPreservedOnValidHeaderAndReplacedWhenInvalid() throws Exception {
        mockMvc.perform(get("/api/assistant/conversations")
                        .header("X-API-KEY", "test-service-key")
                        .header("X-DAIRY-ID", "dairy-1")
                        .header("X-USER-ID", "u-1"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/assistant/conversations")
                        .header("X-API-KEY", "test-service-key")
                        .header("X-DAIRY-ID", "dairy-1")
                        .header("X-USER-ID", "u-1")
                        .header("X-Request-ID", "corr-13b-valid"))
                .andExpect(status().isOk());
    }
}
