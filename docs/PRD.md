# Product Requirements Document (PRD)
## Smart Dairy AI Assistant (`smart-dairy-ai-service`) — Phase 0: Requirement Analysis & AI Architecture

**Version:** 1.0  
**Date:** 2026-12-02  
**Target Dairy Platform:** `D:\MERN Stack Projects\crazzy`  
**AI Microservice:** `D:\Spring Boot Projects\smart-dairy-ai-service`

---

## 1. Overview & Objectives

The **Smart Dairy AI Assistant** is an AI-powered operational copilot for dairy collection centers and farm administrators. It enables staff and managers to query live dairy data, analyze operational trends, and initiate controlled workflows using natural language (text and future voice input) without bypassing existing business rules, validations, or financial controls.

### 1.1 Tech Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **AI Agent Service** | **Java 17, Spring Boot 3.4.5, Spring AI 1.0.0** (`ChatClient`, `SystemPromptTemplate`), **Resilience4j**, **Spring Security** | Intent understanding, prompt orchestration, tool calling, guardrails, timeouts, circuit breaking, and AI audit/conversation persistence |
| **Core Dairy Backend** | **Node.js, Express 5, TypeScript, Prisma ORM** (`D:\MERN Stack Projects\crazzy\backend`) | Authoritative business logic, validations, rate-chart calculations, ledger/settlement rules, and PostgreSQL writes |
| **Database** | **PostgreSQL** | Primary business database (managed by Node.js/Prisma) and AI service persistence (conversation logs, audit trail, confirmation tokens) |
| **Frontend** | **React 19, TypeScript, Vite, TanStack Query, Zustand, Tailwind CSS** (`D:\MERN Stack Projects\crazzy\frontend`) | Chat/assistant UI, confirmation modals for write/financial actions, and operational dashboards |
| **LLM Provider** | **OpenAI-compatible Chat Model** (configurable via `AI_API_KEY`, `AI_BASE_URL`, `AI_MODEL`) | Natural language reasoning and structured tool-call generation |

---

## 2. AI Feature Specification

All assistant capabilities are divided into four categories with strict permission boundaries:

| Category | Description | Examples | Permission Level |
| :--- | :--- | :--- | :--- |
| **Information Retrieval** | Real-time lookup of operational records and summaries | Today's milk collection, farmer details, feed stock | **Read** |
| **Business Analytics** | Aggregations, comparisons, and trend insights | Monthly expenses, collection trends, profit/loss | **Read** |
| **Business Operations** | Creating or updating day-to-day operational records via backend APIs | Add milk collection entry, add expense | **Write + Confirmation** |


---

## 3. Initial Supported Commands

### 3.1 Collection (`milkEntry` / `rateChart`)
- *How much milk was collected today?*
- *Show yesterday's collection.*
- *Show collection for farmer 105.*
- *Which farmers supplied the most milk?*

### 3.2 Farmers (`customer` / `Advance`)
- *Find farmer 105.*
- *Show farmer's ledger.*
- *How much advance does this farmer have?*

### 3.3 Payments (`billing` / `settlement`)
- *Show pending farmer payments.*
- *Show payment history.*
- *How much did we pay this month?*

### 3.4 Feed (`foodDealers` / `foodPurchases` / `foodSales`)
- *Show available feed stock.*
- *Which farmers purchased feed?*
- *Show feed sales this month.*

### 3.5 Expenses (`Admin` / expense tracking)
- *Show today's expenses.*
- *Show monthly expenses.*
- *Which expense category has the highest spending?*

### 3.6 Analytics
- *Show daily milk collection trends.*
- *Compare this month with last month.*
- *Show dairy profit/loss.*

---

## 4. Read/Write Tool Matrix

All tools executed by Spring AI **must** call the Node.js backend REST APIs—never PostgreSQL business tables directly.

| Tool Name | Category | Mode | Target Backend Module (`crazzy/backend`) | Confirmation Required |
| :--- | :--- | :--- | :--- | :--- |
| `getDailyCollectionSummary` | Information Retrieval | **Read** | `milkEntry` | No |
| `getFarmerCollectionHistory` | Information Retrieval | **Read** | `milkEntry` | No |
| `getTopMilkSuppliers` | Business Analytics | **Read** | `milkEntry` | No |
| `findFarmerByCodeOrName` | Information Retrieval | **Read** | `customer` | No |
| `getFarmerLedger` | Information Retrieval | **Read** | `customer`, `billing`, `Advance` | No |
| `getFarmerAdvanceBalance` | Information Retrieval | **Read** | `Advance` | No |
| `getPendingPayments` | Information Retrieval | **Read** | `billing`, `settlement` | No |
| `getPaymentHistory` | Information Retrieval | **Read** | `settlement` | No |
| `getMonthlyPayoutTotal` | Business Analytics | **Read** | `settlement` | No |
| `getFeedStock` | Information Retrieval | **Read** | `foodPurchases`, `foodSales` | No |
| `getFeedSalesSummary` | Business Analytics | **Read** | `foodSales` | No |
| `getExpenseSummary` | Business Analytics | **Read** | `Admin` / expenses | No |
| `getCollectionTrends` | Business Analytics | **Read** | `milkEntry` | No |
| `getProfitLossSummary` | Business Analytics | **Read** | `milkEntry`, `settlement`, `foodSales`, expenses | No |
| `createMilkCollectionEntry` | Business Operations | **Write** | `milkEntry` + `rateChart` | **Yes (User Confirmation)** |
| `createExpenseEntry` | Business Operations | **Write** | `Admin` / expenses | **Yes (User Confirmation)** |
| `recordFarmerPayment` | Financial Operations | **Restricted Write** | `settlement` | **Yes (Explicit Approval + Auth)** |
| `reverseTransaction` | Financial Operations | **Restricted Write** | `settlement` / `billing` | **Yes (Explicit Admin Approval + Audit Reason)** |

