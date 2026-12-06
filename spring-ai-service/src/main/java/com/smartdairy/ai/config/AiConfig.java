package com.smartdairy.ai.config;

import com.smartdairy.ai.execution.ExecutionProperties;
import com.smartdairy.ai.service.JpaChatMemoryRepository;
import com.smartdairy.ai.usage.ProviderPricingProperties;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.memory.ChatMemory;
import org.springframework.ai.chat.memory.MessageWindowChatMemory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.util.concurrent.ThreadPoolExecutor;

/**
 * Core Spring AI, ChatMemory, bounded tool executor, and HTTP client configuration.
 */
@Configuration
@EnableConfigurationProperties({ExecutionProperties.class, ProviderPricingProperties.class})
public class AiConfig {

    @Bean
    public ChatMemory chatMemory(
            JpaChatMemoryRepository jpaChatMemoryRepository,
            @Value("${smartdairy.memory.max-messages:10}") int maxMessages) {
        return MessageWindowChatMemory.builder()
                .chatMemoryRepository(jpaChatMemoryRepository)
                .maxMessages(maxMessages)
                .build();
    }

    @Bean
    public ChatClient chatClient(ChatClient.Builder chatClientBuilder) {
        return chatClientBuilder.build();
    }

    @Bean
    public RestClient dairyBackendRestClient(
            @Value("${smartdairy.backend.base-url:http://localhost:5000}") String baseUrl,
            ExecutionProperties executionProperties) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory() {
            @Override
            protected void prepareConnection(java.net.HttpURLConnection connection, String httpMethod)
                    throws java.io.IOException {
                super.prepareConnection(connection, httpMethod);
                connection.setInstanceFollowRedirects(false);
            }
        };
        requestFactory.setConnectTimeout(Duration.ofSeconds(3));
        requestFactory.setReadTimeout(executionProperties.getBackendRequestTimeout());

        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(requestFactory)
                .build();
    }

    @Bean(name = "toolExecutionExecutor")
    public ThreadPoolTaskExecutor toolExecutionExecutor(ExecutionProperties executionProperties) {
        int maxParallel = executionProperties.getMaxParallelTools();
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(maxParallel);
        executor.setMaxPoolSize(maxParallel);
        executor.setQueueCapacity(maxParallel * 8);
        executor.setThreadNamePrefix("ai-tool-exec-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.AbortPolicy());
        executor.initialize();
        return executor;
    }
}
