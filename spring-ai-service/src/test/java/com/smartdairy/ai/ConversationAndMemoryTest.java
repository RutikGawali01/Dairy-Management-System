package com.smartdairy.ai;

import com.smartdairy.ai.dto.ConversationDetailDto;
import com.smartdairy.ai.dto.ConversationSummaryDto;
import com.smartdairy.ai.entity.AiConversationEntity;
import com.smartdairy.ai.exception.ResourceNotFoundException;
import com.smartdairy.ai.repository.AiConversationRepository;
import com.smartdairy.ai.repository.AiMessageRepository;
import com.smartdairy.ai.service.ConversationService;
import com.smartdairy.ai.service.JpaChatMemoryRepository;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@TestPropertySource(properties = {
        "smartdairy.memory.max-messages=4",
        "smartdairy.memory.max-tokens=80"
})
class ConversationAndMemoryTest {

    @Autowired
    private ConversationService conversationService;

    @Autowired
    private JpaChatMemoryRepository chatMemoryRepository;

    @Autowired
    private AiConversationRepository conversationRepository;

    @Autowired
    private AiMessageRepository messageRepository;

    @Test
    void enforcesDairyAndUserIsolationAcrossCrudOperations() {
        AiConversationEntity conv = conversationService.resolveOrCreate(
                null, "dairy-A", "user-1", "Show today's milk collection");

        List<ConversationSummaryDto> ownerList = conversationService.listConversations("dairy-A", "user-1");
        assertThat(ownerList).extracting(ConversationSummaryDto::id).contains(conv.getId());

        // Different user or different dairy must be blocked
        assertThat(conversationService.listConversations("dairy-A", "user-2")).isEmpty();
        assertThat(conversationService.listConversations("dairy-B", "user-1")).isEmpty();

        assertThatThrownBy(() -> conversationService.getConversation(conv.getId(), "dairy-A", "user-2"))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> conversationService.renameConversation(conv.getId(), "dairy-B", "user-1", "Hacked"))
                .isInstanceOf(ResourceNotFoundException.class);

        ConversationSummaryDto renamed = conversationService.renameConversation(
                conv.getId(), "dairy-A", "user-1", "Daily Collection Check");
        assertThat(renamed.title()).isEqualTo("Daily Collection Check");

        conversationService.deleteConversation(conv.getId(), "dairy-A", "user-1");
        assertThatThrownBy(() -> conversationService.getConversation(conv.getId(), "dairy-A", "user-1"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void enforcesTokenBudgetWindowSummarizationAndExpiry() {
        AiConversationEntity conv = conversationService.resolveOrCreate(
                null, "dairy-M", "user-M", "Show today's milk collection");

        chatMemoryRepository.saveAll(conv.getId(), List.of(
                new UserMessage("Show today's milk collection. " + "x".repeat(80)),
                new AssistantMessage("850 litres collected today. " + "y".repeat(80)),
                new UserMessage("What about yesterday? " + "z".repeat(80)),
                new AssistantMessage("790 litres collected yesterday."),
                new UserMessage("Which farmers supplied the most?")
        ));

        // Token budget (80 tokens) + max-messages (4) trims older turns and summarizes them
        List<Message> activeWindow = chatMemoryRepository.findByConversationId(conv.getId());
        assertThat(activeWindow.size()).isLessThan(5);
        assertThat(activeWindow.get(activeWindow.size() - 1).getText())
                .contains("Which farmers supplied the most?");

        ConversationDetailDto detail = conversationService.getConversation(conv.getId(), "dairy-M", "user-M");
        assertThat(detail.messages()).hasSize(5);
        assertThat(detail.summary()).isNotBlank();

        // Expired conversation returns empty memory and is rejected by service
        AiConversationEntity saved = conversationRepository.findById(conv.getId()).orElseThrow();
        saved.setExpiresAt(Instant.now().minusSeconds(60));
        conversationRepository.save(saved);

        assertThat(chatMemoryRepository.findByConversationId(conv.getId())).isEmpty();
        assertThatThrownBy(() -> conversationService.getConversation(conv.getId(), "dairy-M", "user-M"))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}

