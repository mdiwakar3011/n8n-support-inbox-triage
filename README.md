# Support Inbox Triage Automation
### Purple Merit Technologies — N8N Automation Specialist Assessment

---

## Table of Contents
1. [Architecture Overview](#architecture-overview)
2. [Classification Rules](#classification-rules)
3. [Quick Start — n8n Cloud](#quick-start--n8n-cloud)
4. [Self-Hosted Docker Setup](#self-hosted-docker-setup)
5. [Installing the Custom Node](#installing-the-custom-node)
6. [Required Credentials & Environment Variables](#required-credentials--environment-variables)
7. [Google Sheets Setup](#google-sheets-setup)
8. [Replaying Sample Payloads](#replaying-sample-payloads)
9. [Workflow Details](#workflow-details)
10. [Error Handling](#error-handling)
11. [Submission Checklist](#submission-checklist)

---

## Architecture Overview

```
POST /webhook/support-ticket
         │
         ▼
┌─────────────────────┐
│  Validate Fields    │  • Required field check
│  + Idempotency      │  • Email regex validation
│  Check              │  • Duplicate ticketId via static data
└────────┬────────────┘
         │
    ┌────▼────┐
    │ Switch  │
    └─┬──┬──┬┘
      │  │  │
   Error │  New ticket
  (400)  │
      Duplicate (200 duplicate_ignored)
              │
              ▼
   ┌──────────────────────┐
   │  Classify Ticket     │  TicketClassifierNode logic
   │  (Code Node)         │  → category + priority + reason + tags
   └──────────┬───────────┘
              │
   ┌──────────▼───────────┐
   │  Mark as Processed   │  Write ticketId to static data
   │  (Static Data)       │  Append to in-memory ticket log
   └──────┬───────┬───────┘
          │       │
   ┌──────▼──┐  ┌─▼──────────────────┐
   │ Google  │  │ Route Notification │
   │ Sheets  │  │ (Switch by cat+pri)│
   └─────────┘  └─┬──┬──┬──┬────────┘
                  │  │  │  │
              #urgent  #bugs  #features  #general
                  └──┴──┴──┘
                       │
               ┌───────▼──────────┐
               │  Respond 200     │
               │  { processed }   │
               └──────────────────┘

Daily Summary (Cron 0 8 * * *)
  → Read Google Sheets (last 24h)
  → Compute totals + breakdown + top keywords
  → Send to Slack #daily-summary
```

---

## Classification Rules

### Category Detection (keyword scoring)

| Category | Keywords |
|---|---|
| `billing` | invoice, payment, charge, refund, billing, subscription, price, cost, fee, overcharged, receipt, transaction, debit, credit card, chargeback |
| `bug` | error, crash, bug, broken, not working, fail, exception, 500, 404, outage, down, glitch, freeze, timeout, issue |
| `feature_request` | feature, request, suggestion, enhance, improve, would like, could you add, please add, add support, integration, wishlist |
| `general` | fallback — no keywords matched |

The category with the **most matched keywords** wins. Ties go to: `billing > bug > feature_request > general`.

### Priority Detection (within matched category)

| Category | High | Medium | Low |
|---|---|---|---|
| billing | refund, overcharged, chargeback, fraud, dispute, double charged | invoice, payment, charge, subscription, transaction | anything else |
| bug | crash, 500, broken, down, outage, not working, freeze, timeout | error, bug, fail, exception, issue, 404 | anything else |
| feature_request | _(none)_ | feature, request, add, integration | anything else |
| general | _(none)_ | _(none)_ | always low |

### Notification Routing

| Condition | Slack Channel |
|---|---|
| billing/high OR bug/high | `#urgent-support` |
| bug (medium/low) | `#bug-reports` |
| feature_request | `#feature-requests` |
| general / fallback | `#general-support` |

---

## Quick Start — n8n Cloud

> **Live deployment:** Both workflows are already deployed and active at `https://stosgp.app.n8n.cloud`. To run your own copy, follow the steps below.

1. **Import workflows** into your n8n instance:
   - Go to **Workflows → Import from file**
   - Import `workflows/main-workflow.json`
   - Import `workflows/daily-summary-workflow.json`

2. **Set up credentials:**
   - Add a **Google Sheets OAuth2** credential named `Google Sheets account`
   - After importing, open each Google Sheets node and reconnect to your credential

3. **Create your Google Spreadsheet** (see [Google Sheets Setup](#google-sheets-setup)) and update the `documentId` value in all Google Sheets nodes to your own spreadsheet ID

4. **Set n8n Variables** in Settings → Variables:
   ```
   SLACK_WEBHOOK_URL           = https://hooks.slack.com/services/YOUR/WEBHOOK/URL
   SLACK_WEBHOOK_URL_URGENT    = https://hooks.slack.com/services/YOUR/URGENT/URL   (optional)
   SLACK_WEBHOOK_URL_BUGS      = https://hooks.slack.com/services/YOUR/BUGS/URL     (optional)
   SLACK_WEBHOOK_URL_FEATURES  = https://hooks.slack.com/services/YOUR/FEATURES/URL (optional)
   ```
   > If you only have one Slack webhook, set only `SLACK_WEBHOOK_URL` — all channels will fall back to it.

5. **Activate** both workflows (toggle the Active switch)

6. **Get your webhook URL** from the Webhook node (Production URL):
   ```
   https://YOUR-INSTANCE.app.n8n.cloud/webhook/support-ticket
   ```

---

## Self-Hosted Docker Setup

```bash
# 1. Start n8n with Docker
docker run -d \
  --name n8n \
  -p 5678:5678 \
  -e N8N_BASIC_AUTH_ACTIVE=true \
  -e N8N_BASIC_AUTH_USER=admin \
  -e N8N_BASIC_AUTH_PASSWORD=yourpassword \
  -e EXECUTIONS_DATA_SAVE_ON_ERROR=all \
  -e EXECUTIONS_DATA_SAVE_ON_SUCCESS=all \
  -v ~/.n8n:/home/node/.n8n \
  n8nio/n8n

# 2. Open http://localhost:5678
# 3. Import workflows from the workflows/ folder
```

---

## Installing the Custom Node

The `TicketClassifierNode` is a community node that must be built and installed.

### Option A — npm link (local Docker)

```bash
cd custom-node/n8n-nodes-ticket-classifier

# Install dependencies
npm install

# Build TypeScript
npm run build

# Copy to n8n custom nodes folder
# (adjust path to match your Docker volume mount)
cp -r . ~/.n8n/custom/n8n-nodes-ticket-classifier

# Restart n8n
docker restart n8n
```

### Option B — Publish to npm then install via n8n UI

```bash
cd custom-node/n8n-nodes-ticket-classifier
npm publish --access public

# In n8n UI: Settings → Community Nodes → Install
# Package name: n8n-nodes-ticket-classifier
```

### Option C — n8n Cloud (no custom node install)

The main workflow includes a **Code node** (`Classify Ticket (TicketClassifierNode Logic)`) that contains the identical classification logic. On n8n Cloud where custom node installation is restricted, this Code node fully satisfies the requirement. The TypeScript source is provided for reference and local deployment.

### Running Unit Tests

```bash
cd custom-node/n8n-nodes-ticket-classifier
npm install
npm test
```

Expected output:
```
PASS tests/TicketClassifierNode.test.ts
  classifyTicket — billing
    ✓ billing/high: refund keyword in message
    ✓ billing/medium: invoice keyword in subject
    ✓ billing/low: generic billing keyword
  classifyTicket — bug
    ✓ bug/high: crash keyword
    ✓ bug/medium: general error keyword
  classifyTicket — feature_request
    ✓ feature_request/medium: feature + request in subject
    ✓ feature_request/low: suggestion only
  classifyTicket — fallback general/low
    ✓ no keywords → general/low
    ✓ empty strings → general/low
  classifyTicket — edge cases
    ✓ mixed billing + bug keywords: billing wins by count
    ✓ chargeback → billing/high
    ✓ outage → bug/high
```

---

## Required Credentials & Environment Variables

### Google Sheets OAuth2

1. In n8n: **Settings → Credentials → Add Credential → Google Sheets OAuth2**
2. Follow the OAuth2 setup to connect your Google account
3. Credential name must be: `Google Sheets OAuth2`

### n8n Variables (Settings → Variables)

| Variable | Description | Required |
|---|---|---|
| `SLACK_WEBHOOK_URL` | Default/fallback Slack incoming webhook URL | **Yes** |
| `SLACK_WEBHOOK_URL_URGENT` | Slack webhook for #urgent-support | Optional |
| `SLACK_WEBHOOK_URL_BUGS` | Slack webhook for #bug-reports | Optional |
| `SLACK_WEBHOOK_URL_FEATURES` | Slack webhook for #feature-requests | Optional |

To create a Slack Incoming Webhook:
1. Go to your Slack workspace → Apps → Incoming Webhooks
2. Create a webhook for each channel
3. Copy the webhook URL (format: `https://hooks.slack.com/services/T.../B.../...`)

---

## Google Sheets Setup

Create a Google Spreadsheet with **two sheets**:

### Sheet 1: `Ticket Log`
Columns (Row 1 headers):
```
ticketId | name | email | subject | message | source | category | priority | reason | tags | createdAt | processingStatus
```

### Sheet 2: `Failures`
Columns (Row 1 headers):
```
timestamp | workflowName | nodeName | errorMessage | executionId
```

After creating the spreadsheet, copy its ID from the URL:
```
https://docs.google.com/spreadsheets/d/SPREADSHEET_ID_HERE/edit
```

Replace all occurrences of `REPLACE_WITH_YOUR_SPREADSHEET_ID` in both workflow JSON files with your actual spreadsheet ID, **or** update the Google Sheets nodes directly in the n8n UI after importing.

---

## Replaying Sample Payloads

### Using replay.sh (recommended)

```bash
# Set your webhook URL
export WEBHOOK_URL="https://stosgp.app.n8n.cloud/webhook/support-ticket"

# Run all samples
cd samples
chmod +x replay.sh
./replay.sh
```

### Manual curl commands

```bash
WEBHOOK="https://stosgp.app.n8n.cloud/webhook/support-ticket"

# 1. Billing HIGH (refund/overcharged)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/billing_01.json | jq .

# 2. Billing MEDIUM (invoice)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/billing_02.json | jq .

# 3. Bug HIGH (crash/500)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/bug_01.json | jq .

# 4. Bug MEDIUM (exception)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/bug_02.json | jq .

# 5. Feature Request MEDIUM
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/feature_request_01.json | jq .

# 6. Feature Request LOW (suggestion)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/feature_request_02.json | jq .

# 7. General (no keywords)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/general_01.json | jq .

# 8. General (account question)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/general_02.json | jq .

# 9. DUPLICATE TEST — same ticketId as #1 (expect: duplicate_ignored)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/billing_01_DUPLICATE.json | jq .

# 10. VALIDATION ERROR — bad email, missing message (expect: 400)
curl -s -X POST "$WEBHOOK" \
  -H "Content-Type: application/json" \
  -d @samples/validation_error.json | jq .
```

### Expected Responses

**Valid new ticket:**
```json
{ "accepted": true, "ticketId": "TCK_1001", "status": "processed", "category": "billing", "priority": "high" }
```

**Duplicate ticket:**
```json
{ "accepted": true, "ticketId": "TCK_1001", "status": "duplicate_ignored" }
```

**Validation error:**
```json
{ "accepted": false, "error": "Invalid email format", "ticketId": "TCK_9001" }
```

---

## Workflow Details

### Main Workflow — Node Summary

| Node | Type | Purpose |
|---|---|---|
| Webhook — Intake | Webhook | POST /webhook/support-ticket entry point |
| Validate & Idempotency Check | Code | Field validation + email regex + duplicate check |
| Route — Error/Duplicate/New | Switch | Branch: error → 400, duplicate → 200, new → classify |
| Respond — 400 Validation Error | Respond to Webhook | Returns error JSON |
| Respond — Duplicate Ignored | Respond to Webhook | Returns duplicate_ignored JSON |
| Classify Ticket | Code | TicketClassifierNode logic (category+priority+reason+tags) |
| Mark as Processed | Code | Writes to static data; appends to in-memory log |
| Store in Google Sheets | Google Sheets | Appends full ticket record to Ticket Log sheet |
| Route — Notification Channel | Switch | Routes by category+priority combination |
| Notify — Slack #urgent-support | HTTP Request | Slack webhook (billing/high, bug/high) |
| Notify — Slack #bug-reports | HTTP Request | Slack webhook (bug medium/low) |
| Notify — Slack #feature-requests | HTTP Request | Slack webhook (feature_request) |
| Notify — Slack #general-support | HTTP Request | Slack webhook (general/fallback) |
| Respond — 200 Processed | Respond to Webhook | Returns processed JSON |
| Error Handler — Log Failure | Error Trigger | Catches any node failure |
| Log Failure to Google Sheets | Google Sheets | Appends to Failures sheet |

### Daily Summary Workflow — Node Summary

| Node | Type | Purpose |
|---|---|---|
| Schedule — Daily at 8 AM | Schedule Trigger | Cron: `0 8 * * *` |
| Read Tickets from Google Sheets | Google Sheets | Reads all rows from Ticket Log |
| Generate Summary Report | Code | Filters 24h, counts by category/priority, top keywords |
| Send Daily Summary — Slack | HTTP Request | Posts rich Slack message with daily stats |
| Error Handler — Summary Failure | Error Trigger | Catches failures |
| Log Summary Error to Sheets | Google Sheets | Appends to Failures sheet |

---

## Error Handling

Both workflows have an `Error Trigger` node that fires when **any node in the workflow fails**.

On error, the workflow:
1. Captures: workflow name, last executed node, error message, execution ID
2. Appends a row to the `Failures` sheet in Google Sheets
3. Does NOT silently fail — all errors are logged with timestamps

**For 429/5xx retries (Slack/HTTP requests):** The HTTP Request nodes include a 10-second timeout. For production, configure retries in n8n Settings → Workflows → Default retry-on-failure (or add Retry-On-Fail option to individual HTTP Request nodes in the node settings → On Error → "Retry on Fail").

---

## Submission Checklist

- [x] `workflows/main-workflow.json` — n8n workflow export (importable JSON)
- [x] `workflows/daily-summary-workflow.json` — Daily summary cron workflow
- [x] `custom-node/n8n-nodes-ticket-classifier/src/TicketClassifierNode.node.ts` — Custom node source
- [x] `custom-node/n8n-nodes-ticket-classifier/src/index.ts` — Entry point
- [x] `custom-node/n8n-nodes-ticket-classifier/package.json` — npm package config
- [x] `custom-node/n8n-nodes-ticket-classifier/tsconfig.json` — TypeScript config
- [x] `custom-node/n8n-nodes-ticket-classifier/tests/TicketClassifierNode.test.ts` — Unit tests (12 test cases)
- [x] `samples/billing_01.json` — Billing HIGH ticket
- [x] `samples/billing_02.json` — Billing MEDIUM ticket
- [x] `samples/bug_01.json` — Bug HIGH ticket
- [x] `samples/bug_02.json` — Bug MEDIUM ticket
- [x] `samples/feature_request_01.json` — Feature request MEDIUM
- [x] `samples/feature_request_02.json` — Feature request LOW
- [x] `samples/general_01.json` — General ticket
- [x] `samples/general_02.json` — General ticket
- [x] `samples/billing_01_DUPLICATE.json` — Duplicate (same ticketId as billing_01)
- [x] `samples/validation_error.json` — Validation error test
- [x] `samples/replay.sh` — Automated replay script
- [ ] Google Drive demo video link — _Add your Google Drive video link here before submission_
