# ADR: Hybrid Spoken-Summary Preparation for Multilingual Voice Output (TTS)

**Date:** 2026-12-03  
**Component:** `smart-dairy-ai-service` (`com.smartdairy.ai.voice`)  
**Status:** Implemented & Verified

---

## 1. Problem Statement

When the Smart Dairy AI Assistant returned structured responses (such as Markdown tables, bulleted lists, emojis, or multi-section summaries for milk collection, farmer ledgers, or pending payments), the Text-to-Speech (TTS) pipeline read the raw text mechanically or lost important tabular numbers. For dairy owners listening to voice responses in **English (`en`)**, **Hindi (`hi`)**, or **Marathi (`mr`)**, hearing table formatting or English unit words mixed into Hindi/Marathi audio was confusing and unnatural.

---

## 2. Root Cause

In the initial `SpeechPreparationService` implementation:
1. **Blind Table Stripping:** `TABLE_ROW` (`(?m)^\s*\|.*\|\s*$`) deleted every Markdown table row outright, discarding key figures or leaving fragmented prose around the table.
2. **No Conversational Summarization:** Structured lists, headings, and long reports were passed to TTS largely verbatim after symbol stripping instead of being phrased as natural spoken sentences.
3. **English-Only Unit Replacement:** Symbols such as `₹` and `L` were unconditionally converted to `"rupees "` and `"litres"`, even when the target TTS language was Hindi (`hi`) or Marathi (`mr`).
4. **Emoji Leakage:** Unicode emojis (e.g., `🥛`) were not stripped before TTS synthesis.

---

## 3. Options Considered

1. **Option 1 — Pure LLM Spoken-Summary Rewrite:** Always rewrite responses using the LLM before TTS. Gives the most natural phrasing, but adds an extra LLM call even for short 1-line replies and has no structured fallback if the LLM rewrite call fails.
2. **Option 2 — Pure Rule-Based Table-to-Sentence + Localization:** Parse tables and localize units with zero extra LLM calls. Fast and deterministic, but less conversational for complex multi-section reports.
3. **Option 3 — Hybrid (Selected):** Combine both approaches based on content shape, with automatic fallback.

---

## 4. Decision Taken (Hybrid Architecture)

Keep the **visual chat response** completely unchanged (Markdown tables, formatting, and exact figures remain intact on screen), and upgrade [SpeechPreparationService.java](file:///d:/Spring%20Boot%20Projects/smart-dairy-ai-service/src/main/java/com/smartdairy/ai/voice/SpeechPreparationService.java) + [SpeechService.java](file:///d:/Spring%20Boot%20Projects/smart-dairy-ai-service/src/main/java/com/smartdairy/ai/voice/SpeechService.java) with a two-tier hybrid pipeline:

1. **Tier 1 — Fast Conversational LLM Rewrite (for structured/long responses):**
   - Triggered when `ChatClient` is available and the response contains Markdown tables (`|...|`), list bullets (`-`, `*`, `•`, `1.`), or exceeds `180` characters.
   - Rewrites the response into **2–4 natural, human-like spoken sentences** in the target language (`English`, `Hindi`, or `Marathi`), preserving all exact totals, counts, dates, farmer IDs/names, litres, and rupee amounts without reading table headers, pipes, bullets, or emojis.
2. **Tier 2 — Localized Rule-Based Fallback (for short replies or LLM errors):**
   - Short plain-text replies skip the LLM call completely.
   - If the LLM rewrite fails or is unavailable, `convertMarkdownTablesToSentences` parses Markdown table headers and cells into readable `"Header: Value"` sentences instead of dropping data.
   - Localizes units per target language (`₹` → `"रुपये "` / `L` → `"लीटर"` for `hi`/`mr`; `"rupees "` / `"litres"` for `en`), strips emojis and Markdown syntax, and truncates cleanly at sentence boundaries (`।` or `.`).
3. **Caching:** `SpeechService` continues caching generated MP3 audio in `AudioCacheService` per `(dairyId, userId, language, voice, spokenText)`, so **Replay** is instant and incurs zero additional LLM or Sarvam TTS cost.

---

## 5. Final Result

- **Natural Multilingual Voice Output:** Dairy owners see full structured tables on screen while hearing concise, human-like spoken summaries in **English (`en-IN`)**, **Hindi (`hi-IN`)**, or **Marathi (`mr-IN`)** via Sarvam AI (`bulbul:v3`).
- **Zero-Regression Reliability:** Short answers incur zero extra LLM latency, and any LLM rewrite failure gracefully falls back to localized rule-based table-to-sentence cleanup.
- **Verification:** Verified with unit tests in `SpeechPreparationServiceTest` alongside the full `smart-dairy-ai-service` test suite (`mvn test`).

