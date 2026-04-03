import {
  IExecuteFunctions,
  INodeExecutionData,
  INodeType,
  INodeTypeDescription,
  NodeOperationError,
} from 'n8n-workflow';

// ─── Classification rules ────────────────────────────────────────────────────
const BILLING_KEYWORDS = [
  'invoice', 'payment', 'charge', 'refund', 'billing', 'subscription',
  'price', 'cost', 'fee', 'overcharged', 'receipt', 'transaction', 'debit',
  'credit card', 'chargeback',
];
const BILLING_HIGH = ['refund', 'overcharged', 'chargeback', 'fraud', 'dispute', 'double charged'];
const BILLING_MEDIUM = ['invoice', 'payment', 'charge', 'subscription', 'transaction'];

const BUG_KEYWORDS = [
  'error', 'crash', 'bug', 'broken', 'not working', 'fail', 'exception',
  '500', '404', 'outage', 'down', 'issue', 'glitch', 'freeze', 'timeout',
];
const BUG_HIGH = ['crash', '500', 'broken', 'down', 'outage', 'not working', 'freeze', 'timeout'];
const BUG_MEDIUM = ['error', 'bug', 'fail', 'exception', 'issue', '404'];

const FEATURE_KEYWORDS = [
  'feature', 'request', 'suggestion', 'enhance', 'improve', 'would like',
  'could you add', 'please add', 'add support', 'integration', 'wishlist',
];
const FEATURE_MEDIUM = ['feature', 'request', 'add', 'integration'];

// ─── Classifier function (pure — also used in unit tests) ───────────────────
export function classifyTicket(
  subject: string,
  message: string,
  _source?: string,
): {
  category: 'billing' | 'bug' | 'feature_request' | 'general';
  priority: 'high' | 'medium' | 'low';
  reason: string;
  tags: string[];
} {
  const text = `${subject} ${message}`.toLowerCase();

  const score = (keywords: string[]) =>
    keywords.filter((kw) => text.includes(kw));

  // ── Score each category ──────────────────────────────────────────────────
  const billingMatches = score(BILLING_KEYWORDS);
  const bugMatches = score(BUG_KEYWORDS);
  const featureMatches = score(FEATURE_KEYWORDS);

  // Category = highest match count; ties go to billing > bug > feature > general
  let category: 'billing' | 'bug' | 'feature_request' | 'general' = 'general';
  const maxScore = Math.max(billingMatches.length, bugMatches.length, featureMatches.length);

  if (maxScore === 0) {
    return {
      category: 'general',
      priority: 'low',
      reason: 'No specific keywords matched — defaulting to general/low',
      tags: [],
    };
  }

  if (billingMatches.length === maxScore) category = 'billing';
  else if (bugMatches.length === maxScore) category = 'bug';
  else category = 'feature_request';

  // ── Priority within category ─────────────────────────────────────────────
  let priority: 'high' | 'medium' | 'low' = 'low';
  let matchedTags: string[] = [];

  if (category === 'billing') {
    const high = score(BILLING_HIGH);
    const medium = score(BILLING_MEDIUM);
    if (high.length > 0) {
      priority = 'high';
      matchedTags = high.slice(0, 3);
    } else if (medium.length > 0) {
      priority = 'medium';
      matchedTags = medium.slice(0, 3);
    } else {
      matchedTags = billingMatches.slice(0, 3);
    }
  } else if (category === 'bug') {
    const high = score(BUG_HIGH);
    const medium = score(BUG_MEDIUM);
    if (high.length > 0) {
      priority = 'high';
      matchedTags = high.slice(0, 3);
    } else if (medium.length > 0) {
      priority = 'medium';
      matchedTags = medium.slice(0, 3);
    } else {
      matchedTags = bugMatches.slice(0, 3);
    }
  } else {
    // feature_request — no high, check medium
    const medium = score(FEATURE_MEDIUM);
    if (medium.length > 0) {
      priority = 'medium';
      matchedTags = medium.slice(0, 3);
    } else {
      matchedTags = featureMatches.slice(0, 3);
    }
  }

  const reason =
    matchedTags.length > 0
      ? `Matched keyword: ${matchedTags[0]}`
      : `Category '${category}' matched with no high/medium keywords`;

  return { category, priority, reason, tags: matchedTags };
}

// ─── n8n Node class ──────────────────────────────────────────────────────────
export class TicketClassifierNode implements INodeType {
  description: INodeTypeDescription = {
    displayName: 'Ticket Classifier',
    name: 'ticketClassifierNode',
    icon: 'fa:tags',
    group: ['transform'],
    version: 1,
    description:
      'Classifies support tickets into category (billing, bug, feature_request, general) and priority (high, medium, low) using keyword matching on subject + message.',
    defaults: {
      name: 'Ticket Classifier',
    },
    inputs: ['main'],
    outputs: ['main'],
    properties: [
      {
        displayName: 'Subject Field',
        name: 'subjectField',
        type: 'string',
        default: 'subject',
        description: 'Name of the field in the input item that contains the ticket subject',
      },
      {
        displayName: 'Message Field',
        name: 'messageField',
        type: 'string',
        default: 'message',
        description: 'Name of the field in the input item that contains the ticket message body',
      },
      {
        displayName: 'Source Field (Optional)',
        name: 'sourceField',
        type: 'string',
        default: 'source',
        description: 'Name of the field in the input item that contains the ticket source (optional)',
        required: false,
      },
    ],
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const returnData: INodeExecutionData[] = [];

    for (let i = 0; i < items.length; i++) {
      const subjectField = this.getNodeParameter('subjectField', i) as string;
      const messageField = this.getNodeParameter('messageField', i) as string;
      const sourceField = this.getNodeParameter('sourceField', i) as string;

      const subject = items[i].json[subjectField] as string | undefined;
      const message = items[i].json[messageField] as string | undefined;
      const source = items[i].json[sourceField] as string | undefined;

      if (!subject) {
        throw new NodeOperationError(
          this.getNode(),
          `Missing required field: "${subjectField}" (subject). Check the "Subject Field" parameter.`,
          { itemIndex: i },
        );
      }
      if (!message) {
        throw new NodeOperationError(
          this.getNode(),
          `Missing required field: "${messageField}" (message). Check the "Message Field" parameter.`,
          { itemIndex: i },
        );
      }

      const result = classifyTicket(subject, message, source);

      returnData.push({
        json: {
          ...items[i].json,
          category: result.category,
          priority: result.priority,
          reason: result.reason,
          tags: result.tags,
        },
      });
    }

    return [returnData];
  }
}
