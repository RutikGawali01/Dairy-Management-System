package com.smartdairy.ai.service;

import com.smartdairy.ai.dto.ConversationDetailDto;
import com.smartdairy.ai.dto.ConversationSummaryDto;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.entity.AiMessageEntity;
import com.smartdairy.ai.exception.ResourceNotFoundException;
import com.smartdairy.ai.repository.AiConversationRepository;
import com.smartdairy.ai.repository.AiMessageRepository;
import com.smartdairy.ai.repository.AiToolExecutionRepository;
import com.smartdairy.ai.security.SecurityAuditService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Manages AI conversations, ownership checks (dairyId + userId), expiry, and message history.
 */
@Service
public class ConversationService {

    private final AiConversationRepository conversationRepository;
    private final AiMessageRepository messageRepository;
    private final AiToolExecutionRepository toolExecutionRepository;
    private final Duration conversationTtl;
    private SecurityAuditService securityAuditService;

    @Autowired(required = false)
    public void setSecurityAuditService(SecurityAuditService securityAuditService) {
        this.securityAuditService = securityAuditService;
    }

    public ConversationService(
            AiConversationRepository conversationRepository,
            AiMessageRepository messageRepository,
            AiToolExecutionRepository toolExecutionRepository,
            @Value("${smartdairy.memory.conversation-ttl-hours:24}") long ttlHours) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.toolExecutionRepository = toolExecutionRepository;
        this.conversationTtl = Duration.ofHours(ttlHours);
    }

    @Transactional
    public AiConversationEntity resolveOrCreate(String conversationId, String dairyId, String userId, String initialMessage) {
        Instant now = Instant.now();
        if (StringUtils.hasText(conversationId)) {
            AiConversationEntity existing = conversationRepository
                    .findByIdAndDairyIdAndUserId(conversationId.trim(), dairyId, userId)
                    .orElseThrow(() -> {
                        if (securityAuditService != null) {
                            securityAuditService.logEvent(
                                    "CONVERSATION_ACCESS_DENIED", null, userId, dairyId, null,
                                    "conversation:" + conversationId.trim(), "DENIED",
                                    "Conversation not found or ownership mismatch");
                        }
                        return new ResourceNotFoundException("Conversation not found or access denied");
                    });

            if (existing.getExpiresAt().isBefore(now)) {
                throw new ResourceNotFoundException("Conversation has expired. Start a new conversation.");
            }
            existing.setExpiresAt(now.plus(conversationTtl));
            return conversationRepository.save(existing);
        }

        AiConversationEntity created = new AiConversationEntity();
        created.setId(UUID.randomUUID().toString());
        created.setDairyId(dairyId);
        created.setUserId(userId);
        created.setTitle(deriveTitle(initialMessage));
        created.setExpiresAt(now.plus(conversationTtl));
        return conversationRepository.save(created);
    }

    @Transactional(readOnly = true)
    public List<ConversationSummaryDto> listConversations(String dairyId, String userId) {
        return conversationRepository
                .findByDairyIdAndUserIdAndExpiresAtAfterOrderByUpdatedAtDesc(dairyId, userId, Instant.now())
                .stream()
                .map(c -> new ConversationSummaryDto(
                        c.getId(), c.getDairyId(), c.getUserId(), c.getTitle(),
                        c.getExpiresAt(), c.getCreatedAt(), c.getUpdatedAt()))
                .toList();
    }

    @Transactional(readOnly = true)
    public ConversationDetailDto getConversation(String id, String dairyId, String userId) {
        AiConversationEntity conversation = requireOwnedConversation(id, dairyId, userId);
        List<AiMessageEntity> messages = messageRepository.findByConversationIdOrderByCreatedAtAsc(conversation.getId());
        List<ConversationDetailDto.MessageDto> messageDtos = messages.stream()
                .filter(m -> StringUtils.hasText(m.getContent()))
                .map(m -> new ConversationDetailDto.MessageDto(m.getId(), m.getRole(), m.getContent(), m.getCreatedAt()))
                .toList();

        return new ConversationDetailDto(
                conversation.getId(),
                conversation.getDairyId(),
                conversation.getUserId(),
                conversation.getTitle(),
                conversation.getSummary(),
                conversation.getExpiresAt(),
                conversation.getCreatedAt(),
                conversation.getUpdatedAt(),
                messageDtos
        );
    }

    @Transactional
    public ConversationSummaryDto renameConversation(String id, String dairyId, String userId, String newTitle) {
        AiConversationEntity conversation = requireOwnedConversation(id, dairyId, userId);
        conversation.setTitle(newTitle.trim());
        AiConversationEntity saved = conversationRepository.save(conversation);
        return new ConversationSummaryDto(
                saved.getId(), saved.getDairyId(), saved.getUserId(), saved.getTitle(),
                saved.getExpiresAt(), saved.getCreatedAt(), saved.getUpdatedAt()
        );
    }

    @Transactional
    public void deleteConversation(String id, String dairyId, String userId) {
        AiConversationEntity conversation = requireOwnedConversation(id, dairyId, userId);
        toolExecutionRepository.deleteByConversationId(conversation.getId());
        messageRepository.deleteByConversationId(conversation.getId());
        conversationRepository.delete(conversation);
    }

    private AiConversationEntity requireOwnedConversation(String id, String dairyId, String userId) {
        AiConversationEntity conversation = conversationRepository
                .findByIdAndDairyIdAndUserId(id, dairyId, userId)
                .orElseThrow(() -> {
                    if (securityAuditService != null) {
                        securityAuditService.logEvent(
                                "CONVERSATION_ACCESS_DENIED", null, userId, dairyId, null,
                                "conversation:" + id, "DENIED",
                                "Conversation not found or ownership mismatch");
                    }
                    return new ResourceNotFoundException("Conversation not found or access denied");
                });
        if (conversation.getExpiresAt().isBefore(Instant.now())) {
            throw new ResourceNotFoundException("Conversation has expired");
        }
        return conversation;
    }

    private static String deriveTitle(String message) {
        if (!StringUtils.hasText(message)) {
            return "New Conversation";
        }
        String cleaned = message.replaceAll("\\s+", " ").trim();
        return cleaned.length() > 60 ? cleaned.substring(0, 60) + "..." : cleaned;
    }
}