---

## 5. Permission Matrix

| Role | Information Retrieval (Read) | Business Analytics (Read) | Business Operations (Write + Confirmation) | Financial Operations (Restricted + Explicit Approval) |
| :--- | :---: | :---: | :---: | :---: |
| **Collection Center Operator** | Allowed | Limited (center-level) | Allowed (with confirmation step) | **Denied** |
| **Dairy Manager / Accountant** | Allowed | Allowed | Allowed (with confirmation step) | Allowed (with explicit approval + re-auth/OTP) |
| **System Admin / Owner** | Allowed | Allowed | Allowed (with confirmation step) | Allowed (with explicit approval + audit log) |
| **AI Service (Autonomous)** | Allowed (via scoped service token) | Allowed (via scoped service token) | **Never autonomous** (requires human confirmation) | **Never autonomous** (requires explicit human approval) |

---

## 6. Operational Restrictions & Guardrails

1. **No Validation Bypass:** The AI cannot bypass existing business validations (e.g., milk fat/SNF bounds, rate chart rules, negative stock checks, or duplicate entry checks enforced by Node.js/Zod/Prisma).
2. **No Direct Business DB Writes:** The AI service cannot directly insert, update, or delete PostgreSQL business tables. All business reads/writes must go through the Node.js backend API.
3. **No Hallucinated Data:** The AI cannot invent farmer IDs, milk quantities, ledger balances, or financial figures. If backend data is unavailable or empty, it must state so explicitly.
4. **No Autonomous Settlements:** The AI cannot finalize a billing settlement autonomously.
5. **No Unauthorized Reversals:** The AI cannot reverse financial transactions without explicit human authorization and an audited reason.
6. **Ambiguous Voice/Text Rejection:** The AI cannot execute any write or financial operation based on ambiguous voice transcription or unclear entity references (e.g., unresolved farmer ID or missing units); it must ask for clarification first.

---

## 7. Architecture Diagram



```text
+-------------------+       REST + JWT (CRUD)       +-----------------------------------+
|  React Frontend   | ----------------------------> |  Node.js Backend (Express + Prisma)|
|  (Vite, :5173)    |                               |  (:5000)                          |
+-------------------+                               +-----------------------------------+
         |                                              ^                       |
         | POST /api/assistant/chat                     | REST APIs             | Transactional
         | (X-API-KEY)                                  | + Resilience4j        | Business Logic
         v                                              |                       v
+-------------------+     ChatClient + Tools     +--------------+      +------------------+
| Spring AI Service | -------------------------> |  OpenRouter  |      | Supabase Postgres|
| (:8080)           |                            |  LLM API     |      | (Business DB)    |
+-------------------+                            +--------------+      +------------------+
         |
         | Conversations & Audit
         v
+------------------+
| Supabase Postgres|
| (AI Schema)      |
+------------------+
```

---

## 8. API Contract Draft

### 8.1 Chat Endpoint (Implemented in Phase 1)
`POST /api/assistant/chat`

**Headers:**
- `Content-Type: application/json`
- `X-API-KEY: <service-api-key>`

**Request:**
```json
{
  "message": "How much milk was collected today?",
  "tenantId": "dairy-01",
  "conversationId": "conv-123"
}
```
*(Only `message` is required; `tenantId` and `conversationId` are optional.)*

**Response (`200 OK`):**
```json
{
  "response": "Today's total milk collection is 1,245.5 L across 48 farmers.",
  "status": "COMPLETED"
}
```

### 8.2 Pending Confirmation Response (Planned for Write / Financial Tools)
When an operation requires confirmation or explicit approval, the assistant returns a structured pending action instead of executing immediately:

```json
{
  "response": "Please confirm: Add 18.5 L morning cow milk (Fat 4.2, SNF 8.5) for Farmer 105?",
  "status": "CONFIRMATION_REQUIRED",
  "pendingAction": {
    "actionId": "act-9f8c2a",
    "category": "BUSINESS_OPERATION",
    "tool": "createMilkCollectionEntry",
    "summary": "Add 18.5 L milk entry for Farmer 105",
    "expiresAt": "2026-12-02T10:35:00Z"
  }
}
```

### 8.3 Confirmation Endpoint (Planned)
`POST /api/assistant/confirm`

```json
{
  "actionId": "act-9f8c2a",
  "approved": true,
  "approvalReason": "Verified by operator"
}
```

### 8.4 Error Response Contract (RFC 7807 `ProblemDetail`)
All `4xx`/`5xx` errors (`400`, `401`, `503`, `504`, `500`) follow a consistent `ProblemDetail` payload:

```json
{
  "title": "Validation Failed",
  "status": 400,
  "detail": "message: message must not be blank",
  "instance": "/api/assistant/chat",
  "timestamp": "2026-12-02T10:30:00Z"
}
```

