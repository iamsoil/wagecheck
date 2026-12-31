/**
 * POST /api/billing/upgrade
 *
 * Creates a Stripe Checkout Session that upgrades the authenticated
 * customer to the requested paid plan. Redirects them to Stripe; the
 * webhook upgrades their plan on success.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { authenticate } from '../../src/lib/api-auth';
import { getStripe } from '../../src/lib/stripe-client';
import { PlanId } from '../../src/lib/api-tiers';

const PRICE_ENV: Record<Exclude<PlanId, 'free'>, string | undefined> = {
  builder: process.env.STRIPE_PRICE_BUILDER,
  pro: process.env.STRIPE_PRICE_PRO,
  business: process.env.STRIPE_PRICE_BUSINESS,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const auth = await authenticate(req);
  if (!auth.ok) return sendJson(res, auth.status, auth.body);

  const body = (req.body ?? {}) as { plan?: PlanId };
  const plan = body.plan;
  if (!plan || plan === 'free') {
    return sendJson(res, 400, { error: 'A paid plan is required (builder | pro | business).' });
  }
  const priceEnv = PRICE_ENV[plan];
  if (!priceEnv) {
    return sendJson(res, 500, { error: `STRIPE_PRICE_${plan.toUpperCase()} is not configured.` });
  }

  let stripeCustomerId = auth.customer.stripe_customer_id;
  try {
    const stripe = getStripe();
    if (!stripeCustomerId) {
      const created = await stripe.customers.create({
        email: auth.customer.email,
        metadata: { wagecheck_customer_id: auth.customer.customer_id },
      });
      stripeCustomerId = created.id;
      // Persist the link for future requests.
      const { getStore, KEYS } = await import('../../src/lib/storage');
      const store = getStore();
      await store.set(
        KEYS.customer(auth.customer.customer_id),
        JSON.stringify({ ...auth.customer, stripe_customer_id: stripeCustomerId }),
      );
      await store.set(KEYS.customerByStripe(stripeCustomerId), auth.customer.customer_id);
    }
    const origin = req.headers.origin || `https://${req.headers.host}`;
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: stripeCustomerId,
      line_items: [{ price: priceEnv, quantity: 1 }],
      success_url: `${origin}/dashboard?upgraded=1`,
      cancel_url: `${origin}/dashboard?cancelled=1`,
      metadata: { wagecheck_customer_id: auth.customer.customer_id, plan },
    });
    return sendJson(res, 200, { success: true, url: session.url });
  } catch (err: any) {
    return sendJson(res, 502, { error: 'Stripe error: ' + (err?.message ?? 'unknown') });
  }
}
