package com.smartdairy.ai.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.util.Set;

/**
 * Fails fast on startup in production if critical service credentials are missing or use placeholders.
 */
@Component
@Profile("prod")
public class ProductionConfigValidator {

    private static final Set<String> PLACEHOLDERS = Set.of(
            "change-me-in-production",
            "change_this_to_a_long_random_hmac_secret_2026"
    );

    @Value("${smartdairy.security.api-key:}")
    private String apiKey;

    @Value("${smartdairy.backend.internal-token-secret:}")
    private String internalTokenSecret;

    @PostConstruct
    void validate() {
        if (!StringUtils.hasText(apiKey) || PLACEHOLDERS.contains(apiKey.trim())) {
            throw new IllegalStateException("APP_SECURITY_API_KEY must be set to a secure non-default value in prod");
        }
        if (!StringUtils.hasText(internalTokenSecret) || PLACEHOLDERS.contains(internalTokenSecret.trim())
                || internalTokenSecret.trim().length() < 32) {
            throw new IllegalStateException("AI_INTERNAL_TOKEN_SECRET must be at least 32 chars and non-default in prod");
        }
    }
}

