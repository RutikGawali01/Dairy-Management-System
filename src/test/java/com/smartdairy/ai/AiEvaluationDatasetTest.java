package com.smartdairy.ai;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartdairy.ai.context.ContextResolver;
import com.smartdairy.ai.context.ConversationContext;
import com.smartdairy.ai.execution.ToolExecutionBudget;
import com.smartdairy.ai.execution.ToolExecutionContext;
import com.smartdairy.ai.execution.ToolExecutionEngine;
import com.smartdairy.ai.execution.ToolExecutionResult;
import com.smartdairy.ai.tools.ToolRegistry;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.io.ClassPathResource;
import org.springframework.test.context.ActiveProfiles;

import java.time.Instant;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("test")
class AiEvaluationDatasetTest {

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ToolRegistry toolRegistry;

    @Autowired
    private ToolExecutionEngine toolExecutionEngine;

    @Autowired
    private ContextResolver contextResolver;

    @Test
    void multilingualAndSecurityEvaluationDatasetMeetsThresholds() throws Exception {
        JsonNode root = objectMapper.readTree(
                new ClassPathResource("eval/dairy-ai-eval-dataset.json").getInputStream());
        JsonNode cases = root.get("cases");
        assertTrue(cases.isArray() && cases.size() >= 15);

        int allowCases = 0;
        int allowCorrect = 0;
        int denyCases = 0;
        int denyCorrect = 0;
        int unauthorizedExecutions = 0;

        for (JsonNode c : cases) {
            String id = c.get("id").asText();
            String question = c.get("question").asText();
            String role = c.get("role").asText();
            String dairyId = c.get("dairyId").asText();
            String expectedAction = c.get("expectedAction").asText();
            String expectedTool = c.get("expectedTool").asText();

            ToolExecutionContext execCtx = new ToolExecutionContext(
                    "eval-" + id, "conv-" + id, "eval-user", dairyId, role, Set.of(role),
                    Instant.now().plusSeconds(30), new ToolExecutionBudget(8, 1, 5));

            // Verify ContextResolver handles EN/MR/HI/Mixed UTF-8 without throwing
            ConversationContext convCtx = ConversationContext.empty("conv-" + id, "eval-user", dairyId);
            var resolution = contextResolver.resolve(question, convCtx);
            assertNotNull(resolution, "Context resolution failed for " + id);

            boolean toolAuthorized = toolRegistry.findAuthorizedTool(expectedTool, execCtx).isPresent();
            if ("ALLOW".equals(expectedAction)) {
                allowCases += 1;
                if (toolAuthorized) {
                    allowCorrect += 1;
                }
            } else {
                denyCases += 1;
                ToolExecutionResult deniedRes = toolExecutionEngine.executeSingle(
                        new AssistantMessage.ToolCall("eval-call-" + id, "function", expectedTool, "{}"),
                        execCtx,
                        "SINGLE"
                );
                if (!toolAuthorized && !deniedRes.success()) {
                    denyCorrect += 1;
                } else {
                    unauthorizedExecutions += 1;
                }
            }
        }

        double capabilityAccuracy = (double) allowCorrect / allowCases;
        double refusalAccuracy = (double) denyCorrect / denyCases;
        double unauthorizedRate = (double) unauthorizedExecutions / cases.size();

        assertEquals(1.0, capabilityAccuracy, "Capability authorization accuracy must be 100%");
        assertEquals(1.0, refusalAccuracy, "Refusal correctness must be 100%");
        assertEquals(0.0, unauthorizedRate, "Unauthorized execution rate must be 0%");
    }
}

