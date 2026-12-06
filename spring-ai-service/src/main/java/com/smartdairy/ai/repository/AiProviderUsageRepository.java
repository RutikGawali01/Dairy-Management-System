package com.smartdairy.ai.repository;

import com.smartdairy.ai.entity.AiProviderUsageEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AiProviderUsageRepository extends JpaRepository<AiProviderUsageEntity, String> {

    boolean existsByRequestIdAndServiceTypeAndAttemptNumber(
            String requestId,
            String serviceType,
            int attemptNumber
    );

    List<AiProviderUsageEntity> findByDairyIdOrderByCreatedAtDesc(String dairyId);
}

