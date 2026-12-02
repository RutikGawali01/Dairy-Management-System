package com.smartdairy.ai.voice;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Set;

/**
 * Validates uploaded audio files using size limits and magic-byte content inspection
 * (not solely filename or MIME headers).
 */
@Component
public class AudioValidationService {

    private static final Set<String> ALLOWED_EXTENSIONS = Set.of(".webm", ".ogg", ".wav", ".mp3", ".m4a", ".mp4");

    private final long maxFileBytes;

    public AudioValidationService(@Value("${smartdairy.stt.max-file-bytes:10485760}") long maxFileBytes) {
        this.maxFileBytes = maxFileBytes;
    }

    public byte[] validateAndRead(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new InvalidVoiceInputException("Audio file must not be empty");
        }
        if (file.getSize() > maxFileBytes) {
            throw new InvalidVoiceInputException(
                    "Audio file exceeds maximum allowed size of " + (maxFileBytes / (1024 * 1024)) + " MB"
            );
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new InvalidVoiceInputException("Unable to read uploaded audio file");
        }

        if (bytes.length == 0) {
            throw new InvalidVoiceInputException("Audio file must not be empty");
        }
        if (bytes.length > maxFileBytes) {
            throw new InvalidVoiceInputException(
                    "Audio file exceeds maximum allowed size of " + (maxFileBytes / (1024 * 1024)) + " MB"
            );
        }

        if (!hasValidAudioSignature(bytes)) {
            throw new InvalidVoiceInputException(
                    "Unsupported audio file content. Supported formats: WebM, OGG, WAV, MP3, M4A"
            );
        }

        return bytes;
    }

    public String resolveSafeFilename(MultipartFile file) {
        String original = file.getOriginalFilename();
        if (original != null) {
            String lower = original.toLowerCase();
            for (String ext : ALLOWED_EXTENSIONS) {
                if (lower.endsWith(ext)) {
                    return "voice-input" + ext;
                }
            }
        }
        return "voice-input.webm";
    }

    static boolean hasValidAudioSignature(byte[] b) {
        if (b.length < 4) {
            return false;
        }
        // WebM / Matroska: 1A 45 DF A3
        if ((b[0] & 0xFF) == 0x1A && (b[1] & 0xFF) == 0x45
                && (b[2] & 0xFF) == 0xDF && (b[3] & 0xFF) == 0xA3) {
            return true;
        }
        // OGG: "OggS"
        if (b[0] == 'O' && b[1] == 'g' && b[2] == 'g' && b[3] == 'S') {
            return true;
        }
        // WAV / RIFF: "RIFF" ... "WAVE"
        if (b.length >= 12 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F'
                && b[8] == 'W' && b[9] == 'A' && b[10] == 'V' && b[11] == 'E') {
            return true;
        }
        // MP3 ID3 tag: "ID3" or MPEG frame sync FF FB / FF F3 / FF F2
        if (b[0] == 'I' && b[1] == 'D' && b[2] == '3') {
            return true;
        }
        if ((b[0] & 0xFF) == 0xFF && ((b[1] & 0xE0) == 0xE0)) {
            return true;
        }
        // MP4 / M4A: "ftyp" at offset 4
        if (b.length >= 8 && b[4] == 'f' && b[5] == 't' && b[6] == 'y' && b[7] == 'p') {
            return true;
        }
        return false;
    }
}

