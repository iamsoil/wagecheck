/**
 * POST /api/account/signup
 *
 * Creates a wagecheck API account from just an email address. Returns a
 * freshly-issued API key (shown ONCE — we only store the hash).
 *
 * Optional body: { plan: 'builder'|'pro'|'business' }. If a plan is
 * supplied AND Stripe is configured, the customer is created in Stripe
 * and a Checkout Session is opened; the response includes a
 * `checkoutUrl` the caller should redirect to. The free API key is
 * issued either way, and upgraded to the paid tier by the webhook when
 * payment succeeds.
 *
 * Anonymous legacy callers (no plan) get a free-tier account with the
 * 1,000 req/month quota.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS, isRateLimited, getClientIp } from '../_lib';
import { getStripe, isStripeConfigured } from '../../src/lib/stripe-client';
import { getStore, KEYS, CustomerRecord, ApiKeyRecord } from '../../src/lib/storage';
import { generateRawKey, hashKey, KEY_PREFIX_LIVE, KEY_PREFIX_TEST } from '../../src/lib/api-auth';
import { tierForCustomerPlan, PlanId } from '../../src/lib/api-tiers';

interface SignupBody {
  email?: string;
  plan?: PlanId;
}

const VALID_PLANS: PlanId[] = ['free', 'builder', 'pro', 'business'];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const body = (req.body ?? {}) as SignupBody;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return sendJson(res, 400, { error: 'A valid email address is required.' });
  }
  const plan: PlanId = VALID_PLANS.includes(body.plan as PlanId) ? (body.plan as PlanId) : 'free';

  // Brute-force protection: max 5 new signups per 5 minutes per IP.
  if (isRateLimited(getClientIp(req), 5, 5 * 60_000)) {
    return sendJson(res, 429, {
      error: 'Too many signup attempts from your IP. Please wait a few minutes and try again.',
    });
  }

  const store = getStore();
  const existingId = await store.get(KEYS.customerByEmail(email));
  if (existingId) {
    return sendJson(res, 409, {
      error: 'An account already exists for this email. Sign in instead.',
      code: 'email_exists',
    });
  }

  // Allocate a customer id.
  const customerId = `cust_${(await store.incr(KEYS.customerIdCounter)).toString().padStart(6, '0')}`;
  const now = new Date().toISOString();

  // Stripe customer (if configured). We always create a Stripe customer
  // even for free signups so that a future upgrade is a one-click flow.
  let stripeCustomerId: string | null = null;
  let checkoutUrl: string | null = null;

  if (isStripeConfigured()) {
    try {
      const stripe = getStripe();
      const customer = await stripe.customers.create({
        email,
        metadata: { wagecheck_customer_id: customerId },
      });
      stripeCustomerId = customer.id;

      // If a paid plan was requested, open a Checkout Session.
      if (plan !== 'free') {
        const priceEnv = {
          builder: process.env.STRIPE_PRICE_BUILDER,
          pro: process.env.STRIPE_PRICE_PRO,
          business: process.env.STRIPE_PRICE_BUSINESS,
        }[plan];
        if (priceEnv) {
          const origin = req.headers.origin || `https://${req.headers.host}`;
          try {
            const session = await stripe.checkout.sessions.create({
              mode: 'subscription',
              customer: customer.id,
              line_items: [{ price: priceEnv, quantity: 1 }],
              success_url: `${origin}/dashboard?upgraded=1`,
              cancel_url: `${origin}/pricing?cancelled=1`,
              metadata: { wagecheck_customer_id: customerId, plan },
            });
            checkoutUrl = session.url;
          } catch (checkoutErr: any) {
            // Stripe Checkout creation failed (bad price ID, account mode mismatch, etc).
            // Signup must still succeed — the user can retry the upgrade from /dashboard/.
            console.warn(
              `[signup] Stripe checkout session creation failed for plan=${plan} customer=${customerId}: ${checkoutErr?.message ?? checkoutErr}`,
            );
            checkoutUrl = null;
          }
        } else {
          console.warn(`[signup] STRIPE_PRICE_${plan.toUpperCase()} is not set; skipping checkout creation`);
        }
      }
    } catch (err: any) {
      // Stripe customer creation itself failed — still allow signup.
      console.warn(`[signup] Stripe customer.create failed for ${email}: ${err?.message ?? err}`);
      stripeCustomerId = null;
    }
  }

  // Allocate an API key.
  const testMode = (process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_test_');
  const rawKey = generateRawKey(testMode);
  const keyHash = hashKey(rawKey);
  const keyId = `key_${(await store.incr(KEYS.apiKeyIdCounter)).toString().padStart(6, '0')}`;

  const customer: CustomerRecord = {
    customer_id: customerId,
    email,
    stripe_customer_id: stripeCustomerId ?? '',
    stripe_subscription_id: null,
    plan,
    status: 'trialing',
    current_period_end: null,
    created_at: now,
  };
  const apiKey: ApiKeyRecord = {
    key_id: keyId,
    customer_id: customerId,
    key_hash: keyHash,
    label: 'default',
    last_used_at: null,
    created_at: now,
    revoked_at: null,
  };

  await store.set(KEYS.customer(customerId), JSON.stringify(customer));
  await store.set(KEYS.customerByEmail(email), customerId);
  if (stripeCustomerId) {
    await store.set(KEYS.customerByStripe(stripeCustomerId), customerId);
  }
  await store.set(KEYS.apiKey(keyId), JSON.stringify(apiKey));
  await store.set(KEYS.apiKeyByHash(keyHash), keyId);

  return sendJson(res, 200, {
    success: true,
    customer_id: customerId,
    email,
    plan,
    api_key: rawKey,         // SHOWN ONCE — never stored in the clear
    api_key_prefix: testMode ? KEY_PREFIX_TEST : KEY_PREFIX_LIVE,
    key_id: keyId,
    checkout_url: checkoutUrl,
    checkout_pending: !checkoutUrl && plan !== 'free',
    message: checkoutUrl
      ? 'Account created. Redirect to checkout_url to complete payment; your API key works immediately on the free tier.'
      : plan === 'free'
      ? 'Account created. Save your API key — it will not be shown again.'
      : 'Account created. Your API key works immediately on the free tier. We could not open Stripe Checkout — visit /dashboard/ to retry the upgrade once Stripe pricing is configured.',
  });
}
