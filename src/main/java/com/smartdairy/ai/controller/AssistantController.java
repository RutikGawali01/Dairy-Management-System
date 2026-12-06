package com.smartdairy.ai.controller;

import com.smartdairy.ai.client.TenantContext;
import com.smartdairy.ai.dto.AssistantRequest;
import com.smartdairy.ai.dto.AssistantResponse;
import com.smartdairy.ai.dto.ConversationDetailDto;
import com.smartdairy.ai.dto.ConversationSummaryDto;
import com.smartdairy.ai.dto.UpdateConversationRequest;
import com.smartdairy.ai.execution.ExecutionProperties;
import com.smartdairy.ai.execution.SafeSseStreamWriter;
import com.smartdairy.ai.service.AssistantService;
import com.smartdairy.ai.service.ConversationService;
import com.smartdairy.ai.voice.AudioCacheService;
import com.smartdairy.ai.voice.SpeechService;
import com.smartdairy.ai.voice.VoiceAssistantService;
import com.smartdairy.ai.voice.dto.SpeechRequest;
import com.smartdairy.ai.voice.dto.SpeechResponse;
import com.smartdairy.ai.voice.dto.VoiceAssistantResponse;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * REST endpoints for Smart Dairy AI chat and conversation management.
 */
@RestController
@RequestMapping("/api/assistant")
public class AssistantController {

    private static final java.util.regex.Pattern VALID_REQUEST_ID = java.util.regex.Pattern.compile("^[a-zA-Z0-9._-]{1,64}$");

    private final AssistantService assistantService;
    private final ConversationService conversationService;
    private final VoiceAssistantService voiceAssistantService;
    private final SpeechService speechService;
    private ExecutionProperties executionProperties;

    public AssistantController(AssistantService assistantService,
                               ConversationService conversationService,
                               VoiceAssistantService voiceAssistantService,
                               SpeechService speechService) {
        this.assistantService = assistantService;
        this.conversationService = conversationService;
        this.voiceAssistantService = voiceAssistantService;
        this.speechService = speechService;
    }

    @Autowired(required = false)
    public void setExecutionProperties(ExecutionProperties executionProperties) {
        this.executionProperties = executionProperties;
    }

    @PostMapping(value = "/voice", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public CompletableFuture<ResponseEntity<VoiceAssistantResponse>> voice(
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestHeader(value = "X-USER-ROLE", required = false) String headerRole,
            @RequestHeader(value = "X-Request-ID", required = false) String requestId,
            @RequestPart("audio") MultipartFile audio,
            @RequestParam(value = "language", required = false) String language,
            @RequestParam(value = "conversationId", required = false) String conversationId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId,
            @RequestParam(value = "confirmed", defaultValue = "false") boolean confirmed) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        String resolvedRole = StringUtils.hasText(headerRole) ? headerRole.trim().toUpperCase() : TenantContext.DEFAULT_ROLE;
        String resolvedRequestId = resolveRequestId(requestId);
        TenantContext.setContext(dairyId, userId, resolvedRole, conversationId);
        TenantContext.setRequestId(resolvedRequestId);
        try {
            return voiceAssistantService
                    .processVoice(audio, language, dairyId, userId, conversationId, confirmed)
                    .thenApply(resp -> ResponseEntity.ok()
                            .header("X-Request-ID", resolvedRequestId)
                            .body(resp));
        } finally {
            TenantContext.clear();
        }
    }

