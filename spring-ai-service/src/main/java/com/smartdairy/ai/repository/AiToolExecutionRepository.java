package com.smartdairy.ai.repository;

import com.smartdairy.ai.entity.AiToolExecutionEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AiToolExecutionRepository extends JpaRepository<AiToolExecutionEntity, String> {

    List<AiToolExecutionEntity> findByConversationIdOrderByExecutedAtDesc(String conversationId);

    void deleteByConversationId(String conversationId);
}

