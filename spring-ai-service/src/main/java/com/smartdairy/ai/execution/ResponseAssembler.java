package com.smartdairy.ai.execution;

import com.fasterxml.jackson.databind.JsonNode;
import com.smartdairy.ai.context.ContextResolver;
import com.smartdairy.ai.context.ConversationContext;
import com.smartdairy.ai.dto.AssistantResponse.ResponseMetadata;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Tracks successful, failed, and skipped tool executions across a request,
 * computes completeness & response status (COMPLETED / PARTIAL / FAILED / CLARIFICATION_REQUIRED),
 * and provides a deterministic fallback summary if final LLM synthesis fails.
 */
@Component
public class ResponseAssembler {

    public AssembledOutcome assemble(
            String modelAnswer,
            List<ToolExecutionResult> allToolResults,
            ContextResolver.ResolutionResult resolution) {

        if (resolution != null && resolution.clarificationRequired()) {
            ResponseMetadata meta = new ResponseMetadata(
                    List.of(),
                    List.of(),
                    false,
                    Instant.now().toString(),
                    null
            );
            return new AssembledOutcome("CLARIFICATION_REQUIRED", resolution.clarificationMessage(), meta);
        }

        List<ToolExecutionResult> results = allToolResults != null ? allToolResults : List.of();
        Set<String> availableDomains = new LinkedHashSet<>();
        Set<String> unavailableDomains = new LinkedHashSet<>();
        List<ToolExecutionResult> successes = new ArrayList<>();
        List<ToolExecutionResult> failures = new ArrayList<>();
        boolean anyTruncated = false;

        for (ToolExecutionResult r : results) {
            String domain = StringUtils.hasText(r.domain()) ? r.domain() : r.toolName();
            if (r.success()) {
                successes.add(r);
                availableDomains.add(domain);
                if (r.truncated() || r.status() == ToolStatus.INCOMPLETE_DATA) {
                    anyTruncated = true;
                }
            } else {
                failures.add(r);
                unavailableDomains.add(domain);
            }
        }
        // If a domain succeeded on a retry/another tool, don't mark the whole domain unavailable
        unavailableDomains.removeAll(availableDomains);

        boolean isComplete = failures.isEmpty() && !anyTruncated;
        String status;
        if (!results.isEmpty() && successes.isEmpty()) {
            status = "FAILED";
        } else if (!failures.isEmpty() || anyTruncated) {
            status = "PARTIAL";
        } else {
            status = "COMPLETED";
        }

        String finalAnswer = StringUtils.hasText(modelAnswer)
                ? modelAnswer
                : buildDeterministicFallbackSummary(successes, failures, resolution);

        if ("PARTIAL".equals(status) && StringUtils.hasText(modelAnswer) && !unavailableDomains.isEmpty()) {
            String lower = modelAnswer.toLowerCase();
            boolean mentionsUnavailable = unavailableDomains.stream()
                    .anyMatch(d -> lower.contains(d.toLowerCase()))
                    || lower.contains("unavailable")
                    || lower.contains("could not")
                    || lower.contains("असफल")
                    || lower.contains("उपलब्ध नाही")
                    || lower.contains("उपलब्ध नहीं");
            if (!mentionsUnavailable) {
                finalAnswer = modelAnswer + "\n\nNote: Data from "
                        + String.join(", ", unavailableDomains)
                        + " could not be retrieved right now, so this summary is partial.";
            }
        }

        String periodLabel = resolution != null && resolution.context() != null && resolution.context().selectedPeriod() != null
                ? resolution.context().selectedPeriod().label()
                : null;

        ResponseMetadata metadata = new ResponseMetadata(
                List.copyOf(availableDomains),
                List.copyOf(unavailableDomains),
                isComplete,
                Instant.now().toString(),
                periodLabel
        );

        return new AssembledOutcome(status, finalAnswer, metadata);
    }

    public String buildDeterministicFallbackSummary(
            List<ToolExecutionResult> successes,
            List<ToolExecutionResult> failures,
            ContextResolver.ResolutionResult resolution) {
        if (successes.isEmpty() && failures.isEmpty()) {
            return "I could not generate a response right now. Please try again.";
        }
        StringBuilder sb = new StringBuilder();
        if (!successes.isEmpty()) {
            sb.append("Retrieved verified data for: ");
            List<String> parts = new ArrayList<>();
            for (ToolExecutionResult s : successes) {
                JsonNode data = s.payload() != null ? s.payload().data() : null;
                parts.add(s.domain() + (data != null ? " (" + summarizeNode(data) + ")" : ""));
            }
            sb.append(String.join("; ", parts)).append(".");
        }
        if (!failures.isEmpty()) {
            if (sb.length() > 0) sb.append(" ");
            List<String> failedDomains = failures.stream()
                    .map(f -> StringUtils.hasText(f.domain()) ? f.domain() : f.toolName())
                    .distinct()
                    .toList();
            sb.append("Unavailable right now: ").append(String.join(", ", failedDomains)).append(".");
        }
        if (resolution != null && resolution.historicalBalanceRequested()) {
            sb.append(" Historical point-in-time outstanding balance cannot be reconstructed without an authoritative historical ledger snapshot.");
        }
        return sb.toString();
    }

