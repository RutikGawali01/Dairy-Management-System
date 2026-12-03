package com.smartdairy.ai.voice;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;

/**
 * Hybrid speech preparation service:
 * 1. For structured responses (tables, lists, or long reports), uses the LLM to rewrite
 *    the text into a natural, human-like spoken summary in the target language (en/hi/mr).
 * 2. Falls back to localized rule-based table-to-sentence conversion and markdown/emoji
 *    cleanup if the LLM is unavailable or for short plain-text responses.
 */
@Component
public class SpeechPreparationService {

    private static final Logger log = LoggerFactory.getLogger(SpeechPreparationService.class);

    private static final Pattern MARKDOWN_LINK = Pattern.compile("\\[([^\\]]+)]\\([^)]+\\)");
    private static final Pattern MARKDOWN_FORMATTING = Pattern.compile("[*_`#>]+");
    private static final Pattern BULLET_PREFIX = Pattern.compile("(?m)^\\s*(?:[-*•]|\\d+\\.)\\s+");
    private static final Pattern TABLE_SEPARATOR_ROW = Pattern.compile("^\\s*\\|?(?:\\s*:?-{2,}:?\\s*\\|)+\\s*:?-{2,}:?\\s*\\|?\\s*$");
    private static final Pattern UNIT_LITRES = Pattern.compile("(\\d+(?:\\.\\d+)?)\\s*L\\b");
    private static final Pattern EMOJI_OR_SYMBOL = Pattern.compile("[\\x{1F300}-\\x{1FAFF}\\x{2600}-\\x{27BF}]");
    private static final Pattern DEVANAGARI = Pattern.compile("[\\u0900-\\u097F]");
    private static final Pattern STRUCTURED_CONTENT = Pattern.compile("(?m)(^\\s*\\|.*\\|\\s*$|^\\s*(?:[-*•]|\\d+\\.)\\s+)");
    private static final int REWRITE_CHAR_THRESHOLD = 180;

    private final int maxSpeechChars;
    private final ChatClient chatClient;

    public SpeechPreparationService(int maxSpeechChars) {
        this(maxSpeechChars, null);
    }

    @Autowired
    public SpeechPreparationService(
            @Value("${smartdairy.tts.max-text-chars:800}") int maxSpeechChars,
            ObjectProvider<ChatClient> chatClientProvider) {
        this.maxSpeechChars = maxSpeechChars;
        this.chatClient = chatClientProvider != null ? chatClientProvider.getIfAvailable() : null;
    }

    public String prepareForSpeech(String rawResponse) {
        return prepareForSpeech(rawResponse, "en", null);
    }

    public String prepareForSpeech(String rawResponse, String language) {
        return prepareForSpeech(rawResponse, language, null);
    }

    public String prepareForSpeech(String rawResponse, String language, String userQuery) {
        if (!StringUtils.hasText(rawResponse)) {
            return "";
        }

        String resolvedLang = normalizeLanguage(language);

        if (chatClient != null && needsConversationalRewrite(rawResponse, userQuery)) {
            try {
                String rewritten = rewriteWithLlm(rawResponse, resolvedLang, userQuery);
                if (StringUtils.hasText(rewritten)) {
                    return cleanupAndTruncate(rewritten, resolvedLang, false);
                }
            } catch (Exception ex) {
                log.warn("Spoken-summary LLM rewrite failed, using rule-based fallback: {}", ex.getMessage());
            }
        }

        return cleanupAndTruncate(rawResponse, resolvedLang, true);
    }

    boolean needsConversationalRewrite(String rawResponse) {
        return needsConversationalRewrite(rawResponse, null);
    }

    boolean needsConversationalRewrite(String rawResponse, String userQuery) {
        if (rawResponse.length() > REWRITE_CHAR_THRESHOLD
                || STRUCTURED_CONTENT.matcher(rawResponse).find()) {
            return true;
        }
        return StringUtils.hasText(userQuery) && (rawResponse.contains("\n") || rawResponse.length() > 100);
    }

