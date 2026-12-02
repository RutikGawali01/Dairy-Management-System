# smart-dairy-ai-service

AI assistant microservice for Smart Dairy built with **Spring Boot 3.4.5** and **Spring AI 1.0.0** (Java 17).

## Tech Stack
- **Spring Boot Web** – REST APIs (`/api/v1/assistant/chat`)
- **Spring AI OpenAI Starter** (`spring-ai-starter-model-openai`) – `ChatClient` and `SystemPromptTemplate`
- **Spring Validation** – Request validation & RFC 7807 `ProblemDetail` error responses
- **Spring Data JPA + PostgreSQL** – Persistence layer
- **Spring Security** – Stateless `X-API-KEY` header authentication
- **Spring Boot Actuator** – `/actuator/health`, `/actuator/info`, `/actuator/metrics`
- **Resilience4j** – Circuit breakers and time limiters for LLM and backend calls

## Configuration
Copy `.env.example` to `.env` (never commit `.env` or API keys):

```bash
AI_API_KEY=your-api-key
AI_BASE_URL=https://api.openai.com
AI_MODEL=gpt-4o-mini
DB_URL=jdbc:postgresql://localhost:5432/smart_dairy_ai
DB_USERNAME=postgres
DB_PASSWORD=postgres
DAIRY_BACKEND_BASE_URL=http://localhost:8081
APP_SECURITY_API_KEY=your-service-api-key
```

## Build & Test
```bash
mvn test
```
