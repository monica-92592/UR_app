import crypto from 'node:crypto';
import type { Platform } from '@prisma/client';

export type WebhookEventType =
  | 'request.submitted'
  | 'review.completed'
  | 'decision.issued'
  | 'appeal.filed'
  | 'appeal.decided'
  | 'request.expired'
  | 'sla.warning.75'
  | 'sla.warning.100';

export type WebhookPayload = {
  event: WebhookEventType;
  timestamp: string;
  data: Record<string, unknown>;
};

function signBody(secret: string, body: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

export async function dispatchWebhook(platform: Platform, payload: WebhookPayload): Promise<void> {
  if (!platform.webhookUrl || !platform.webhookSecret) return;

  const body = JSON.stringify(payload);
  const signature = signBody(platform.webhookSecret, body);

  const res = await fetch(platform.webhookUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-UR-Signature': signature,
      'X-UR-Event': payload.event,
    },
    body,
  });

  if (!res.ok) {
    console.error(`Webhook delivery failed ${res.status} for ${platform.id}`);
  }
}

export function verifyWebhookSignature(secret: string, rawBody: string, signatureHex: string): boolean {
  const expected = signBody(secret, rawBody);
  try {
    return crypto.timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}
