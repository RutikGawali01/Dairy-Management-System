package com.smartdairy.ai.client;

import io.github.resilience4j.circuitbreaker.annotation.CircuitBreaker;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriBuilder;

import java.net.URI;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Typed HTTP client for calling the Smart Dairy Node.js {@code /api/ai/*} integration endpoints
 * using short-lived signed internal service tokens.
 */
@Component
public class DairyBackendClient {

    private static final Logger log = LoggerFactory.getLogger(DairyBackendClient.class);
    private static final String DEFAULT_ROLE = "OPERATOR";
    private static final Pattern SAFE_ID_OR_CODE = Pattern.compile("^[a-zA-Z0-9_-]{1,64}$");

    private final RestClient restClient;
    private final InternalServiceTokenProvider tokenProvider;

    public DairyBackendClient(RestClient dairyBackendRestClient,
                              InternalServiceTokenProvider tokenProvider) {
        this.restClient = dairyBackendRestClient;
        this.tokenProvider = tokenProvider;
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackSummary")
    public String fetchFarmSummary(String adminId) {
        if (!StringUtils.hasText(adminId) || "default".equals(adminId) || !tokenProvider.isConfigured()) {
            return "Live farm metrics are not linked to a specific dairy tenant for this request.";
        }
        return getTodayCollection(adminId, 1, 5);
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackApiCall")
    public String getTodayCollection(String adminId, int page, int limit) {
        return executeGet(adminId, uri -> uri.path("/api/ai/collection/today")
                .queryParam("page", page)
                .queryParam("limit", limit)
                .build());
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackCollectionSummary")
    public String getCollectionSummary(String adminId, String startDate, String endDate, int page, int limit) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/collection/summary")
                    .queryParam("page", page)
                    .queryParam("limit", limit);
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackSearchFarmers")
    public String searchFarmers(String adminId, String query, int page, int limit) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/farmers/search")
                    .queryParam("page", page)
                    .queryParam("limit", limit);
            if (StringUtils.hasText(query)) builder.queryParam("q", query);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackFarmerLedger")
    public String getFarmerLedger(String adminId, String idOrCode, String startDate, String endDate) {
        if (!StringUtils.hasText(idOrCode) || !SAFE_ID_OR_CODE.matcher(idOrCode.trim()).matches()) {
            throw new IllegalArgumentException("Invalid farmer identifier format");
        }
        String safeId = idOrCode.trim();
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/farmers/{id}/ledger");
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            return builder.build(safeId);
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackApiCall")
    public String getFeedStock(String adminId, int page, int limit) {
        return executeGet(adminId, uri -> uri.path("/api/ai/feed/stock")
                .queryParam("page", page)
                .queryParam("limit", limit)
                .build());
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackExpenseSummary")
    public String getExpenseSummary(String adminId, String startDate, String endDate) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/expenses/summary");
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackDailyAnalytics")
    public String getDailyAnalytics(String adminId, String startDate, String endDate, int page, int limit) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/analytics/daily")
                    .queryParam("page", page)
                    .queryParam("limit", limit);
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "fallbackApiCall")
    public String getPendingPayments(String adminId, int page, int limit) {
        return executeGet(adminId, uri -> uri.path("/api/ai/payments/pending")
                .queryParam("page", page)
                .queryParam("limit", limit)
                .build());
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "backendFallback")
    public String getFarmerOutstandingSummary(
            String adminId,
            String farmerId,
            Integer farmerCode,
            String startDate,
            String endDate,
            Boolean hasMilkCollection,
            Boolean hasOutstandingFeed,
            Boolean hasOutstandingAdvance,
            Boolean hasPendingPayment,
            Boolean purchasedFeedOnCreditInPeriod,
            String milkType,
            String sortBy,
            String sortOrder,
            int page,
            int limit) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/analytics/farmer-outstanding-summary")
                    .queryParam("page", page)
                    .queryParam("limit", limit);
            if (StringUtils.hasText(farmerId)) builder.queryParam("farmerId", farmerId);
            if (farmerCode != null) builder.queryParam("farmerCode", farmerCode);
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            if (hasMilkCollection != null) builder.queryParam("hasMilkCollection", hasMilkCollection);
            if (hasOutstandingFeed != null) builder.queryParam("hasOutstandingFeed", hasOutstandingFeed);
            if (hasOutstandingAdvance != null) builder.queryParam("hasOutstandingAdvance", hasOutstandingAdvance);
            if (hasPendingPayment != null) builder.queryParam("hasPendingPayment", hasPendingPayment);
            if (purchasedFeedOnCreditInPeriod != null) {
                builder.queryParam("purchasedFeedOnCreditInPeriod", purchasedFeedOnCreditInPeriod);
            }
            if (StringUtils.hasText(milkType)) builder.queryParam("milkType", milkType);
            if (StringUtils.hasText(sortBy)) builder.queryParam("sortBy", sortBy);
            if (StringUtils.hasText(sortOrder)) builder.queryParam("sortOrder", sortOrder);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "backendFallback")
    public String getFarmerBusinessSummary(
            String adminId,
            String farmerId,
            Integer farmerCode,
            String startDate,
            String endDate) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/analytics/farmer-business-summary");
            if (StringUtils.hasText(farmerId)) builder.queryParam("farmerId", farmerId);
            if (farmerCode != null) builder.queryParam("farmerCode", farmerCode);
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "backendFallback")
    public String getBusinessOverview(String adminId, String startDate, String endDate) {
        return executeGet(adminId, uri -> {
            UriBuilder builder = uri.path("/api/ai/analytics/business-overview");
            if (StringUtils.hasText(startDate)) builder.queryParam("startDate", startDate);
            if (StringUtils.hasText(endDate)) builder.queryParam("endDate", endDate);
            return builder.build();
        });
    }

    @CircuitBreaker(name = "dairyBackend", fallbackMethod = "backendFallback")
    public String compareBusinessPeriods(
            String adminId,
            String currentStartDate,
            String currentEndDate,
            String previousStartDate,
            String previousEndDate) {
        return executeGet(adminId, uri -> uri.path("/api/ai/analytics/period-comparison")
                .queryParam("currentStartDate", currentStartDate)
                .queryParam("currentEndDate", currentEndDate)
                .queryParam("previousStartDate", previousStartDate)
                .queryParam("previousEndDate", previousEndDate)
                .build());
    }

    private String executeGet(String adminId, Function<UriBuilder, URI> uriFunction) {
        if (!tokenProvider.isConfigured()) {
            return "{\"error\":\"AI_INTERNAL_TOKEN_SECRET is not configured\"}";
        }
        String effectiveRole = StringUtils.hasText(TenantContext.getRole()) ? TenantContext.getRole() : DEFAULT_ROLE;
        String token = tokenProvider.createToken(adminId, effectiveRole);
        var requestSpec = restClient.get()
                .uri(uriFunction)
                .header("X-AI-Service-Token", token);
        String requestId = TenantContext.getRequestId();
        if (StringUtils.hasText(requestId)) {
            requestSpec = requestSpec.header("X-Request-ID", requestId);
        }
        String body = requestSpec
                .retrieve()
                .body(String.class);
        return body != null ? body : "{}";
    }

    @SuppressWarnings("unused")
    private String fallbackSummary(String adminId, Throwable throwable) {
        log.warn("Dairy backend unavailable for tenant '{}': {}", adminId, throwable.getMessage());
        return "Live farm metrics are currently unavailable.";
    }

    @SuppressWarnings("unused")
    private String fallbackApiCall(String adminId, int page, int limit, Throwable throwable) {
        log.warn("Dairy backend call failed for tenant '{}': {}", adminId, throwable.getMessage());
        return "{\"error\":\"Dairy backend is temporarily unavailable\"}";
    }

    @SuppressWarnings("unused")
    private String fallbackCollectionSummary(String adminId, String startDate, String endDate, int page, int limit, Throwable throwable) {
        return fallbackApiCall(adminId, page, limit, throwable);
    }

    @SuppressWarnings("unused")
    private String fallbackSearchFarmers(String adminId, String query, int page, int limit, Throwable throwable) {
        return fallbackApiCall(adminId, page, limit, throwable);
    }

    @SuppressWarnings("unused")
    private String fallbackFarmerLedger(String adminId, String idOrCode, String startDate, String endDate, Throwable throwable) {
        log.warn("Farmer ledger call failed for tenant '{}': {}", adminId, throwable.getMessage());
        return "{\"error\":\"Dairy backend is temporarily unavailable\"}";
    }

    @SuppressWarnings("unused")
    private String fallbackExpenseSummary(String adminId, String startDate, String endDate, Throwable throwable) {
        log.warn("Expense summary call failed for tenant '{}': {}", adminId, throwable.getMessage());
        return "{\"error\":\"Dairy backend is temporarily unavailable\"}";
    }

    @SuppressWarnings("unused")
    private String fallbackDailyAnalytics(String adminId, String startDate, String endDate, int page, int limit, Throwable throwable) {
        return fallbackApiCall(adminId, page, limit, throwable);
    }

    @SuppressWarnings("unused")
    private String backendFallback(String adminId, String startDate, String endDate, Throwable throwable) {
        log.warn("Dairy backend analytics call failed for tenant '{}': {}", adminId, throwable.getMessage());
        return "{\"error\":\"Dairy backend is temporarily unavailable\"}";
    }

    @SuppressWarnings("unused")
    private String backendFallback(String adminId, String a, Integer b, String c, String d, Throwable throwable) {
        log.warn("Dairy backend farmer summary failed for tenant '{}': {}", adminId, throwable.getMessage());
        return "{\"error\":\"Dairy backend is temporarily unavailable\"}";
    }

    @SuppressWarnings("unused")
    private String backendFallback(String adminId, String a, String b, String c, String d, Throwable throwable) {
        log.warn("Dairy backend period comparison failed for tenant '{}': {}", adminId, throwable.getMessage());
        return "{\"error\":\"Dairy backend is temporarily unavailable\"}";
    }

    @SuppressWarnings("unused")
    private String backendFallback(
            String adminId, String farmerId, Integer farmerCode, String startDate, String endDate,
            Boolean hasMilkCollection, Boolean hasOutstandingFeed, Boolean hasOutstandingAdvance,
            Boolean hasPendingPayment, Boolean purchasedFeedOnCreditInPeriod, String milkType,
            String sortBy, String sortOrder, int page, int limit, Throwable throwable) {
        return fallbackApiCall(adminId, page, limit, throwable);
    }
}
