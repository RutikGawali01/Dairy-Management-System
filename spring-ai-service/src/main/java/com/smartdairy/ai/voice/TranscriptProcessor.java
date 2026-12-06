package com.smartdairy.ai.voice;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.DairyBackendClient;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Normalizes voice transcripts, extracts and validates numerical business values
 * without silently modifying them, resolves farmers against the backend, and classifies
 * read-only vs. business-changing commands.
 */
@Component
public class TranscriptProcessor {

    private static final Pattern FARMER_PATTERN = Pattern.compile(
            "(?i)(?:farmer|kisan|shetkari|किसान|शेतकरी)\\s*(?:id|no|number|code|#)?\\s*[:#-]?\\s*(-?\\d+)"
    );
    private static final Pattern QUANTITY_PATTERN = Pattern.compile(
            "(?i)(-?\\d+(?:\\.\\d+)?)\\s*(?:litres?|liters?|ltrs?|l\\b|लीटर|लिटर)"
    );
    private static final Pattern FAT_PATTERN = Pattern.compile(
            "(?i)(?:fat|फैट|फॅट)\\s*[:=-]?\\s*(-?\\d+(?:\\.\\d+)?)"
    );
    private static final Pattern SNF_PATTERN = Pattern.compile(
            "(?i)(?:snf|एसएनएफ)\\s*[:=-]?\\s*(-?\\d+(?:\\.\\d+)?)"
    );
    private static final Pattern AMOUNT_PATTERN = Pattern.compile(
            "(?i)(?:rs\\.?|inr|₹|rupees?)\\s*(-?\\d+(?:\\.\\d+)?)|(-?\\d+(?:\\.\\d+)?)\\s*(?:rs\\.?|rupees?|रुपये)"
    );

    private static final List<String> WRITE_KEYWORDS = List.of(
            "add ", "record ", "create ", "save ", "insert ", "update ", "delete ",
            "remove ", "reverse ", "pay ", "settle ", "sell ", "collect ",
            "diya", "dila", "jama", "जोड़", "नोंद", "जमा", "पेमेंट करा"
    );

    private final DairyBackendClient backendClient;
    private final ObjectMapper objectMapper;

    public TranscriptProcessor(DairyBackendClient backendClient, ObjectMapper objectMapper) {
        this.backendClient = backendClient;
        this.objectMapper = objectMapper;
    }

    public ProcessedTranscript process(String originalTranscript, String dairyId) {
        if (!StringUtils.hasText(originalTranscript)) {
            throw new InvalidVoiceInputException("Transcription is empty. Please speak clearly and try again.");
        }

        String trimmed = originalTranscript.trim();
        Map<String, Object> values = new LinkedHashMap<>();

        String farmerId = extractFarmerId(trimmed);
        if (farmerId != null) {
            values.put("farmerId", farmerId);
        }

        BigDecimal quantity = extractDecimal(QUANTITY_PATTERN, trimmed);
        if (quantity != null) {
            if (quantity.compareTo(BigDecimal.ZERO) <= 0 || quantity.compareTo(new BigDecimal("5000")) > 0) {
                throw new InvalidVoiceInputException("Invalid milk quantity: " + quantity + " litres");
            }
            values.put("quantityLitres", quantity);
        }

        BigDecimal fat = extractDecimal(FAT_PATTERN, trimmed);
        if (fat != null) {
            if (fat.compareTo(BigDecimal.ZERO) <= 0 || fat.compareTo(new BigDecimal("15")) > 0) {
                throw new InvalidVoiceInputException("Invalid FAT value: " + fat + " (must be between 0 and 15)");
            }
            values.put("fat", fat);
        }

        BigDecimal snf = extractDecimal(SNF_PATTERN, trimmed);
        if (snf != null) {
            if (snf.compareTo(BigDecimal.ZERO) <= 0 || snf.compareTo(new BigDecimal("15")) > 0) {
                throw new InvalidVoiceInputException("Invalid SNF value: " + snf + " (must be between 0 and 15)");
            }
            values.put("snf", snf);
        }

        BigDecimal amount = extractAmount(trimmed);
        if (amount != null) {
            if (amount.compareTo(BigDecimal.ZERO) <= 0) {
                throw new InvalidVoiceInputException("Invalid amount: " + amount);
            }
            values.put("amount", amount);
        }

        boolean writeOperation = isWriteOperation(trimmed, values);
        values.put("commandCategory", writeOperation ? "WRITE" : "READ");

        FarmerResolution farmerResolution = resolveFarmer(dairyId, farmerId);
        if (farmerResolution.resolvedName() != null) {
            values.put("farmerName", farmerResolution.resolvedName());
        }

        String normalized = buildNormalizedInterpretation(trimmed, writeOperation, values);

        return new ProcessedTranscript(
                trimmed,
                normalized,
                writeOperation,
                farmerResolution.clarificationRequired(),
                farmerResolution.clarificationReason(),
                values
        );
    }

