package com.smartdairy.ai.client;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.InvalidKeyException;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;

/**
 * Mints short-lived HS256 internal service JWTs for authenticating calls from
 * {@code smart-dairy-ai-service} to the Node.js dairy backend.
 */
@Component
public class InternalServiceTokenProvider {

    private static final String HEADER_JSON = "{\"alg\":\"HS256\",\"typ\":\"JWT\"}";
    private static final long TOKEN_TTL_SECONDS = 60L;

    private final ObjectMapper objectMapper;
    private final String secret;

    public InternalServiceTokenProvider(
            ObjectMapper objectMapper,
            @Value("${smartdairy.backend.internal-token-secret:}") String secret) {
        this.objectMapper = objectMapper;
        this.secret = secret;
    }

    public boolean isConfigured() {
        return StringUtils.hasText(secret);
    }

    public String createToken(String adminId, String role) {
        if (!isConfigured()) {
            throw new IllegalStateException("AI_INTERNAL_TOKEN_SECRET is not configured");
        }

        Instant now = Instant.now();
        Map<String, Object> payload = Map.of(
                "iss", "smart-dairy-ai-service",
                "aud", "dairy-backend-ai",
                "sub", "smart-dairy-ai-service",
                "adminId", adminId,
                "role", role,
                "iat", now.getEpochSecond(),
                "exp", now.plusSeconds(TOKEN_TTL_SECONDS).getEpochSecond()
        );

        String encodedHeader = base64Url(HEADER_JSON.getBytes(StandardCharsets.UTF_8));
        String encodedPayload = base64Url(serializePayload(payload));
        String signingInput = encodedHeader + "." + encodedPayload;
        String signature = base64Url(hmacSha256(signingInput));
        return signingInput + "." + signature;
    }

    private byte[] serializePayload(Map<String, Object> payload) {
        try {
            return objectMapper.writeValueAsBytes(payload);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Failed to serialize internal JWT payload", e);
        }
    }

    private byte[] hmacSha256(String data) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal(data.getBytes(StandardCharsets.UTF_8));
        } catch (NoSuchAlgorithmException | InvalidKeyException e) {
            throw new IllegalStateException("Failed to sign internal JWT", e);
        }
    }

    private static String base64Url(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}

