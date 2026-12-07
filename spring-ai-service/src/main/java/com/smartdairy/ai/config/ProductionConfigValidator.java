package com.smartdairy.ai.config;

import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * Fails fast on startup in production if critical service credentials or URLs are missing,
 * use insecure placeholders, or point to localhost. Never logs secret values.
 */
@Component
@Profile("prod")
public class ProductionConfigValidator {

    private static final Logger log = LoggerFactory.getLogger(ProductionConfigValidator.class);

    private static final Set<String> PLACEHOLDERS = Set.of(
            "change-me-in-production",
            "change_this_to_a_long_random_hmac_secret_2026"
    );

    @Value("${smartdairy.security.api-key:}")
    private String apiKey;

    @Value("${smartdairy.backend.internal-token-secret:}")
    private String internalTokenSecret;

    @Value("${spring.ai.openai.api-key:}")
    private String aiApiKey;

    @Value("${spring.datasource.url:}")
    private String dbUrl;

    @Value("${smartdairy.backend.base-url:}")
    private String backendBaseUrl;

    @PostConstruct
    void validate() {
        log.info("Validating production configuration for smart-dairy-ai-service");
        List<String> errors = new ArrayList<>();

        if (!StringUtils.hasText(apiKey) || PLACEHOLDERS.contains(apiKey.trim())) {
            errors.add("APP_SECURITY_API_KEY must be set to a secure non-default value in prod");
        }
        if (!StringUtils.hasText(internalTokenSecret) || PLACEHOLDERS.contains(internalTokenSecret.trim())
                || internalTokenSecret.trim().length() < 32) {
            errors.add("AI_INTERNAL_TOKEN_SECRET must be at least 32 chars and non-default in prod");
        }
        if (!StringUtils.hasText(aiApiKey) || PLACEHOLDERS.contains(aiApiKey.trim())) {
            errors.add("AI_API_KEY must be set to a non-default value in prod");
        }
        if (!StringUtils.hasText(dbUrl) || isLocalhostUrl(dbUrl)) {
            errors.add("DB_URL must be configured and must not point to localhost in prod");
        }
        if (!StringUtils.hasText(backendBaseUrl) || isLocalhostHttpUrl(backendBaseUrl)) {
            errors.add("DAIRY_BACKEND_BASE_URL must be configured and must not point to localhost in prod");
        }

        if (!errors.isEmpty()) {
            log.error("Production configuration validation failed: {}", String.join("; ", errors));
            throw new IllegalStateException(String.join("; ", errors));
        }

        log.info("Production configuration validated successfully");
    }

    private static boolean isLocalhostUrl(String url) {
        String lower = url.toLowerCase();
        return lower.contains("://localhost") || lower.contains("://127.0.0.1");
    }

    private static boolean isLocalhostHttpUrl(String url) {
        try {
            URI uri = URI.create(url.trim());
            String host = uri.getHost();
            if (!StringUtils.hasText(host)) {
                return true;
            }
            String lower = host.toLowerCase();
            return "localhost".equals(lower) || "127.0.0.1".equals(lower) || "::1".equals(lower);
        } catch (IllegalArgumentException e) {
            return true;
        }
    }
}

