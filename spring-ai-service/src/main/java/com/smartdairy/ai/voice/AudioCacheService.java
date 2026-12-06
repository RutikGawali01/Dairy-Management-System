package com.smartdairy.ai.voice;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Iterator;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Short-lived, user- and dairy-scoped in-memory audio cache.
 * Prevents cross-user sharing of personalized audio and automatically evicts expired entries.
 */
@Component
public class AudioCacheService {

    public record CachedAudio(
            String audioId,
            String dairyId,
            String userId,
            String cacheKey,
            byte[] bytes,
            String format,
            String language,
            Instant expiresAt
    ) {
    }

    private final Map<String, CachedAudio> byId = new ConcurrentHashMap<>();
    private final Map<String, String> idByKey = new ConcurrentHashMap<>();
    private final Duration ttl;
    private final int maxEntries;

    public AudioCacheService(
            @Value("${smartdairy.tts.cache-ttl-seconds:300}") long ttlSeconds,
            @Value("${smartdairy.tts.cache-max-entries:50}") int maxEntries) {
        this.ttl = Duration.ofSeconds(ttlSeconds);
        this.maxEntries = maxEntries;
    }

    public CachedAudio findByKey(String dairyId, String userId, String language, String voice, String spokenText) {
        evictExpired();
        String key = buildKey(dairyId, userId, language, voice, spokenText);
        String id = idByKey.get(key);
        if (id == null) {
            return null;
        }
        CachedAudio entry = byId.get(id);
        if (entry == null || entry.expiresAt().isBefore(Instant.now())) {
            byId.remove(id);
            idByKey.remove(key);
            return null;
        }
        return entry;
    }

    public CachedAudio put(
            String dairyId,
            String userId,
            String language,
            String voice,
            String spokenText,
            byte[] bytes,
            String format) {
        evictExpired();
        if (byId.size() >= maxEntries) {
            evictOldest();
        }
        String audioId = UUID.randomUUID().toString();
        String key = buildKey(dairyId, userId, language, voice, spokenText);
        CachedAudio entry = new CachedAudio(
                audioId,
                dairyId,
                userId,
                key,
                bytes,
                format,
                language,
                Instant.now().plus(ttl)
        );
        byId.put(audioId, entry);
        idByKey.put(key, audioId);
        return entry;
    }

    public CachedAudio getOwned(String audioId, String dairyId, String userId) {
        evictExpired();
        CachedAudio entry = byId.get(audioId);
        if (entry == null || entry.expiresAt().isBefore(Instant.now())) {
            return null;
        }
        if (!entry.dairyId().equals(dairyId) || !entry.userId().equals(userId)) {
            return null;
        }
        return entry;
    }

    private void evictExpired() {
        Instant now = Instant.now();
        Iterator<Map.Entry<String, CachedAudio>> it = byId.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, CachedAudio> e = it.next();
            if (e.getValue().expiresAt().isBefore(now)) {
                idByKey.remove(e.getValue().cacheKey());
                it.remove();
            }
        }
    }

    private void evictOldest() {
        String oldestId = null;
        Instant oldestExpiry = Instant.MAX;
        for (CachedAudio entry : byId.values()) {
            if (entry.expiresAt().isBefore(oldestExpiry)) {
                oldestExpiry = entry.expiresAt();
                oldestId = entry.audioId();
            }
        }
        if (oldestId != null) {
            CachedAudio removed = byId.remove(oldestId);
            if (removed != null) {
                idByKey.remove(removed.cacheKey());
            }
        }
    }

    private static String buildKey(String dairyId, String userId, String language, String voice, String text) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            String raw = dairyId + "|" + userId + "|" + language + "|" + voice + "|" + text;
            byte[] hash = digest.digest(raw.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }
}