    private String rewriteWithLlm(String rawResponse, String language, String userQuery) {
        String languageInstruction = switch (language) {
            case "hi" -> "Hindi (हिन्दी in Devanagari script)";
            case "mr" -> "Marathi (मराठी in Devanagari script)";
            default -> "English";
        };

        String systemPrompt = """
                You are a friendly dairy assistant speaking aloud to a dairy owner.
                Rewrite the provided assistant response into 1 to 4 natural, conversational sentences in %s.
                Rules:
                - Sound like a helpful human speaking directly to the owner.
                - Speak ONLY what is required to directly answer the owner's question. Focus on the specific metric, farmer, or summary the owner asked for rather than reading unrelated details.
                - Preserve all relevant numbers, totals, counts, dates, farmer names/IDs, litres, and rupee amounts accurately. Do NOT invent any numbers.
                - Always respond strictly in %s — NEVER translate Marathi or Hindi into English.
                - Never read markdown table headers, pipe symbols, bullet numbers, or emojis.
                - Write units naturally for speech (e.g. litres/rupees in English, लीटर/रुपये in Hindi or Marathi).
                - Output ONLY the plain spoken text.
                """.formatted(languageInstruction, languageInstruction);

        String userPayload = StringUtils.hasText(userQuery)
                ? "Owner's Question: " + userQuery.trim() + "\n\nAssistant Response:\n" + rawResponse
                : rawResponse;

        return chatClient.prompt()
                .system(systemPrompt)
                .user(userPayload)
                .call()
                .content();
    }

    private String cleanupAndTruncate(String text, String language, boolean convertTables) {
        String cleaned = convertTables ? convertMarkdownTablesToSentences(text) : text;
        cleaned = MARKDOWN_LINK.matcher(cleaned).replaceAll("$1");
        cleaned = BULLET_PREFIX.matcher(cleaned).replaceAll("");
        cleaned = MARKDOWN_FORMATTING.matcher(cleaned).replaceAll(" ");
        cleaned = EMOJI_OR_SYMBOL.matcher(cleaned).replaceAll("");

        boolean indic = ("hi".equals(language) || "mr".equals(language)) && DEVANAGARI.matcher(cleaned).find();
        cleaned = UNIT_LITRES.matcher(cleaned).replaceAll(indic ? "$1 लीटर" : "$1 litres");
        cleaned = cleaned.replace("₹", indic ? "रुपये " : "rupees ");
        cleaned = cleaned.replaceAll("\\s+", " ").trim();

        if (cleaned.length() <= maxSpeechChars) {
            return cleaned;
        }

        int cutoff = Math.max(cleaned.lastIndexOf('।', maxSpeechChars), cleaned.lastIndexOf('.', maxSpeechChars));
        if (cutoff < maxSpeechChars / 3) {
            cutoff = cleaned.lastIndexOf(' ', maxSpeechChars);
        }
        if (cutoff <= 0) {
            cutoff = maxSpeechChars;
        }
        String truncated = cleaned.substring(0, cutoff).trim();
        return indic ? truncated + "।" : truncated + ".";
    }

    String convertMarkdownTablesToSentences(String text) {
        String[] lines = text.split("\\r?\\n");
        StringBuilder out = new StringBuilder();
        List<String> headers = null;
        boolean inTable = false;

        for (String line : lines) {
            String trimmed = line.trim();
            if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
                if (TABLE_SEPARATOR_ROW.matcher(trimmed).matches()) {
                    inTable = true;
                    continue;
                }
                List<String> cells = parseTableCells(trimmed);
                if (!inTable && headers == null) {
                    headers = cells;
                    inTable = true;
                    continue;
                }
                if (!cells.isEmpty()) {
                    appendRowSentence(out, headers, cells);
                }
            } else {
                inTable = false;
                headers = null;
                out.append(line).append('\n');
            }
        }
        return out.toString();
    }

    private List<String> parseTableCells(String row) {
        String inner = row.substring(1, row.length() - 1);
        String[] rawCells = inner.split("\\|", -1);
        List<String> cells = new ArrayList<>(rawCells.length);
        for (String cell : rawCells) {
            cells.add(cell.trim());
        }
        return cells;
    }

    private void appendRowSentence(StringBuilder out, List<String> headers, List<String> cells) {
        StringBuilder sentence = new StringBuilder();
        for (int i = 0; i < cells.size(); i++) {
            String value = cells.get(i);
            if (!StringUtils.hasText(value)) {
                continue;
            }
            if (sentence.length() > 0) {
                sentence.append(", ");
            }
            if (headers != null && i < headers.size() && StringUtils.hasText(headers.get(i))) {
                sentence.append(headers.get(i)).append(": ").append(value);
            } else {
                sentence.append(value);
            }
        }
        if (sentence.length() > 0) {
            out.append(sentence).append(". ");
        }
    }

    private String normalizeLanguage(String language) {
        if (!StringUtils.hasText(language)) {
            return "en";
        }
        String normalized = language.trim().toLowerCase();
        return ("hi".equals(normalized) || "mr".equals(normalized)) ? normalized : "en";
    }
}