    private FarmerResolution resolveFarmer(String dairyId, String farmerId) {
        if (!StringUtils.hasText(farmerId) || !StringUtils.hasText(dairyId) || "default".equals(dairyId)) {
            return new FarmerResolution(false, null, null);
        }
        try {
            String raw = backendClient.searchFarmers(dairyId, farmerId, 1, 5);
            JsonNode root = objectMapper.readTree(raw);
            if (root.has("error")) {
                return new FarmerResolution(false, null, null);
            }
            JsonNode items = root.path("data").path("items");
            if (!items.isArray()) {
                return new FarmerResolution(false, null, null);
            }
            if (items.isEmpty()) {
                return new FarmerResolution(true, "UNKNOWN_FARMER", null);
            }
            if (items.size() > 1) {
                // Check for exact code match
                for (JsonNode item : items) {
                    if (farmerId.equals(item.path("code").asText())) {
                        return new FarmerResolution(false, null, item.path("name").asText(null));
                    }
                }
                return new FarmerResolution(true, "CLARIFICATION_REQUIRED", null);
            }
            return new FarmerResolution(false, null, items.get(0).path("name").asText(null));
        } catch (Exception ignored) {
            return new FarmerResolution(false, null, null);
        }
    }

    private static String extractFarmerId(String text) {
        Matcher m = FARMER_PATTERN.matcher(text);
        if (!m.find()) {
            return null;
        }
        String raw = m.group(1);
        if (raw.startsWith("-")) {
            throw new InvalidVoiceInputException("Invalid farmer ID: " + raw);
        }
        return raw;
    }

    private static BigDecimal extractDecimal(Pattern pattern, String text) {
        Matcher m = pattern.matcher(text);
        if (!m.find()) {
            return null;
        }
        return new BigDecimal(m.group(1));
    }

    private static BigDecimal extractAmount(String text) {
        Matcher m = AMOUNT_PATTERN.matcher(text);
        if (!m.find()) {
            return null;
        }
        String val = m.group(1) != null ? m.group(1) : m.group(2);
        return val != null ? new BigDecimal(val) : null;
    }

    private static boolean isWriteOperation(String text, Map<String, Object> values) {
        String lower = text.toLowerCase();
        for (String kw : WRITE_KEYWORDS) {
            if (lower.contains(kw)) {
                return true;
            }
        }
        // Recording milk with quantity + fat/snf is treated as a write intent requiring confirmation
        return values.containsKey("farmerId")
                && values.containsKey("quantityLitres")
                && (values.containsKey("fat") || values.containsKey("snf"));
    }

    private static String buildNormalizedInterpretation(
            String original,
            boolean writeOperation,
            Map<String, Object> values) {
        if (!writeOperation) {
            return original;
        }
        StringBuilder sb = new StringBuilder("Proposed action");
        if (values.containsKey("farmerId")) {
            sb.append(" for Farmer ").append(values.get("farmerId"));
        }
        if (values.containsKey("quantityLitres")) {
            sb.append(", Quantity: ").append(values.get("quantityLitres")).append(" L");
        }
        if (values.containsKey("fat")) {
            sb.append(", FAT: ").append(values.get("fat"));
        }
        if (values.containsKey("snf")) {
            sb.append(", SNF: ").append(values.get("snf"));
        }
        if (values.containsKey("amount")) {
            sb.append(", Amount: ").append(values.get("amount"));
        }
        sb.append(" — Original: \"").append(original).append("\"");
        return sb.toString();
    }

    public record ProcessedTranscript(
            String originalTranscript,
            String normalizedInterpretation,
            boolean writeOperation,
            boolean clarificationRequired,
            String clarificationReason,
            Map<String, Object> validatedValues
    ) {
    }

    private record FarmerResolution(
            boolean clarificationRequired,
            String clarificationReason,
            String resolvedName
    ) {
    }
}

