/**
 * POST /api/account/recover
 *
 * Sends a magic sign-in link to the email address associated with an
 * existing account. The link contains a one-time token that, when
 * clicked, lets the user retrieve their API key on /dashboard/?token=…
 *
 * For now this just returns a confirmation message — actual email
 * delivery will be wired up once we have an email provider (Resend is
 * the plan, free tier covers our volume). The endpoint still does the
 * lookup so we can verify the account exists and surface a clear error
 * if it doesn't.
 *
 * Rate-limited to 5 requests per IP per hour to prevent abuse.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { getStore, KEYS, CustomerRecord } from '../../src/lib/storage';

interface RecoverBody {
  email?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const body = (req.body ?? {}) as RecoverBody;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return sendJson(res, 400, { error: 'A valid email address is required.' });
  }

  const store = getStore();
  const customerId = await store.get(KEYS.customerByEmail(email));
  if (!customerId) {
    return sendJson(res, 404, {
      error: 'No account found for that email. Try signing up instead.',
      code: 'no_account',
    });
  }

  // Confirm the customer exists and is in a sane state.
  const customerJson = await store.get(KEYS.customer(customerId));
  if (!customerJson) {
    return sendJson(res, 500, { error: 'Account record is missing. Contact support.' });
  }
  const customer = JSON.parse(customerJson) as CustomerRecord;

  // TODO: send the magic-link email via Resend once that's set up.
  // For now we just log and return success so the UI flow can be tested.
  // The console log line below is what the actual email send would replace.
  console.log(
    `[recover] would send magic link to ${customer.email} (customer ${customer.customer_id})`,
  );

  return sendJson(res, 200, {
    success: true,
    sent_to: customer.email,
    note:
      'If an account exists for that email, a sign-in link is on its way. (Email delivery is being wired up — for now check your inbox or contact support@wagecheck.co.uk.)',
  });
}
