package com.smartdairy.ai.context;

import com.smartdairy.ai.context.ConversationContext.FarmerReference;
import com.smartdairy.ai.context.ConversationContext.SelectedPeriod;
import com.smartdairy.ai.context.ConversationContext.TemporalSemantics;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Resolves follow-up queries using strict precedence:
 * 1. Explicit references in current message
 * 2. Validated structured conversation context
 * 3. Safe defaults
 * 4. Clarification when materially ambiguous
 */
@Component
public class ContextResolver {

    private static final Pattern FARMER_CODE_PATTERN =
            Pattern.compile("(?i)(?:farmer(?:\\s+code)?|code|शेतकरी|किसान)\\s*[:#-]?\\s*(\\d{1,10})");
    private static final Pattern PRONOUN_OR_IMPLICIT_FARMER =
            Pattern.compile("(?i)\\b(he|him|his|she|her|hers|this farmer|that farmer)\\b|त्याचे|त्याचा|त्याची|त्यांना|उसका|उसकी|उसके");
    private static final Pattern AMBIGUOUS_DEBT_PATTERN =
            Pattern.compile("(?i)\\bhow much (?:does|do) (?:he|she|they|this farmer|that farmer) owe\\b");

    private final TemporalResolver temporalResolver;

    public ContextResolver(TemporalResolver temporalResolver) {
        this.temporalResolver = temporalResolver;
    }

    public ResolutionResult resolve(String userMessage, ConversationContext previous) {
        ConversationContext base = previous != null
                ? previous
                : ConversationContext.empty(null, null, null);
        String msg = userMessage != null ? userMessage.trim() : "";
        String lower = msg.toLowerCase(Locale.ROOT);

        // 1. Detect explicit topic / scope resets
        boolean clearFarmerScope = lower.contains("all farmers")
                || lower.contains("total dairy expenses")
                || lower.contains("business summary")
                || lower.contains("business overview")
                || lower.contains("feed stock")
                || lower.contains("feed inventory")
                || msg.contains("सर्व शेतकरी")
                || msg.contains("एकूण खर्च");

        // 2. Resolve farmer reference
        FarmerReference resolvedFarmer = null;
        Matcher codeMatcher = FARMER_CODE_PATTERN.matcher(msg);
        boolean explicitFarmerMention = codeMatcher.find();
        if (explicitFarmerMention) {
            String code = codeMatcher.group(1);
            if (base.farmerReference() != null && code.equals(base.farmerReference().farmerCode())) {
                resolvedFarmer = base.farmerReference();
            } else {
                resolvedFarmer = new FarmerReference(null, code, null);
            }
        } else if (!clearFarmerScope && (PRONOUN_OR_IMPLICIT_FARMER.matcher(msg).find() || isFollowUpPeriodOrMetricOnly(lower))) {
            resolvedFarmer = base.farmerReference();
        }

        // 3. Check clarification for missing farmer pronoun or materially ambiguous debt category
        if (PRONOUN_OR_IMPLICIT_FARMER.matcher(msg).find() && resolvedFarmer == null) {
            return ResolutionResult.clarify(
                    base,
                    "Which farmer are you referring to? Please provide the farmer code or name."
            );
        }
        if (AMBIGUOUS_DEBT_PATTERN.matcher(msg).find()
                && !lower.contains("advance")
                && !lower.contains("feed")
                && !lower.contains("payment")
                && !lower.contains("settlement")) {
            return ResolutionResult.clarify(
                    base,
                    "Do you want to check outstanding advances, pending feed credit, or pending milk settlement balance for this farmer?"
            );
        }

        // 4. Resolve metric & temporal semantics
        String resolvedMetric = resolveMetric(lower, msg, base.requestedMetric());
        TemporalSemantics metricSemantics = resolveMetricSemantics(resolvedMetric);

        // 5. Resolve period (explicit overrides previous; follow-up retains only when appropriate)
        SelectedPeriod explicitPeriod = temporalResolver.resolveExplicitPeriod(msg, metricSemantics);
        SelectedPeriod resolvedPeriod = explicitPeriod != null
                ? explicitPeriod
                : (isMetricContinuationWithPreviousPeriod(lower, resolvedMetric, base.requestedMetric()) ? base.selectedPeriod() : null);

        // If switching from an activity period to a current-balance metric without explicit historical date, do not inherit old period
        if (explicitPeriod == null && metricSemantics == TemporalSemantics.CURRENT_BALANCE) {
            resolvedPeriod = null;
        }

        boolean historicalBalanceUnavailable = metricSemantics == TemporalSemantics.CURRENT_BALANCE
                && resolvedPeriod != null
                && resolvedPeriod.temporalSemantics() == TemporalSemantics.POINT_IN_TIME_BALANCE;

        // 6. Resolve shift & milk type
        String resolvedShift = resolveShift(lower, base.shift(), clearFarmerScope);
        String resolvedMilkType = resolveMilkType(lower, base.milkType(), clearFarmerScope);

        ConversationContext resolved = new ConversationContext(
                base.conversationId(),
                base.authenticatedUserId(),
                base.dairyId(),
                resolvedFarmer,
                resolvedPeriod,
                resolvedMilkType,
                resolvedShift,
                resolvedMetric,
                resolvedMetric,
                metricSemantics,
                base.relevantFilters() != null ? base.relevantFilters() : Map.of(),
                base.contextVersion(),
                base.updatedAt()
        );

        return new ResolutionResult(resolved, false, null, historicalBalanceUnavailable);
    }