    @PostMapping("/speech")
    public ResponseEntity<SpeechResponse> generateSpeech(
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId,
            @Valid @RequestBody SpeechRequest request) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        return ResponseEntity.ok(speechService.generateSpeech(
                request.text(),
                request.language(),
                request.voice(),
                dairyId,
                userId
        ));
    }

    @GetMapping(value = "/speech/audio/{audioId}", produces = "audio/mpeg")
    public ResponseEntity<byte[]> streamSpeechAudio(
            @PathVariable String audioId,
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        AudioCacheService.CachedAudio audio = speechService.getAuthorizedAudio(audioId, dairyId, userId);

        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("audio/mpeg"))
                .contentLength(audio.bytes().length)
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"response.mp3\"")
                .body(audio.bytes());
    }

    @PostMapping(value = "/chat/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter chatStream(
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestHeader(value = "X-USER-ROLE", required = false) String headerRole,
            @RequestHeader(value = "X-Request-ID", required = false) String requestId,
            @Valid @RequestBody AssistantRequest request,
            HttpServletResponse servletResponse) {
        String resolvedRole = StringUtils.hasText(headerRole) ? headerRole.trim().toUpperCase() : TenantContext.DEFAULT_ROLE;
        String resolvedRequestId = resolveRequestId(requestId);
        String dairyId = StringUtils.hasText(headerDairyId) ? headerDairyId : request.tenantId();
        String userId = StringUtils.hasText(headerUserId) ? headerUserId : request.userId();

        servletResponse.setHeader("X-Request-ID", resolvedRequestId);
        servletResponse.setHeader("X-Accel-Buffering", "no");
        servletResponse.setHeader("Cache-Control", "no-cache, no-transform");

        long timeoutMs = executionProperties != null
                ? executionProperties.getOverallTimeout().toMillis() + 2000L
                : 32_000L;
        SseEmitter emitter = new SseEmitter(timeoutMs);
        SafeSseStreamWriter writer = new SafeSseStreamWriter(emitter, resolvedRequestId);

        AssistantRequest resolved = new AssistantRequest(
                request.message(),
                dairyId,
                request.conversationId(),
                userId,
                request.voiceOutputMode(),
                request.language(),
                request.voice()
        );
        assistantService.chatStream(resolved, writer, resolvedRole, resolvedRequestId);
        return emitter;
    }

    @PostMapping("/chat")
    public CompletableFuture<ResponseEntity<AssistantResponse>> chat(
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestHeader(value = "X-USER-ROLE", required = false) String headerRole,
            @RequestHeader(value = "X-Request-ID", required = false) String requestId,
            @Valid @RequestBody AssistantRequest request) {
        String resolvedRole = StringUtils.hasText(headerRole) ? headerRole.trim().toUpperCase() : TenantContext.DEFAULT_ROLE;
        String resolvedRequestId = resolveRequestId(requestId);
        String dairyId = StringUtils.hasText(headerDairyId) ? headerDairyId : request.tenantId();
        String userId = StringUtils.hasText(headerUserId) ? headerUserId : request.userId();

        TenantContext.setContext(dairyId, userId, resolvedRole, request.conversationId());
        TenantContext.setRequestId(resolvedRequestId);

        AssistantRequest resolved = new AssistantRequest(
                request.message(),
                dairyId,
                request.conversationId(),
                userId,
                request.voiceOutputMode(),
                request.language(),
                request.voice()
        );
        try {
            return assistantService.chat(resolved)
                    .thenApply(resp -> ResponseEntity.ok()
                            .header("X-Request-ID", resolvedRequestId)
                            .body(resp));
        } finally {
            TenantContext.clear();
        }
    }

    @GetMapping("/conversations")
    public ResponseEntity<List<ConversationSummaryDto>> listConversations(
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        return ResponseEntity.ok(conversationService.listConversations(dairyId, userId));
    }

    @GetMapping("/conversations/{id}")
    public ResponseEntity<ConversationDetailDto> getConversation(
            @PathVariable String id,
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        return ResponseEntity.ok(conversationService.getConversation(id, dairyId, userId));
    }

    @PatchMapping("/conversations/{id}")
    public ResponseEntity<ConversationSummaryDto> renameConversation(
            @PathVariable String id,
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId,
            @Valid @RequestBody UpdateConversationRequest request) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        return ResponseEntity.ok(conversationService.renameConversation(id, dairyId, userId, request.title()));
    }

    @DeleteMapping("/conversations/{id}")
    public ResponseEntity<Void> deleteConversation(
            @PathVariable String id,
            @RequestHeader(value = "X-DAIRY-ID", required = false) String headerDairyId,
            @RequestHeader(value = "X-USER-ID", required = false) String headerUserId,
            @RequestParam(value = "tenantId", required = false) String paramDairyId,
            @RequestParam(value = "userId", required = false) String paramUserId) {
        String dairyId = resolveValue(headerDairyId, paramDairyId, "default");
        String userId = resolveValue(headerUserId, paramUserId, TenantContext.DEFAULT_USER_ID);
        conversationService.deleteConversation(id, dairyId, userId);
        return ResponseEntity.noContent().build();
    }

    private static String resolveRequestId(String incoming) {
        if (StringUtils.hasText(incoming)) {
            String trimmed = incoming.trim();
            if (VALID_REQUEST_ID.matcher(trimmed).matches()) {
                return trimmed;
            }
        }
        return java.util.UUID.randomUUID().toString();
    }

    private static String resolveValue(String header, String param, String fallback) {
        if (StringUtils.hasText(header)) return header.trim();
        if (StringUtils.hasText(param)) return param.trim();
        return fallback;
    }
}