    public String formatContextForPrompt(ContextResolver.ResolutionResult resolution) {
        if (resolution == null || resolution.context() == null) {
            return "No active structured business context.";
        }
        ConversationContext ctx = resolution.context();
        StringBuilder sb = new StringBuilder();
        if (ctx.farmerReference() != null) {
            sb.append("Active Farmer: ");
            if (StringUtils.hasText(ctx.farmerReference().displayName())) {
                sb.append(ctx.farmerReference().displayName()).append(" ");
            }
            if (StringUtils.hasText(ctx.farmerReference().farmerCode())) {
                sb.append("(code ").append(ctx.farmerReference().farmerCode()).append(")");
            }
            if (StringUtils.hasText(ctx.farmerReference().farmerId())) {
                sb.append(" [id=").append(ctx.farmerReference().farmerId()).append("]");
            }
            sb.append(". ");
        }
        if (ctx.selectedPeriod() != null) {
            sb.append("Resolved Period: ").append(ctx.selectedPeriod().label())
                    .append(" (").append(ctx.selectedPeriod().startDate())
                    .append(" to ").append(ctx.selectedPeriod().endDate())
                    .append(", tz=").append(ctx.selectedPeriod().timezone())
                    .append(", semantics=").append(ctx.selectedPeriod().temporalSemantics()).append("). ");
        }
        if (StringUtils.hasText(ctx.shift())) {
            sb.append("Shift filter: ").append(ctx.shift()).append(". ");
        }
        if (StringUtils.hasText(ctx.milkType())) {
            sb.append("Milk type filter: ").append(ctx.milkType()).append(". ");
        }
        if (StringUtils.hasText(ctx.requestedMetric())) {
            sb.append("Requested metric: ").append(ctx.requestedMetric()).append(". ");
        }
        if (resolution.historicalBalanceRequested()) {
            sb.append("IMPORTANT: User asked for a historical point-in-time outstanding balance. "
                    + "If authoritative historical balance as of that date is not available from tools, explicitly state that historical outstanding balance is unavailable and NEVER substitute today's balance. ");
        }
        return sb.length() > 0 ? sb.toString().trim() : "No active structured business context.";
    }

    private String summarizeNode(JsonNode data) {
        if (data.has("farmers") && data.get("farmers").isArray()) {
            JsonNode farmers = data.get("farmers");
            int matching = data.has("datasetSummary") && data.get("datasetSummary").has("matchingFarmers")
                    ? data.get("datasetSummary").get("matchingFarmers").asInt(farmers.size())
                    : farmers.size();
            if (matching == 0 || farmers.isEmpty()) {
                return "0 matching farmers found";
            }
            List<String> lines = new ArrayList<>();
            int limit = Math.min(5, farmers.size());
            for (int i = 0; i < limit; i++) {
                JsonNode f = farmers.get(i);
                lines.add("Farmer " + f.path("farmerCode").asText() + " (" + f.path("farmerName").asText() + ")"
                        + ": milk=" + f.path("milkQuantity").asText("0") + " L"
                        + ", feedDue=₹" + f.path("feedOutstanding").asText("0.00")
                        + ", advanceDue=₹" + f.path("advanceOutstanding").asText("0.00")
                        + ", pendingPay=₹" + f.path("pendingPayment").asText("0.00"));
            }
            return matching + " matching farmer(s): " + String.join("; ", lines);
        }
        if (data.has("milkCollection") && data.has("currentBalances")) {
            JsonNode mc = data.get("milkCollection");
            JsonNode cb = data.get("currentBalances");
            return "milk=" + mc.path("totalLitres").asText("0") + " L (₹" + mc.path("totalProcurementAmount").asText("0")
                    + "), pendingPayments=₹" + cb.path("pendingFarmerPayments").asText("0")
                    + ", feedDue=₹" + cb.path("feedOutstanding").asText("0")
                    + ", advanceDue=₹" + cb.path("advanceOutstanding").asText("0");
        }
        if (data.has("comparisons")) {
            JsonNode ml = data.get("comparisons").path("milkLitres");
            return "milkLitres current=" + ml.path("current").asText("0")
                    + ", previous=" + ml.path("previous").asText("0")
                    + ", delta=" + ml.path("delta").asText("0");
        }
        if (data.has("farmer") && data.has("currentBalances")) {
            JsonNode f = data.get("farmer");
            JsonNode pay = data.get("currentBalances").path("payableByDairy");
            JsonNode rec = data.get("currentBalances").path("receivableFromFarmer");
            return "Farmer " + f.path("farmerCode").asText() + " (" + f.path("farmerName").asText() + ")"
                    + ": pendingPay=₹" + pay.path("pendingPaymentGross").asText("0")
                    + ", feedDue=₹" + rec.path("feedOutstanding").asText("0")
                    + ", advanceDue=₹" + rec.path("advanceOutstanding").asText("0");
        }
        if (data.has("totalLitres")) {
            return "totalLitres=" + data.get("totalLitres").asText();
        }
        if (data.has("totalPendingAmount")) {
            return "totalPendingAmount=" + data.get("totalPendingAmount").asText();
        }
        if (data.has("items") && data.get("items").isArray()) {
            return data.get("items").size() + " records";
        }
        return "verified";
    }

    public record AssembledOutcome(
            String status,
            String message,
            ResponseMetadata metadata
    ) {
    }
}

