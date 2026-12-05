package com.smartdairy.ai;

import com.smartdairy.ai.dto.AssistantStreamEvent;
import com.smartdairy.ai.execution.SafeSseStreamWriter;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AssistantStreamingTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void streamEndpointRejectsUnauthenticatedRequests() throws Exception {
        mockMvc.perform(post("/api/assistant/chat/stream")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"message\":\"Show today's milk collection\"}"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void progressMessagesAreSanitizedAndNeverExposeInternalArgs() {
        AssistantStreamEvent started = AssistantStreamEvent.toolStarted("req-1", "collection");
        assertEquals("TOOL_STARTED", started.type());
        assertEquals("Retrieving collection records...", started.message());
        assertNull(started.data());

        AssistantStreamEvent err = AssistantStreamEvent.error("req-1", "ASSISTANT_TIMEOUT", "The request could not be completed in time.");
        assertEquals("ERROR", err.type());
        assertEquals("ASSISTANT_TIMEOUT", err.code());
        assertFalse(err.isComplete());
    }

    @Test
    void safeSseStreamWriterPreventsEventsAfterTerminalCompletion() {
        SseEmitter emitter = new SseEmitter(5000L);
        SafeSseStreamWriter writer = new SafeSseStreamWriter(emitter, "req-stream-1");

        assertFalse(writer.isCancelled());
        writer.sendEvent(AssistantStreamEvent.requestAccepted("req-stream-1", "conv-1"));
        writer.completeWith(AssistantStreamEvent.responseCompleted(
                "req-stream-1", "conv-1", "COMPLETED", true, null, null
        ));

        assertTrue(writer.isCancelled());
        // Subsequent terminal/non-terminal calls must be no-ops without throwing
        assertDoesNotThrow(() -> writer.sendEvent(AssistantStreamEvent.textDelta("req-stream-1", "late")));
        assertDoesNotThrow(() -> writer.emitTerminalError("ASSISTANT_ERROR", "late error"));
    }
}

