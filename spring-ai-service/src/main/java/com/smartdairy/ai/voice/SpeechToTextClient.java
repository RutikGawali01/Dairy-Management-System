package com.smartdairy.ai.voice;

import com.smartdairy.ai.voice.dto.TranscriptionResult;

/**
 * Abstraction for Speech-to-Text providers.
 */
public interface SpeechToTextClient {

    TranscriptionResult transcribe(byte[] audioBytes, String filename, String contentType, String languageHint);
}

