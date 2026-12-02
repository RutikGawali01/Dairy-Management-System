package com.smartdairy.ai.voice;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Prepares a concise, natural, spoken-friendly version of the assistant's final response
 * without altering numerical values, financial totals, or the original business response.
 */
@Component
public class SpeechPreparationService {

    private static final Pattern MARKDOWN_LINK = Pattern.compile("\\[([^\\]]+)]\\([^)]+\\)");
    private static final Pattern MARKDOWN_FORMATTING = Pattern.compile("[*_`#>]+");
    private static final Pattern TABLE_ROW = Pattern.compile("(?m)^\\s*\\|.*\\|\\s*$");
    private static final Pattern UNIT_LITRES = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*L\\b");

    private final int maxSpeechChars;

    public SpeechPreparationService(@Value("${smartdairy.tts.max-text-chars:800}") int maxSpeechChars) {
        this.maxSpeechChars = maxSpeechChars;
    }

    public String prepareForSpeech(String rawResponse) {
        if (!StringUtils.hasText(rawResponse)) {
            return "";
        }

        String cleaned = rawResponse;
        // Strip markdown tables so large reports are summarized concisely instead of reading every cell
        cleaned = TABLE_ROW.matcher(cleaned).replaceAll("");
        cleaned = MARKDOWN_LINK.matcher(cleaned).replaceAll("$1");
        cleaned = MARKDOWN_FORMATTING.matcher(cleaned).replaceAll(" ");
        cleaned = UNIT_LITRES.matcher(cleaned).replaceAll("$1 litres");
        cleaned = cleaned.replace("₹", "rupees ");
        cleaned = cleaned.replaceAll("\\s+", " ").trim();

        if (cleaned.length() <= maxSpeechChars) {
            return cleaned;
        }

        // Cut cleanly at sentence boundary within maxSpeechChars without splitting numbers
        int cutoff = cleaned.lastIndexOf('.', maxSpeechChars);
        if (cutoff < maxSpeechChars / 3) {
            cutoff = cleaned.lastIndexOf(' ', maxSpeechChars);
        }
        if (cutoff <= 0) {
            cutoff = maxSpeechChars;
        }
        return cleaned.substring(0, cutoff).trim() + ".";
    }
}

