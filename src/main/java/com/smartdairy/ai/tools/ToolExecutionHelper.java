package com.smartdairy.ai.tools;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.entity.AiToolExecutionEntity;
import com.smartdairy.ai.repository.AiToolExecutionRepository;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClientResponseException;

import java.util.Set;
import java.util.function.Function;

/**
 * Shared execution wrapper for all domain tools: enforces role permissions,
 * records tool execution audit logs, translates backend/validation errors,
 * and returns structured {@link ToolResult} payloads.
 */
@Component
public class ToolExecutionHelper {

    private static final Logger log = LoggerFactory.getLogger(ToolExecutionHelper.class);

    private final ObjectMapper objectMapper;
    private final AiToolExecutionRepository toolExecutionRepository;

    public ToolExecutionHelper(ObjectMapper objectMapper,
                               AiToolExecutionRepository toolExecutionRepository) {
        this.objectMapper = objectMapper;
        this.toolExecutionRepository = toolExecutionRepository;
    }

    public ToolResult execute(
            String domain,
            String action,
            Set<String> allowedRoles,
            Function<String, String> backendCall) {
        String tenantId = null;
        try {
            tenantId = ToolValidation.requireTenant();
            ToolValidation.requireAnyRole(allowedRoles);

            String rawJson = backendCall.apply(tenantId);
            JsonNode node = objectMapper.readTree(rawJson);

            if (node.has("error") && !node.get("error").isNull()) {
                String err = node.get("error").asText();
                recordExecution(tenantId, domain, action, false, err);
                return ToolResult.error(domain, action, err);
            }

            JsonNode dataNode = node.has("data") ? node.get("data") : node;
            recordExecution(tenantId, domain, action, true, null);
            ToolResult result = ToolResult.ok(domain, action, dataNode);
            TenantContext.setLastToolResult(result);
            return result;
        } catch (IllegalArgumentException | SecurityException ex) {
            log.warn("Tool validation/permission error [{}.{}]: {}", domain, action, ex.getMessage());
            recordExecution(tenantId, domain, action, false, ex.getMessage());
            return ToolResult.error(domain, action, ex.getMessage());
        } catch (RestClientResponseException ex) {
            log.warn("Backend HTTP {} in [{}.{}]: {}", ex.getStatusCode().value(), domain, action, ex.getResponseBodyAsString());
            String message = extractBackendMessage(ex);
            recordExecution(tenantId, domain, action, false, message);
            return ToolResult.error(domain, action, message);
        } catch (Exception ex) {
            log.error("Unexpected error in [{}.{}]: {}", domain, action, ex.getMessage(), ex);
            String msg = "Unable to complete " + action + ": " + ex.getMessage();
            recordExecution(tenantId, domain, action, false, msg);
            return ToolResult.error(domain, action, msg);
        }
    }

    private void recordExecution(String tenantId, String domain, String action, boolean success, String error) {
        if (tenantId == null) {
            return;
        }
        try {
            AiToolExecutionEntity record = new AiToolExecutionEntity();
            record.setConversationId(TenantContext.getConversationId());
            record.setDairyId(tenantId);
            record.setUserId(TenantContext.getUserId());
            record.setToolName(domain + "." + action);
            record.setDomain(domain);
            record.setAction(action);
            record.setSuccess(success);
            record.setErrorMessage(error);
            toolExecutionRepository.save(record);
        } catch (Exception ex) {
            log.warn("Failed to persist tool execution record [{}.{}]: {}", domain, action, ex.getMessage());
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
