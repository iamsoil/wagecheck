/**
 * POST /api/billing/portal
 *
 * Returns a Stripe Customer Portal URL for the authenticated customer so
 * they can update card, change plan, or cancel. The portal handles all
 * payment UI; we never see the card details.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { authenticate } from '../../src/lib/api-auth';
import { getStripe } from '../../src/lib/stripe-client';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const auth = await authenticate(req);
  if (!auth.ok) return sendJson(res, auth.status, auth.body);

  if (!auth.customer.stripe_customer_id) {
    return sendJson(res, 400, { error: 'No Stripe customer linked to this account.' });
  }

  try {
    const origin = req.headers.origin || `https://${req.headers.host}`;
    const session = await getStripe().billingPortal.sessions.create({
      customer: auth.customer.stripe_customer_id,
      return_url: `${origin}/dashboard`,
    });
    return sendJson(res, 200, { success: true, url: session.url });
  } catch (err: any) {
    return sendJson(res, 502, { error: 'Stripe error: ' + (err?.message ?? 'unknown') });
  }
}
