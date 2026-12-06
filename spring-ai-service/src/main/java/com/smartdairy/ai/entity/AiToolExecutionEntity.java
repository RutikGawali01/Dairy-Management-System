package com.smartdairy.ai.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "ai_tool_executions",
        indexes = {
                @Index(name = "idx_ai_tool_conv_exec", columnList = "conversation_id, executed_at"),
                @Index(name = "idx_ai_tool_dairy_user", columnList = "dairy_id, user_id, executed_at")
        }
)
public class AiToolExecutionEntity {

    @Id
    @Column(length = 64)
    private String id;

    @Column(name = "conversation_id", length = 64)
    private String conversationId;

    @Column(name = "dairy_id", nullable = false, length = 64)
    private String dairyId;

    @Column(name = "user_id", nullable = false, length = 64)
    private String userId;

    @Column(name = "tool_name", nullable = false, length = 100)
    private String toolName;

    @Column(nullable = false, length = 64)
    private String domain;

    @Column(nullable = false, length = 100)
    private String action;

    @Column(nullable = false)
    private boolean success;

    @Column(name = "parameters_summary", columnDefinition = "TEXT")
    private String parametersSummary;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "executed_at", nullable = false, updatable = false)
    private Instant executedAt;

    @PrePersist
    void onCreate() {
        if (this.id == null) {
            this.id = UUID.randomUUID().toString();
        }
        if (this.executedAt == null) {
            this.executedAt = Instant.now();
        }
    }

    public String getId() {
        return id;
    }

    public String getConversationId() {
        return conversationId;
    }

    public void setConversationId(String conversationId) {
        this.conversationId = conversationId;
    }

    public String getDairyId() {
        return dairyId;
    }

    public void setDairyId(String dairyId) {
        this.dairyId = dairyId;
    }

    public String getUserId() {
        return userId;
    }

    public void setUserId(String userId) {
        this.userId = userId;
    }

    public String getToolName() {
        return toolName;
    }

    public void setToolName(String toolName) {
        this.toolName = toolName;
    }

    public String getDomain() {
        return domain;
    }

    public void setDomain(String domain) {
        this.domain = domain;
    }

    public String getAction() {
        return action;
    }

    public void setAction(String action) {
        this.action = action;
    }

    public boolean isSuccess() {
        return success;
    }

    public void setSuccess(boolean success) {
        this.success = success;
    }

    public String getParametersSummary() {
        return parametersSummary;
    }

    public void setParametersSummary(String parametersSummary) {
        this.parametersSummary = parametersSummary;
    }

    public String getErrorMessage() {
        return errorMessage;
    }

    public void setErrorMessage(String errorMessage) {
        this.errorMessage = errorMessage;
    }

    public Instant getExecutedAt() {
        return executedAt;
    }
}

