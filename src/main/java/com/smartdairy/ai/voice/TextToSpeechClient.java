package com.smartdairy.ai.voice;

/**
 * Abstraction for Text-to-Speech providers returning encoded audio bytes (MP3).
 */
public interface TextToSpeechClient {

    byte[] synthesize(String text, String language, String voice);
}

