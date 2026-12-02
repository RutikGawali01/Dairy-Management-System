package com.smartdairy.ai.client;

import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

/**
 * HTTP client for fetching live operational context from the Smart Dairy backend service.
 */
@Component
public class DairyBackendClient {

    private static final Logger log = LoggerFactory.getLogger(DairyBackendClient.class);

    private final RestClient restClient;

    public DairyBackendClient(RestClient dairyBackendRestClient) {
        this.restClient = dairyBackendRestClient;
    }

    /**
     * Fetches a concise operational summary for the given tenant, falling back gracefully
     * if the backend is unreachable or the circuit is open.
     */
    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackSummary")
    public String fetchFarmSummary(String tenantId) {
        String response = restClient.get()
                .uri("/api/internal/tenants/{tenantId}/summary", tenantId)
                .retrieve()
                .body(String.class);

        return response != null && !response.isBlank()
                ? response
                : "No live farm summary available.";
    }

    @SuppressWarnings("unused")
    private String fallbackSummary(String tenantId, Throwable throwable) {
        log.warn("Dairy backend unavailable for tenant '{}': {}", tenantId, throwable.getMessage());
        return "Live farm metrics are currently unavailable.";
    }
}

