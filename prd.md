# PRD – Regulatory Intelligence Agent for Fuel Retailers

**Version:** 1.0
**Status:** Draft
**Date:** June 2026

## Executive Summary

Regulatory Intelligence Agent is an AI-powered compliance monitoring platform designed specifically for fuel retailers, gas stations, and hydrocarbon-related businesses operating in Mexico.

The platform continuously monitors official regulatory sources such as SAT, DOF, CRE, and SENER, identifies changes that may impact business operations, interprets those changes using AI, evaluates operational and fiscal risk, and converts regulatory updates into actionable tasks with supporting evidence.

---

# Vision

Create the operating system for regulatory intelligence in the Mexican hydrocarbon industry.

The platform should answer:

- What changed?
- Why does it matter?
- How does it affect my business?
- What should I do next?
- What evidence supports this recommendation?

---

# Product Goals

## Primary Goals

- Detect regulatory changes automatically
- Translate legal language into operational language
- Prioritize changes based on business impact
- Generate actionable recommendations
- Maintain evidence and audit history
- Reduce compliance risk

---

# System Architecture

```text
Government Sources
        |
        v
+----------------------+
| Crawling Layer       |
+----------------------+
        |
        v
+----------------------+
| Change Detection     |
+----------------------+
        |
        v
+----------------------+
| Document Processing  |
+----------------------+
        |
        v
+----------------------+
| Knowledge Base       |
+----------------------+
        |
        v
+----------------------+
| Agent Runtime        |
+----------------------+
        |
        v
+----------------------+
| Risk Evaluation      |
+----------------------+
        |
        v
+----------------------+
| Alerts & Tasks       |
+----------------------+
```

# Agent Architecture

## Design Principles

- Provider agnostic
- Tool driven
- Auditable
- Explainable
- Human review capable

## Runtime Flow

```text
Goal
  |
Planner
  |
Tool Execution
  |
Observation
  |
Reasoning
  |
Evaluation
  |
Final Recommendation
```

# LLM Provider Layer

Supported providers:

- OpenAI
- Anthropic
- Gemini
- OpenRouter
- Ollama
- vLLM
- LM Studio

```ts
interface LlmProvider {
  generate();
  stream();
  embed();
}
```

# Tool Registry

Core tools:

- crawl_url
- crawl_site
- download_document
- extract_text
- compare_documents
- classify_regulation
- evaluate_risk
- search_knowledge_base
- create_alert
- create_task
- notify_user
- save_evidence

# Knowledge Base

Stores:

- Documents
- Snapshots
- Chunks
- Embeddings
- Obligations
- Alerts
- Evidence

# Change Detection

Each asset receives:

- Hash
- Version
- Publication Date
- Source
- Classification
- Diff Report

Methods:

- Hash comparison
- Structural diff
- Semantic diff
- Metadata monitoring

# Compliance Intelligence

Converts regulations into:

- Business impact
- Risk scoring
- Recommended actions
- Evidence-backed alerts

# Risk Scoring

- Fiscal Risk
- Operational Risk
- Legal Risk
- Urgency
- Confidence

Overall:

- Low
- Medium
- High
- Critical

# Human Review Workflow

```text
Agent Alert
      |
Human Review
      |
Approve / Reject
      |
Task Creation
```

# Agent REPL

```bash
agent repl
```

Examples:

```text
run daily-scan
show alerts
inspect document
replay run
evaluate alert
search obligations
compare versions
```

# Technical Stack

- Node.js
- TypeScript
- Crawlee
- Playwright
- PostgreSQL
- pgvector
- Redis
- BullMQ
- S3 Compatible Storage
- Next.js

# Repository Structure

```text
/apps
  api
  dashboard
  worker
  cli

/packages
  agent-runtime
  crawler
  llm-providers
  tool-registry
  knowledge-base
  schemas
  prompts
  evaluators
  shared
```

# MVP Roadmap

## Phase 1
- Crawlers
- Change Detection
- Evidence Storage

## Phase 2
- AI Classification
- Summaries
- Risk Scoring

## Phase 3
- Tasks
- Notifications
- Dashboard

## Phase 4
- Multi-Tenant SaaS
- Billing
- Organizations
- Roles

# Long-Term Vision

Become the regulatory intelligence platform for fuel retailers in Latin America, starting with Mexico and expanding into broader compliance domains.
