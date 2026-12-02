package com.smartdairy.ai.service;

import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.entity.AiMessageEntity;
import com.smartdairy.ai.repository.AiConversationRepository;
import com.smartdairy.ai.repository.AiMessageRepository;
import org.springframework.ai.chat.memory.ChatMemoryRepository;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * PostgreSQL-backed Spring AI {@link ChatMemoryRepository} enforcing:
 * <ul>
 *   <li>Conversation expiry</li>
 *   <li>Recent message window and maximum token budget</li>
 *   <li>Rolling context summarization for older messages</li>
 * </ul>
 */
@Component
public class JpaChatMemoryRepository implements ChatMemoryRepository {

    private final AiConversationRepository conversationRepository;
    private final AiMessageRepository messageRepository;
    private final int maxWindowMessages;
    private final int maxContextTokens;

    public JpaChatMemoryRepository(
            AiConversationRepository conversationRepository,
            AiMessageRepository messageRepository,
            @Value("${smartdairy.memory.max-messages:10}") int maxWindowMessages,
            @Value("${smartdairy.memory.max-tokens:2000}") int maxContextTokens) {
        this.conversationRepository = conversationRepository;
        this.messageRepository = messageRepository;
        this.maxWindowMessages = maxWindowMessages;
        this.maxContextTokens = maxContextTokens;
    }

    @Override
    public List<String> findConversationIds() {
        return conversationRepository.findAll().stream()
                .map(AiConversationEntity::getId)
                .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public List<Message> findByConversationId(String conversationId) {
        AiConversationEntity conversation = conversationRepository.findById(conversationId).orElse(null);
        if (conversation == null || conversation.getExpiresAt().isBefore(Instant.now())) {
            return List.of();
        }

        List<AiMessageEntity> all = messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId);
        List<AiMessageEntity> budgeted = applyTokenAndWindowBudget(all);

        List<Message> result = new ArrayList<>(budgeted.size());
        for (AiMessageEntity entity : budgeted) {
            result.add(toSpringAiMessage(entity));
        }
        return result;
    }

    @Override
    @Transactional
    public void saveAll(String conversationId, List<Message> messages) {
        if (messages == null || messages.isEmpty()) {
            return;
        }
        AiConversationEntity conversation = conversationRepository.findById(conversationId).orElse(null);
        if (conversation == null || conversation.getExpiresAt().isBefore(Instant.now())) {
            return;
        }

        List<AiMessageEntity> existing = messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId);
        List<AiMessageEntity> existingWindow = applyTokenAndWindowBudget(existing);

        int overlap = computeWindowOverlap(existingWindow, messages);
        List<Message> toAppend = messages.subList(overlap, messages.size());

        for (Message msg : toAppend) {
            String text = msg.getText() != null ? msg.getText() : "";
            AiMessageEntity entity = new AiMessageEntity();
            entity.setConversationId(conversationId);
            entity.setRole(msg.getMessageType().name());
            entity.setContent(text);
            entity.setTokenEstimate(estimateTokens(text));
            messageRepository.save(entity);
        }

        List<AiMessageEntity> updatedAll = messageRepository.findByConversationIdOrderByCreatedAtAsc(conversationId);
        List<AiMessageEntity> activeWindow = applyTokenAndWindowBudget(updatedAll);
        int archivedCount = updatedAll.size() - activeWindow.size();
        if (archivedCount > 0) {
            conversation.setSummary(buildRollingSummary(updatedAll.subList(0, archivedCount)));
        }
        conversationRepository.save(conversation);
    }

    @Override
    @Transactional
    public void deleteByConversationId(String conversationId) {
        messageRepository.deleteByConversationId(conversationId);
    }

    public static int estimateTokens(String text) {
        if (text == null || text.isEmpty()) {
            return 1;
        }
        return Math.max(1, (text.length() + 3) / 4);
    }

    private List<AiMessageEntity> applyTokenAndWindowBudget(List<AiMessageEntity> all) {
        if (all.isEmpty()) {
            return List.of();
        }
        List<AiMessageEntity> selected = new ArrayList<>();
        int tokenSum = 0;

        for (int i = all.size() - 1; i >= 0 && selected.size() < maxWindowMessages; i--) {
            AiMessageEntity msg = all.get(i);
            int tokens = Math.max(1, msg.getTokenEstimate());
            if (!selected.isEmpty() && tokenSum + tokens > maxContextTokens) {
                break;
            }
            selected.add(msg);
            tokenSum += tokens;
        }
        Collections.reverse(selected);
        return selected;
    }

    private static int computeWindowOverlap(List<AiMessageEntity> existingWindow, List<Message> incoming) {
        if (existingWindow.isEmpty()) {
            return 0;
        }
        int maxMatch = Math.min(existingWindow.size(), incoming.size());
        for (int len = maxMatch; len > 0; len--) {
            boolean matches = true;
            int offset = existingWindow.size() - len;
            for (int i = 0; i < len; i++) {
                AiMessageEntity oldMsg = existingWindow.get(offset + i);
                Message newMsg = incoming.get(i);
                String newText = newMsg.getText() != null ? newMsg.getText() : "";
                if (!oldMsg.getRole().equals(newMsg.getMessageType().name())
                        || !oldMsg.getContent().equals(newText)) {
                    matches = false;
                    break;
                }
            }
            if (matches) {
                return len;
            }
        }
        return 0;
    }

    private static String buildRollingSummary(List<AiMessageEntity> olderMessages) {
        StringBuilder sb = new StringBuilder();
        int start = Math.max(0, olderMessages.size() - 8);
        for (int i = start; i < olderMessages.size(); i++) {
            AiMessageEntity msg = olderMessages.get(i);
            String snippet = msg.getContent().replaceAll("\\s+", " ").trim();
            if (snippet.length() > 140) {
                snippet = snippet.substring(0, 140) + "...";
            }
            sb.append(msg.getRole()).append(": ").append(snippet).append("\n");
        }
        return sb.toString().trim();
    }

    private static Message toSpringAiMessage(AiMessageEntity entity) {
        MessageType type = MessageType.valueOf(entity.getRole());
        return switch (type) {
            case USER -> new UserMessage(entity.getContent());
            case ASSISTANT -> new AssistantMessage(entity.getContent());
            case SYSTEM -> new SystemMessage(entity.getContent());
            default -> new UserMessage(entity.getContent());
        };
    }
}

