#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# replay.sh — Send all sample payloads to the support-ticket webhook
#
# Usage:
#   chmod +x replay.sh
#   ./replay.sh
#
# Set WEBHOOK_URL before running (replace with your actual n8n webhook URL):
#   export WEBHOOK_URL="https://stosgp.app.n8n.cloud/webhook/support-ticket"
# ─────────────────────────────────────────────────────────────────────────────

WEBHOOK_URL="${WEBHOOK_URL:-https://stosgp.app.n8n.cloud/webhook/support-ticket}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

send_ticket() {
  local file="$1"
  local label="$2"
  echo -e "\n${YELLOW}── $label ──${NC}"
  echo "File: $file"
  RESPONSE=$(curl -s -w "\nHTTP_STATUS:%{http_code}" \
    -X POST "$WEBHOOK_URL" \
    -H "Content-Type: application/json" \
    -d @"$file")
  HTTP_STATUS=$(echo "$RESPONSE" | grep -o 'HTTP_STATUS:[0-9]*' | cut -d: -f2)
  BODY=$(echo "$RESPONSE" | sed '/HTTP_STATUS:/d')
  echo "Status: $HTTP_STATUS"
  echo "Response: $BODY"
}

echo "=============================================="
echo "  Support Inbox Triage — Payload Replay"
echo "  Webhook: $WEBHOOK_URL"
echo "=============================================="

# ── 1. Billing tickets ──────────────────────────────────────────────────────
send_ticket "$SCRIPT_DIR/billing_01.json"          "BILLING #1 — TCK_1001 (high: overcharged + refund)"
send_ticket "$SCRIPT_DIR/billing_02.json"          "BILLING #2 — TCK_1002 (medium: invoice)"

# ── 2. Bug tickets ───────────────────────────────────────────────────────────
send_ticket "$SCRIPT_DIR/bug_01.json"              "BUG #1 — TCK_1003 (high: 500 crash)"
send_ticket "$SCRIPT_DIR/bug_02.json"              "BUG #2 — TCK_1004 (medium: exception)"

# ── 3. Feature request tickets ───────────────────────────────────────────────
send_ticket "$SCRIPT_DIR/feature_request_01.json"  "FEATURE REQUEST #1 — TCK_1005 (medium)"
send_ticket "$SCRIPT_DIR/feature_request_02.json"  "FEATURE REQUEST #2 — TCK_1006 (low)"

# ── 4. General tickets ───────────────────────────────────────────────────────
send_ticket "$SCRIPT_DIR/general_01.json"          "GENERAL #1 — TCK_1007"
send_ticket "$SCRIPT_DIR/general_02.json"          "GENERAL #2 — TCK_1008"

# ── 5. Duplicate test (same ticketId as billing_01) ─────────────────────────
echo -e "\n${YELLOW}── DUPLICATE TEST — TCK_1001 (expect: duplicate_ignored) ──${NC}"
send_ticket "$SCRIPT_DIR/billing_01_DUPLICATE.json" "DUPLICATE — TCK_1001"

# ── 6. Validation error test ─────────────────────────────────────────────────
echo -e "\n${YELLOW}── VALIDATION ERROR TEST (expect: 400 / error response) ──${NC}"
send_ticket "$SCRIPT_DIR/validation_error.json"    "VALIDATION ERROR — bad email, missing message"

echo -e "\n${GREEN}✓ All test payloads sent.${NC}"
echo "Check your n8n execution log and Google Sheets ticket log to verify results."
