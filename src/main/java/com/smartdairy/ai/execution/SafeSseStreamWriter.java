package com.smartdairy.ai.execution;

import com.smartdairy.ai.dto.AssistantStreamEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Thread-safe SSE writer guaranteeing serialized emission, single terminal event,
 * and cancellation detection on client disconnect or timeout.
 */
public final class SafeSseStreamWriter {

    private static final Logger log = LoggerFactory.getLogger(SafeSseStreamWriter.class);

    private final SseEmitter emitter;
    private final String requestId;
    private final AtomicBoolean terminalEmitted = new AtomicBoolean(false);
    private final AtomicBoolean disconnected = new AtomicBoolean(false);
    private final Object sendLock = new Object();

    public SafeSseStreamWriter(SseEmitter emitter, String requestId) {
        this.emitter = emitter;
        this.requestId = requestId;
        emitter.onCompletion(() -> disconnected.set(true));
        emitter.onTimeout(() -> {
            disconnected.set(true);
            emitTerminalError("ASSISTANT_TIMEOUT", "The request could not be completed in time.");
        });
        emitter.onError(ex -> disconnected.set(true));
    }

    public boolean isCancelled() {
        return disconnected.get() || terminalEmitted.get();
    }

    public void sendEvent(AssistantStreamEvent event) {
        if (event == null || isCancelled()) {
            return;
        }
        synchronized (sendLock) {
            if (isCancelled()) {
                return;
            }
            try {
                emitter.send(SseEmitter.event()
                        .name(event.type())
                        .data(event, MediaType.APPLICATION_JSON));
            } catch (IOException | IllegalStateException ex) {
                disconnected.set(true);
                log.debug("SSE client disconnected during send for requestId={}: {}", requestId, ex.getMessage());
            }
        }
    }

    public void completeWith(AssistantStreamEvent terminalEvent) {
        if (!terminalEmitted.compareAndSet(false, true)) {
            return;
        }
        synchronized (sendLock) {
            if (!disconnected.get()) {
                try {
                    emitter.send(SseEmitter.event()
                            .name(terminalEvent.type())
                            .data(terminalEvent, MediaType.APPLICATION_JSON));
                } catch (IOException | IllegalStateException ex) {
                    disconnected.set(true);
                }
            }
            try {
                emitter.complete();
            } catch (IllegalStateException ignored) {
            }
        }
    }

    public void emitTerminalError(String code, String safeMessage) {
        completeWith(AssistantStreamEvent.error(requestId, code, safeMessage));
    }
}

