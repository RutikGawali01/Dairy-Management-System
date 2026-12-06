package com.smartdairy.ai.context;

import java.time.Instant;
import java.util.Map;

/**
 * Lightweight, server-validated structured business conversation context.
 * Stores business references and filters only — never authoritative financial balances or credentials.
 */
public record ConversationContext(
        String conversationId,
        String authenticatedUserId,
        String dairyId,
        FarmerReference farmerReference,
        SelectedPeriod selectedPeriod,
        String milkType,
        String shift,
        String previousIntent,
        String requestedMetric,
        TemporalSemantics metricTemporalSemantics,
        Map<String, String> relevantFilters,
        long contextVersion,
        Instant updatedAt
) {
    public record FarmerReference(
            String farmerId,
            String farmerCode,
            String displayName
    ) {
    }

    public record SelectedPeriod(
            String startDate,
            String endDate,
            String asOfDate,
            String label,
            String timezone,
            TemporalSemantics temporalSemantics
    ) {
    }

    public enum TemporalSemantics {
        ACTIVITY_PERIOD,
        CURRENT_BALANCE,
        POINT_IN_TIME_BALANCE
    }

    public static ConversationContext empty(String conversationId, String userId, String dairyId) {
        return new ConversationContext(
                conversationId,
                userId,
                dairyId,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                Map.of(),
                0L,
                Instant.now()
        );
    }
}

