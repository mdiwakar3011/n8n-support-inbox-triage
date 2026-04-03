import { classifyTicket } from '../src/TicketClassifierNode.node';

// ─── Category + Priority classification tests ────────────────────────────────

describe('classifyTicket — billing', () => {
  test('billing/high: refund keyword in message', () => {
    const result = classifyTicket(
      'I need help with my account',
      'I was overcharged and need a refund immediately for the duplicate charge',
    );
    expect(result.category).toBe('billing');
    expect(result.priority).toBe('high');
    expect(result.reason).toMatch(/refund|overcharged/i);
    expect(result.tags.length).toBeGreaterThan(0);
  });

  test('billing/medium: invoice keyword in subject', () => {
    const result = classifyTicket(
      'Invoice question about my subscription',
      'I did not receive my invoice for this month. Can you resend it?',
    );
    expect(result.category).toBe('billing');
    expect(result.priority).toBe('medium');
    expect(result.tags).toContain('invoice');
  });

  test('billing/low: generic billing keyword', () => {
    const result = classifyTicket(
      'Pricing question',
      'What is the cost of your enterprise plan?',
    );
    expect(result.category).toBe('billing');
    expect(result.priority).toBe('low');
  });
});

describe('classifyTicket — bug', () => {
  test('bug/high: crash keyword', () => {
    const result = classifyTicket(
      'App keeps crashing',
      'The dashboard is completely broken, I get a 500 error every time I log in',
    );
    expect(result.category).toBe('bug');
    expect(result.priority).toBe('high');
    expect(result.reason).toMatch(/crash|500|broken/i);
  });

  test('bug/medium: general error keyword', () => {
    const result = classifyTicket(
      'Getting an error',
      'There is a bug in the export feature. It sometimes fails with an exception.',
    );
    expect(result.category).toBe('bug');
    expect(result.priority).toBe('medium');
  });
});

describe('classifyTicket — feature_request', () => {
  test('feature_request/medium: feature + request in subject', () => {
    const result = classifyTicket(
      'Feature request: dark mode',
      'Would love to have a dark mode option. Could you add it please?',
    );
    expect(result.category).toBe('feature_request');
    expect(result.priority).toBe('medium');
    expect(result.tags.length).toBeGreaterThan(0);
  });

  test('feature_request/low: suggestion only', () => {
    const result = classifyTicket(
      'Suggestion for UI improvement',
      'I think you could enhance the layout of the dashboard. Just a suggestion.',
    );
    expect(result.category).toBe('feature_request');
    expect(['low', 'medium']).toContain(result.priority);
  });
});

// ─── Fallback case ───────────────────────────────────────────────────────────

describe('classifyTicket — fallback general/low', () => {
  test('no keywords → general/low', () => {
    const result = classifyTicket(
      'Hello',
      'Just wanted to say hi and ask a general question about your service',
    );
    expect(result.category).toBe('general');
    expect(result.priority).toBe('low');
    expect(result.reason).toMatch(/no specific keywords/i);
    expect(result.tags).toHaveLength(0);
  });

  test('empty strings → general/low', () => {
    const result = classifyTicket('', '');
    expect(result.category).toBe('general');
    expect(result.priority).toBe('low');
  });
});

// ─── Edge cases ──────────────────────────────────────────────────────────────

describe('classifyTicket — edge cases', () => {
  test('mixed billing + bug keywords: billing wins by count', () => {
    // billing: invoice, payment, charge (3) vs bug: error (1)
    const result = classifyTicket(
      'Invoice payment charge issue',
      'Getting an error but mostly need to know about my invoice, payment, and charge',
    );
    expect(result.category).toBe('billing');
  });

  test('chargeback → billing/high', () => {
    const result = classifyTicket(
      'Chargeback filed',
      'I have filed a chargeback with my bank due to unauthorized charges',
    );
    expect(result.category).toBe('billing');
    expect(result.priority).toBe('high');
    expect(result.tags).toContain('chargeback');
  });

  test('outage → bug/high', () => {
    const result = classifyTicket(
      'Service outage',
      'The entire platform is down and nothing is working. Complete outage.',
    );
    expect(result.category).toBe('bug');
    expect(result.priority).toBe('high');
  });
});
