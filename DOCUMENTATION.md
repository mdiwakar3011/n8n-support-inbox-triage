# Support Inbox Triage Automation — Complete Guide

> **Project:** Purple Merit Technologies — N8N Automation Specialist Assessment
> **Instance:** `https://stosgp.app.n8n.cloud`
> **Deadline:** April 4, 2026, 6 PM IST

---

## Table of Contents

1. [What Was Expected](#1-what-was-expected)
2. [What Was Built](#2-what-was-built)
3. [System Architecture](#3-system-architecture)
4. [Workflow 1 — Main Triage Workflow](#4-workflow-1--main-triage-workflow)
5. [Workflow 2 — Daily Summary Workflow](#5-workflow-2--daily-summary-workflow)
6. [How to Send a Ticket (Input)](#6-how-to-send-a-ticket-input)
7. [What You Get Back (Output)](#7-what-you-get-back-output)
8. [Where Data is Stored](#8-where-data-is-stored)
9. [Slack Notifications](#9-slack-notifications)
10. [Classification Logic](#10-classification-logic)
11. [Error Handling](#11-error-handling)
12. [Testing the System](#12-testing-the-system)
13. [Custom Node — TicketClassifierNode](#13-custom-node--ticketclassifiernode)

---

## 1. What Was Expected

The assessment asked for a **production-ready Support Inbox Triage Automation** built in n8n Cloud with these requirements:

| Requirement | Details |
|---|---|
| Webhook intake | Accept support tickets via HTTP POST |
| Field validation | Check all required fields are present and valid |
| Idempotency | Reject duplicate tickets (same `ticketId`) |
| Ticket classification | Auto-categorise into billing / bug / feature_request / general |
| Priority scoring | Assign high / medium / low priority based on keywords |
| Slack notifications | Route to different Slack channels based on category + priority |
| Google Sheets logging | Log every ticket to a spreadsheet |
| Daily summary | Cron job at 8 AM that sends a daily stats summary to Slack |
| Error handling | Catch failures and log them to a separate sheet |
| Custom TypeScript node | Build a `TicketClassifierNode` implementing the n8n `INodeType` interface |

---

## 2. What Was Built

### Two fully deployed, published n8n workflows:

| Workflow | ID | Status | URL |
|---|---|---|---|
| Support Inbox Triage — Main Workflow | `2WP9vqNhfVnE3Cao` | ✅ Active | `stosgp.app.n8n.cloud/workflow/2WP9vqNhfVnE3Cao` |
| Support Inbox Triage — Daily Summary | `tx631qusFXzviDzc` | ✅ Active | `stosgp.app.n8n.cloud/workflow/tx631qusFXzviDzc` |

### Supporting infrastructure:

| Component | Details |
|---|---|
| Google Sheet | **Support Inbox Triage — Log** (ID: `1kx9DtUT2F-4RqXm2cAjSUs-K_-NSDThOvK6p9Xqr3og`) |
| Slack App | **Support Inbox Triage** — workspace: Support Triage Demo |
| Slack Webhook | Stored as n8n variable `$vars.SLACK_WEBHOOK_URL` |
| Custom Node | `TicketClassifierNode.node.ts` (TypeScript, implements `INodeType`) |

---

## 3. System Architecture

```
SENDER (you / your app)
        │
        │  POST /webhook/support-ticket
        ▼
┌─────────────────────────────────────────────────────────────┐
│              MAIN WORKFLOW (runs on every ticket)           │
│                                                             │
│  [Webhook] → [Validate + Deduplicate] → [Route]            │
│                                              │              │
│                              ┌───────────────┼──────────┐  │
│                              ▼               ▼          ▼  │
│                         400 Error    Duplicate OK   New ✓  │
│                                                      │      │
│                                              [Classify]     │
│                                                      │      │
│                                         [Mark Processed]   │
│                                           │         │      │
│                              [Google Sheets]   [Route]     │
│                                               ↙ ↙ ↙ ↙     │
│                           urgent  bugs  features  general  │
│                              │     │       │         │     │
│                           [Slack][Slack][Slack]   [Slack]  │
│                                        │                   │
│                               [Respond 200]                │
└─────────────────────────────────────────────────────────────┘

Every day at 8 AM:
┌─────────────────────────────────────────────────────────────┐
│              DAILY SUMMARY WORKFLOW                         │
│                                                             │
│  [Schedule 8AM] → [Read Sheets] → [Generate Report]        │
│                                          │                  │
│                                    [Post to Slack]          │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. Workflow 1 — Main Triage Workflow

**Webhook URL (production):**
```
POST https://stosgp.app.n8n.cloud/webhook/support-ticket
```

**Webhook URL (testing only — does not require workflow to be active):**
```
POST https://stosgp.app.n8n.cloud/webhook-test/support-ticket
```

### Node-by-node breakdown

#### Node 1 — Webhook — Intake
- Listens on `POST /webhook/support-ticket`
- Accepts raw JSON body
- Passes everything to the next node

#### Node 2 — Validate & Idempotency Check
This is a Code node (JavaScript) that does three things:

**Step 1 — Required fields check:**
All 6 fields must be present and non-empty:
```
ticketId, name, email, subject, message, source
```
If any are missing → returns `_route: 0` (error path)

**Step 2 — Email format check:**
Email must match `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`
If invalid → returns `_route: 0` (error path)

**Step 3 — Duplicate check:**
Uses `$getWorkflowStaticData('global')` to persist a map of seen `ticketId` values.
If `ticketId` was already processed → returns `_route: 1` (duplicate path)

If all checks pass → returns `_route: 2` (new ticket path)

#### Node 3 — Route — Error / Duplicate / New
A Switch node that reads `$json._route`:
- `0` → Respond 400 Validation Error
- `1` → Respond Duplicate Ignored
- `2` → Continue to classify

#### Node 4 — Classify Ticket (TicketClassifierNode Logic)
A Code node implementing the same logic as the custom `TicketClassifierNode`.
Reads `subject + message`, runs keyword scoring, assigns:
- `category`: `billing` | `bug` | `feature_request` | `general`
- `priority`: `high` | `medium` | `low`
- `reason`: human-readable explanation (e.g. "Matched keyword: crash")
- `tags`: array of matched keywords (up to 3)

#### Node 5 — Mark as Processed (Static Data)
Saves `ticketId` + `createdAt` to static data so future duplicates are blocked.
Also maintains a 30-day rolling `ticketLog` in static data for the daily summary.

#### Node 6 — Store in Google Sheets + Route — Notification Channel
Both run in parallel after marking as processed.

**Google Sheets** → appends one row to "Ticket Log" sheet.
**Route** → sends to the correct Slack channel (see Section 9).

#### Node 7 — Notify — Slack (×4)
Four separate HTTP Request nodes, one per channel.
Each posts a formatted Slack Block Kit message.

#### Node 8 — Respond — 200 Processed
Returns a JSON success response to the original caller.

---

## 5. Workflow 2 — Daily Summary Workflow

**Trigger:** Cron — every day at 8:00 AM UTC (`0 8 * * *`)

**To run manually:** Open the workflow in n8n → click **"Execute workflow"** button at the bottom of the canvas.

### Node-by-node breakdown

#### Node 1 — Schedule — Daily at 8 AM
Fires automatically. No input needed.

#### Node 2 — Read Tickets from Google Sheets
- Reads ALL rows from sheet: **Ticket Log**
- Spreadsheet: **Support Inbox Triage — Log**

#### Node 3 — Generate Summary Report
A Code node that:
1. Filters rows to only those where `createdAt` is within the last 24 hours
2. Counts tickets by `category` (billing, bug, etc.)
3. Counts tickets by `priority` (high, medium, low)
4. Finds the top 3 most frequent keywords from subject + message text
5. Formats a Slack message

If 0 tickets found → sends "No tickets in the last 24 hours" message.

#### Node 4 — Send Daily Summary — Slack
Posts the formatted Block Kit message to Slack via `$vars.SLACK_WEBHOOK_URL`.

---

## 6. How to Send a Ticket (Input)

### Method: HTTP POST request

**URL:**
```
https://stosgp.app.n8n.cloud/webhook/support-ticket
```

**Headers:**
```
Content-Type: application/json
```

**Body (JSON):**
```json
{
  "ticketId":  "TCK_001",
  "name":      "Jane Smith",
  "email":     "jane@example.com",
  "subject":   "Cannot login to my account",
  "message":   "I have been trying to login for 2 hours. It keeps showing error 500 and crashing the app.",
  "source":    "website"
}
```

### Field descriptions

| Field | Type | Required | Description | Example |
|---|---|---|---|---|
| `ticketId` | string | ✅ Yes | Unique identifier for this ticket. Used for deduplication. | `"TCK_001"` |
| `name` | string | ✅ Yes | Full name of the customer | `"Jane Smith"` |
| `email` | string | ✅ Yes | Customer email (must be valid format) | `"jane@example.com"` |
| `subject` | string | ✅ Yes | One-line description of the issue | `"Cannot login"` |
| `message` | string | ✅ Yes | Full message body from the customer | `"Getting error 500..."` |
| `source` | string | ✅ Yes | Where the ticket came from | `"website"`, `"email"`, `"app"` |

### Example using curl

```bash
curl -X POST https://stosgp.app.n8n.cloud/webhook/support-ticket \
  -H "Content-Type: application/json" \
  -d '{
    "ticketId": "TCK_001",
    "name": "Jane Smith",
    "email": "jane@example.com",
    "subject": "Cannot login to my account",
    "message": "I keep getting error 500 and the app crashes every time.",
    "source": "website"
  }'
```

---

## 7. What You Get Back (Output)

### Case 1 — New ticket processed successfully
**HTTP Status:** `200 OK`
```json
{
  "accepted": true,
  "ticketId": "TCK_001",
  "status": "processed",
  "category": "bug",
  "priority": "high"
}
```

### Case 2 — Duplicate ticket (same ticketId sent again)
**HTTP Status:** `200 OK`
```json
{
  "accepted": true,
  "ticketId": "TCK_001",
  "status": "duplicate_ignored"
}
```
> The ticket is acknowledged but NOT reprocessed, logged, or sent to Slack.

### Case 3 — Validation error (missing fields or bad email)
**HTTP Status:** `400 Bad Request`
```json
{
  "accepted": false,
  "error": "Missing required fields: message, email",
  "ticketId": "TCK_001"
}
```
or
```json
{
  "accepted": false,
  "error": "Invalid email format",
  "ticketId": "TCK_001"
}
```

---

## 8. Where Data is Stored

### Google Spreadsheet: **Support Inbox Triage — Log**

The spreadsheet has **two sheets (tabs)**:

---

### Sheet 1: Ticket Log

Every successfully processed ticket gets one row here.

| Column | Description | Example value |
|---|---|---|
| `ticketId` | Unique ticket ID | `TCK_001` |
| `name` | Customer name | `Jane Smith` |
| `email` | Customer email | `jane@example.com` |
| `subject` | Ticket subject | `Cannot login` |
| `message` | Full message text | `Getting error 500...` |
| `source` | Where it came from | `website` |
| `category` | Auto-classified category | `bug` |
| `priority` | Auto-classified priority | `high` |
| `reason` | Why this classification | `Matched keyword: crash` |
| `tags` | Keywords that matched | `crash, error, 500` |
| `createdAt` | ISO timestamp | `2026-04-03T08:30:00.000Z` |
| `processingStatus` | Always `processed` | `processed` |

---

### Sheet 2: Failures

If any node in either workflow throws an error, this sheet gets a row.

| Column | Description |
|---|---|
| `timestamp` | When the error happened |
| `workflowName` | Which workflow failed |
| `nodeName` | Which node threw the error |
| `errorMessage` | The actual error text |
| `executionId` | n8n execution ID for debugging |

---

### n8n Static Data (in-memory, persisted)

The main workflow also keeps an in-memory store (not visible in Sheets) using `$getWorkflowStaticData('global')`:

- `processedTickets` — map of `{ ticketId: createdAt }` — used for deduplication
- `ticketLog` — rolling 30-day log of tickets — used by the daily summary

---

## 9. Slack Notifications

### How routing works

After a ticket is classified, it is routed to one of four Slack channels:

| Condition | Channel | Why |
|---|---|---|
| `category = billing` AND `priority = high` | `#urgent-support` | Urgent financial issue |
| `category = bug` AND `priority = high` | `#urgent-support` | Critical system failure |
| `category = bug` AND priority is medium or low | `#bug-reports` | Non-critical bug |
| `category = feature_request` (any priority) | `#feature-requests` | Product feedback |
| `category = general` OR no match | `#general-support` | Everything else |

### What the Slack message looks like

**For urgent tickets (#urgent-support):**
```
🚨 URGENT — BILLING / HIGH
Ticket ID:  TCK_001
From:       Jane Smith (jane@example.com)
Subject:    Double charged on invoice
Priority:   high
Message:    I was charged twice for my subscription this month...
```

**For bug reports (#bug-reports):**
```
🐛 Bug Report — Priority: MEDIUM
Ticket ID:  TCK_002
From:       John Doe (john@example.com)
Subject:    Export fails with exception
```

**Daily summary (any channel via SLACK_WEBHOOK_URL):**
```
📊 Daily Support Summary — 2026-04-03

Total tickets (last 24h): 8

By Category:
  • billing: 2
  • bug: 3
  • feature_request: 2
  • general: 1

By Priority:
  • high: 3
  • medium: 3
  • low: 2

Top 3 Keywords:
  • "error" (4x)
  • "payment" (3x)
  • "crash" (2x)
```

---

## 10. Classification Logic

The classifier reads the combined `subject + message` text and scores it against keyword dictionaries.

### Category keywords

| Category | All-match keywords (any → this category) |
|---|---|
| `billing` | invoice, payment, charge, refund, billing, subscription, price, cost, fee, overcharged, receipt, transaction, debit, credit card, chargeback |
| `bug` | error, crash, bug, broken, not working, fail, exception, 500, 404, outage, down, glitch, freeze, timeout, issue |
| `feature_request` | feature, request, suggestion, enhance, improve, would like, could you add, please add, add support, integration, wishlist |
| `general` | (default — no strong match found) |

### Priority within a category

| Priority | Triggered by |
|---|---|
| `high` | billing: refund, overcharged, chargeback, fraud, dispute, double charged |
| `high` | bug: crash, 500, broken, down, outage, not working, freeze, timeout |
| `medium` | billing: invoice, payment, charge, subscription, transaction |
| `medium` | bug: error, bug, fail, exception, issue, 404 |
| `medium` | feature: feature, request, add, integration |
| `low` | Matched the category but no high/medium keyword |

### Tie-breaking
If a message matches multiple categories, the one with the **most keyword hits** wins.

### Example classification

**Input:**
```
Subject: "App crashes when I try to export"
Message: "Every time I click export, the app freezes and crashes. This is broken."
```

**Output:**
```json
{
  "category": "bug",
  "priority": "high",
  "reason": "Matched keyword: crash",
  "tags": ["crash", "freeze", "broken"]
}
```

---

## 11. Error Handling

### Main Workflow
- An **Error Trigger** node catches any unhandled exception in the workflow
- It routes to **Log Failure to Google Sheets** which appends a row to the **Failures** sheet

### Daily Summary Workflow
- Same pattern — an **Error Handler** catches failures and logs to the same **Failures** sheet

### What causes errors?
- Google Sheets API rate limit or auth expiry
- Slack webhook URL invalid/expired
- Malformed JSON that passes validation but breaks downstream nodes

---

## 12. Testing the System

### Run all sample test cases

From the project directory:

```bash
WEBHOOK="https://stosgp.app.n8n.cloud/webhook/support-ticket"

# 1. Billing HIGH — should go to #urgent-support
curl -s -X POST "$WEBHOOK" -H "Content-Type: application/json" \
  -d '{"ticketId":"TCK_1001","name":"Alice","email":"alice@test.com","subject":"Charged twice","message":"I was double charged and need a refund immediately. This is fraud.","source":"website"}'

# 2. Bug HIGH — should go to #urgent-support
curl -s -X POST "$WEBHOOK" -H "Content-Type: application/json" \
  -d '{"ticketId":"TCK_1002","name":"Bob","email":"bob@test.com","subject":"App is down","message":"The app is completely broken and not working. Server is returning 500.","source":"app"}'

# 3. Feature Request — should go to #feature-requests
curl -s -X POST "$WEBHOOK" -H "Content-Type: application/json" \
  -d '{"ticketId":"TCK_1003","name":"Carol","email":"carol@test.com","subject":"Dark mode request","message":"Could you add dark mode support? I would like this feature.","source":"email"}'

# 4. General — should go to #general-support
curl -s -X POST "$WEBHOOK" -H "Content-Type: application/json" \
  -d '{"ticketId":"TCK_1004","name":"Dave","email":"dave@test.com","subject":"Question about hours","message":"What are your support hours?","source":"website"}'

# 5. DUPLICATE — should return duplicate_ignored
curl -s -X POST "$WEBHOOK" -H "Content-Type: application/json" \
  -d '{"ticketId":"TCK_1001","name":"Alice","email":"alice@test.com","subject":"Charged twice","message":"I was double charged","source":"website"}'

# 6. VALIDATION ERROR — missing message field
curl -s -X POST "$WEBHOOK" -H "Content-Type: application/json" \
  -d '{"ticketId":"TCK_9999","name":"Eve","email":"eve@test.com","subject":"Help","source":"website"}'
```

### Expected responses

| Test | Expected HTTP | Expected status |
|---|---|---|
| Billing HIGH | 200 | `processed`, category: `billing`, priority: `high` |
| Bug HIGH | 200 | `processed`, category: `bug`, priority: `high` |
| Feature Request | 200 | `processed`, category: `feature_request` |
| General | 200 | `processed`, category: `general` |
| Duplicate | 200 | `duplicate_ignored` |
| Validation error | 400 | `accepted: false` |

### Manually trigger daily summary
Go to: `https://stosgp.app.n8n.cloud/workflow/tx631qusFXzviDzc`
Click **"Execute workflow"** at the bottom of the canvas.

---

## 13. Custom Node — TicketClassifierNode

A TypeScript class implementing the n8n `INodeType` interface.

**Location:** `custom-node/n8n-nodes-ticket-classifier/src/TicketClassifierNode.node.ts`

**What it does:** Same classification logic as the Code node in the workflow, but packaged as a proper reusable n8n node that could be installed as an npm package.

**Key properties:**
```typescript
name: 'ticketClassifier'
displayName: 'Ticket Classifier'
group: ['transform']
version: 1
inputs: ['main']
outputs: ['main']
```

**Output fields added to each item:**
```typescript
category:  'billing' | 'bug' | 'feature_request' | 'general'
priority:  'high' | 'medium' | 'low'
reason:    string   // e.g. "Matched keyword: crash"
tags:      string[] // e.g. ["crash", "500", "broken"]
```

---

## Quick Reference Card

```
┌──────────────────────────────────────────────────────────────┐
│  SEND TICKET                                                  │
│  POST https://stosgp.app.n8n.cloud/webhook/support-ticket    │
│                                                               │
│  Required: ticketId, name, email, subject, message, source   │
│                                                               │
│  RESPONSES:                                                   │
│  200 processed       → ticket accepted, classified, logged   │
│  200 duplicate       → ticketId already seen, ignored        │
│  400 error           → missing field or bad email            │
│                                                               │
│  SLACK CHANNELS:                                             │
│  billing/high + bug/high  →  #urgent-support                 │
│  bug medium/low           →  #bug-reports                    │
│  feature_request          →  #feature-requests               │
│  general                  →  #general-support                │
│                                                               │
│  GOOGLE SHEET:                                               │
│  Support Inbox Triage — Log                                  │
│  Tab 1: Ticket Log   (one row per ticket)                    │
│  Tab 2: Failures     (one row per workflow error)            │
│                                                               │
│  DAILY SUMMARY:                                              │
│  Runs at 8 AM UTC → posts to Slack automatically            │
└──────────────────────────────────────────────────────────────┘
```
