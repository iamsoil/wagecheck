/**
 * POST /api/webhooks/stripe
 *
 * Receives Stripe events and keeps customer records in sync. We listen
 * for:
 *   - checkout.session.completed          — first payment, link subscription
 *   - customer.subscription.created|updated|deleted — plan / status changes
 *   - invoice.payment_succeeded           — renewal
 *   - invoice.payment_failed              — set status to past_due
 *
 * Webhook signature is verified using STRIPE_WEBHOOK_SECRET. The raw
 * body is required (no JSON parsing before signature verification).
 *
 * Vercel route config note: this endpoint needs `bodyParser: false` in
 * its vercel.json entry so we can read the raw body for signature
 * verification. Configured in the project root.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { getStripe } from '../../src/lib/stripe-client';
import { getStore, KEYS, CustomerRecord } from '../../src/lib/storage';
import { tierForPriceId, PlanId } from '../../src/lib/api-tiers';

export const config = {
  api: { bodyParser: false },
};

async function readRawBody(req: VercelRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { data += chunk; });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

async function loadCustomerByStripeId(stripeCustomerId: string): Promise<CustomerRecord | null> {
  const store = getStore();
  const customerId = await store.get(KEYS.customerByStripe(stripeCustomerId));
  if (!customerId) return null;
  const json = await store.get(KEYS.customer(customerId));
  if (!json) return null;
  return JSON.parse(json) as CustomerRecord;
}

async function saveCustomer(c: CustomerRecord): Promise<void> {
  await getStore().set(KEYS.customer(c.customer_id), JSON.stringify(c));
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const sig = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!sig || !secret) {
    return sendJson(res, 400, { error: 'Missing stripe-signature header or STRIPE_WEBHOOK_SECRET.' });
  }
  const rawBody = await readRawBody(req);

  let event;
  try {
    event = getStripe().webhooks.constructEvent(rawBody, String(sig), secret);
  } catch (err: any) {
    return sendJson(res, 400, { error: 'Webhook signature verification failed: ' + (err?.message ?? 'unknown') });
  }

  // Idempotency: Stripe retries webhooks up to 3 days. Each Stripe
  // event has a unique id (event.id, "evt_…"); we claim it before
  // processing so duplicate deliveries are no-ops. If processing throws
  // we release the claim so the next retry can re-run.
  const store = getStore();
  const dedupeKey = `wc:webhook:event:${event.id}`;
  const claimed = await store.claimIfNew(dedupeKey, '1', { exSeconds: 60 * 60 * 24 * 30 });
  if (!claimed) {
    return sendJson(res, 200, { received: true, duplicate: true });
  }

  try {
    switch (event.type) {
      case 'checkout.session.completed': {
        const session = event.data.object as any;
        const stripeCustomerId = session.customer as string;
        const subscriptionId = session.subscription as string;
        const plan: PlanId = (session.metadata?.plan as PlanId) || 'free';
        const customer = await loadCustomerByStripeId(stripeCustomerId);
        if (customer) {
          customer.stripe_subscription_id = subscriptionId;
          customer.plan = plan;
          customer.status = 'active';
          await saveCustomer(customer);
        }
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as any;
        const stripeCustomerId = sub.customer as string;
        const item = sub.items?.data?.[0];
        const priceId: string | undefined = item?.price?.id;
        const plan: PlanId = tierForPriceId(priceId);
        const customer = await loadCustomerByStripeId(stripeCustomerId);
        if (customer) {
          customer.stripe_subscription_id = sub.id;
          customer.plan = plan;
          customer.status = sub.status === 'active' || sub.status === 'trialing' ? sub.status : (sub.status as any);
          customer.current_period_end = sub.current_period_end ? new Date(sub.current_period_end * 1000).toISOString() : null;
          await saveCustomer(customer);
        }
        break;
      }
      case 'customer.subscription.deleted': {
        const sub = event.data.object as any;
        const customer = await loadCustomerByStripeId(sub.customer as string);
        if (customer) {
          customer.status = 'canceled';
          customer.plan = 'free';
          customer.stripe_subscription_id = null;
          await saveCustomer(customer);
        }
        break;
      }
      case 'invoice.payment_succeeded': {
        const invoice = event.data.object as any;
        const customer = await loadCustomerByStripeId(invoice.customer as string);
        if (customer && customer.status !== 'active') {
          customer.status = 'active';
          await saveCustomer(customer);
        }
        break;
      }
      case 'invoice.payment_failed': {
        const invoice = event.data.object as any;
        const customer = await loadCustomerByStripeId(invoice.customer as string);
        if (customer) {
          customer.status = 'past_due';
          await saveCustomer(customer);
        }
        break;
      }
      default:
        // Unhandled event types are fine; Stripe will keep retrying if we
        // 5xx, so 200 on everything is the safe default.
        break;
    }
    return sendJson(res, 200, { received: true });
  } catch (err: any) {
    // Release the claim so Stripe's retry can re-process this event.
    try { await store.del(dedupeKey); } catch (_) { /* best-effort */ }
    return sendJson(res, 500, { error: 'Webhook handler error: ' + (err?.message ?? 'unknown') });
  }
}
