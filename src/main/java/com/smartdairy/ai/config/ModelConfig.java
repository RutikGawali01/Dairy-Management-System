package com.smartdairy.ai.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;

/**
 * Holds LLM model settings and prompt template resources.
 */
@Configuration
public class ModelConfig {

    @Value("${spring.ai.openai.chat.options.model:gpt-4o-mini}")
    private String modelName;

    @Value("${spring.ai.openai.chat.options.temperature:0.2}")
    private double temperature;

    @Value("classpath:prompts/dairy-assistant.st")
    private Resource dairyAssistantPromptResource;

    public String getModelName() {
        return modelName;
    }

    public double getTemperature() {
        return temperature;
    }

    public Resource getDairyAssistantPromptResource() {
        return dairyAssistantPromptResource;
    }
}