    private boolean isFollowUpPeriodOrMetricOnly(String lower) {
        return lower.startsWith("what about ")
                || lower.startsWith("how about ")
                || lower.startsWith("compare with ")
                || lower.contains("pending advance")
                || lower.contains("outstanding advance")
                || lower.contains("payment history");
    }

    private boolean isMetricContinuationWithPreviousPeriod(String lower, String resolvedMetric, String previousMetric) {
        if (lower.contains("instead") && (lower.contains("evening") || lower.contains("morning") || lower.contains("cow") || lower.contains("buffalo"))) {
            return true;
        }
        return StringUtils.hasText(resolvedMetric) && resolvedMetric.equals(previousMetric);
    }

    private String resolveMetric(String lower, String raw, String previousMetric) {
        if (lower.contains("advance")) return "OUTSTANDING_ADVANCES";
        if (lower.contains("pending payment") || lower.contains("unsettled")) return "PENDING_PAYMENTS";
        if (lower.contains("payment history")) return "PAYMENT_HISTORY";
        if (lower.contains("feed stock") || lower.contains("feed inventory")) return "FEED_STOCK";
        if (lower.contains("expense") || raw.contains("खर्च")) return "EXPENSES";
        if (lower.contains("profit") || lower.contains("overview") || lower.contains("business summary")) return "BUSINESS_OVERVIEW";
        if (lower.contains("ledger") || raw.contains("लेजर")) return "FARMER_LEDGER";
        if (lower.contains("collection") || lower.contains("milk") || raw.contains("दूध") || raw.contains("संकलन")) return "MILK_COLLECTION";
        return previousMetric != null ? previousMetric : "GENERAL";
    }

    private TemporalSemantics resolveMetricSemantics(String metric) {
        if ("OUTSTANDING_ADVANCES".equals(metric) || "PENDING_PAYMENTS".equals(metric) || "FEED_STOCK".equals(metric)) {
            return TemporalSemantics.CURRENT_BALANCE;
        }
        return TemporalSemantics.ACTIVITY_PERIOD;
    }

    private String resolveShift(String lower, String previousShift, boolean clearScope) {
        if (clearScope) return null;
        if (lower.contains("morning") || lower.contains("सकाळ")) return "MORNING";
        if (lower.contains("evening") || lower.contains("संध्याकाळ")) return "EVENING";
        if (lower.contains("night") || lower.contains("रात्री")) return "NIGHT";
        return previousShift;
    }

    private String resolveMilkType(String lower, String previousMilkType, boolean clearScope) {
        if (clearScope) return null;
        if (lower.contains("cow") || lower.contains("गाय") || lower.contains("गाई")) return "COW";
        if (lower.contains("buffalo") || lower.contains("म्हैस") || lower.contains("म्हशी")) return "BUFFALO";
        return previousMilkType;
    }

    public record ResolutionResult(
            ConversationContext context,
            boolean clarificationRequired,
            String clarificationMessage,
            boolean historicalBalanceRequested
    ) {
        public static ResolutionResult clarify(ConversationContext context, String message) {
            return new ResolutionResult(context, true, message, false);
        }
    }
}

