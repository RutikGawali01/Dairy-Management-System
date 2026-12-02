package com.smartdairy.ai.tools;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;

import java.util.Set;
import java.util.function.Function;

/**
 * Shared execution wrapper for all domain tools: enforces role permissions,
 * translates backend/validation errors, and returns structured {@link ToolResult} payloads.
 */
@Component
public class ToolExecutionHelper {

    private static final Logger log = LoggerFactory.getLogger(ToolExecutionHelper.class);

    private final ObjectMapper objectMapper;

    public ToolExecutionHelper(ObjectMapper objectMapper) {
        this.objectMapper = objectMapper;
    }

    public ToolResult execute(
            String domain,
            String action,
            Set<String> allowedRoles,
            Function<String, String> backendCall) {
        try {
            String tenantId = ToolValidation.requireTenant();
            ToolValidation.requireAnyRole(allowedRoles);

            String rawJson = backendCall.apply(tenantId);
            JsonNode node = objectMapper.readTree(rawJson);

            if (node.has("error") && !node.get("error").isNull()) {
                return ToolResult.error(domain, action, node.get("error").asText());
            }

            JsonNode dataNode = node.has("data") ? node.get("data") : node;
            return ToolResult.ok(domain, action, dataNode);
        } catch (IllegalArgumentException | SecurityException ex) {
            log.warn("Tool validation/permission error [{}.{}]: {}", domain, action, ex.getMessage());
            return ToolResult.error(domain, action, ex.getMessage());
        } catch (RestClientResponseException ex) {
            log.warn("Backend HTTP {} in [{}.{}]: {}", ex.getStatusCode().value(), domain, action, ex.getResponseBodyAsString());
            String message = extractBackendMessage(ex);
            return ToolResult.error(domain, action, message);
        } catch (Exception ex) {
            log.error("Unexpected error in [{}.{}]: {}", domain, action, ex.getMessage(), ex);
            return ToolResult.error(domain, action, "Unable to complete " + action + ": " + ex.getMessage());
        }
    }

    private String extractBackendMessage(RestClientResponseException ex) {
        try {
            JsonNode errNode = objectMapper.readTree(ex.getResponseBodyAsString());
            if (errNode.has("message")) {
                return errNode.get("message").asText();
            }
        } catch (Exception ignored) {
            // Fall through to status text
        }
        return "Backend returned HTTP " + ex.getStatusCode().value();
    }
}

