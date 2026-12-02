package com.smartdairy.ai.repository;

import com.smartdairy.ai.entity.AiConversationEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface AiConversationRepository extends JpaRepository<AiConversationEntity, String> {

    List<AiConversationEntity> findByDairyIdAndUserIdAndExpiresAtAfterOrderByUpdatedAtDesc(
            String dairyId,
            String userId,
            Instant now
    );

    Optional<AiConversationEntity> findByIdAndDairyIdAndUserId(
            String id,
            String dairyId,
            String userId
    );
}

