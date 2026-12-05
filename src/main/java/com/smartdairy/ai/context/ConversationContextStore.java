package com.smartdairy.ai.context;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.repository.AiConversationRepository;
import com.smartdairy.ai.tools.dto.ToolResult;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.Map;

/**
 * Persists and retrieves tenant- and user-scoped {@link ConversationContext} safely,
 * using optimistic locking ({@code @Version}) to prevent older concurrent turns from
 * overwriting newer validated context.
 */
@Service
public class ConversationContextStore {

    private static final Logger log = LoggerFactory.getLogger(ConversationContextStore.class);

    private final AiConversationRepository conversationRepository;
    private final ObjectMapper objectMapper;

    public ConversationContextStore(AiConversationRepository conversationRepository, ObjectMapper objectMapper) {
        this.conversationRepository = conversationRepository;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public ConversationContext load(AiConversationEntity conversation, String dairyId, String userId) {
        if (conversation == null
                || !dairyId.equals(conversation.getDairyId())
                || !userId.equals(conversation.getUserId())
                || conversation.getExpiresAt().isBefore(Instant.now())) {
            return ConversationContext.empty(
                    conversation != null ? conversation.getId() : null,
                    userId,
                    dairyId
            );
        }

        long entityVersion = conversation.getVersion() != null ? conversation.getVersion() : 0L;
        if (!StringUtils.hasText(conversation.getContextJson())) {
            return new ConversationContext(
                    conversation.getId(), userId, dairyId,
                    null, null, null, null, null, null, null,
                    Map.of(), entityVersion, Instant.now()
            );
        }

        try {
            ConversationContext parsed = objectMapper.readValue(conversation.getContextJson(), ConversationContext.class);
            if (!dairyId.equals(parsed.dairyId()) || !userId.equals(parsed.authenticatedUserId())) {
                return ConversationContext.empty(conversation.getId(), userId, dairyId);
            }
            return new ConversationContext(
                    parsed.conversationId(),
                    parsed.authenticatedUserId(),
                    parsed.dairyId(),
                    parsed.farmerReference(),
                    parsed.selectedPeriod(),
                    parsed.milkType(),
                    parsed.shift(),
                    parsed.previousIntent(),
                    parsed.requestedMetric(),
                    parsed.metricTemporalSemantics(),
                    parsed.relevantFilters(),
                    entityVersion,
                    parsed.updatedAt()
            );
        } catch (Exception ex) {
            log.warn("Failed to deserialize conversation context for {}: {}", conversation.getId(), ex.getMessage());
            return ConversationContext.empty(conversation.getId(), userId, dairyId);
        }
    }

    @Transactional
    public void saveValidatedContext(
            String conversationId,
            String dairyId,
            String userId,
            ConversationContext resolved,
            ToolResult lastSuccessfulTool) {
        if (!StringUtils.hasText(conversationId)) {
            return;
        }
        try {
            AiConversationEntity entity = conversationRepository
                    .findByIdAndDairyIdAndUserId(conversationId, dairyId, userId)
                    .orElse(null);
            if (entity == null || entity.getExpiresAt().isBefore(Instant.now())) {
                return;
            }

            long expectedVersion = resolved != null ? resolved.contextVersion() : 0L;
            long currentVersion = entity.getVersion() != null ? entity.getVersion() : 0L;
            if (expectedVersion > 0 && currentVersion > expectedVersion) {
                log.info("Skipping stale context update for conversation {} (expectedVersion={}, currentVersion={})",
                        conversationId, expectedVersion, currentVersion);
                return;
            }

            ConversationContext.FarmerReference validatedFarmer = extractValidatedFarmer(
                    resolved != null ? resolved.farmerReference() : null,
                    lastSuccessfulTool
            );

            ConversationContext toPersist = new ConversationContext(
                    conversationId,
                    userId,
                    dairyId,
                    validatedFarmer,
                    resolved != null ? resolved.selectedPeriod() : null,
                    resolved != null ? resolved.milkType() : null,
                    resolved != null ? resolved.shift() : null,
                    resolved != null ? resolved.previousIntent() : null,
                    resolved != null ? resolved.requestedMetric() : null,
                    resolved != null ? resolved.metricTemporalSemantics() : null,
                    resolved != null && resolved.relevantFilters() != null ? resolved.relevantFilters() : Map.of(),
                    currentVersion + 1,
                    Instant.now()
            );

            entity.setContextJson(objectMapper.writeValueAsString(toPersist));
            conversationRepository.save(entity);
        } catch (OptimisticLockingFailureException ex) {
            log.info("Concurrent update detected while saving conversation context {}; preserving newer state", conversationId);
        } catch (Exception ex) {
            log.warn("Failed to persist conversation context for {}: {}", conversationId, ex.getMessage());
        }
    }

    private ConversationContext.FarmerReference extractValidatedFarmer(
            ConversationContext.FarmerReference existing,
            ToolResult lastTool) {
        if (lastTool == null || !lastTool.success() || lastTool.data() == null) {
            return existing;
        }
        var data = lastTool.data();
        if (data.has("items") && data.get("items").isArray() && data.get("items").size() == 1) {
            var item = data.get("items").get(0);
            String id = item.hasNonNull("id") ? item.get("id").asText() : null;
            String code = item.hasNonNull("code") ? item.get("code").asText() : null;
            String name = item.hasNonNull("name") ? item.get("name").asText() : null;
            if (StringUtils.hasText(id) || StringUtils.hasText(code)) {
                return new ConversationContext.FarmerReference(id, code, name);
            }
        }
        if (data.has("farmer") && data.get("farmer").isObject()) {
            var f = data.get("farmer");
            String id = f.hasNonNull("id") ? f.get("id").asText() : null;
            String code = f.hasNonNull("code") ? f.get("code").asText() : null;
            String name = f.hasNonNull("name") ? f.get("name").asText() : null;
            if (StringUtils.hasText(id) || StringUtils.hasText(code)) {
                return new ConversationContext.FarmerReference(id, code, name);
            }
        }
        return existing;
    }
}

