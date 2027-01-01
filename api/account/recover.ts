/**
 * POST /api/account/recover
 *
 * Generates a one-time recovery token for an existing account and returns
 * a magic link the user can open to claim a new API key. Until Resend
 * (or any email provider) is wired up, the link is returned in the
 * response so the UI can show it directly.
 *
 * Flow:
 *   1. User enters email on /signup/ recovery form
 *   2. POST /api/account/recover → { magic_link: "https://.../dashboard/?recover=<token>" }
 *   3. UI shows the link; user clicks it (or copies it)
 *   4. /dashboard/?recover=<token> auto-calls POST /api/account/claim-recovery
 *   5. claim-recovery issues a new API key, revokes old ones
 *
 * Tokens expire in 30 minutes and are single-use.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomBytes } from 'node:crypto';
import { sendJson, CORS_HEADERS } from '../_lib';
import { getStore, KEYS, CustomerRecord } from '../../src/lib/storage';

interface RecoverBody {
  email?: string;
}

const TOKEN_TTL_SECONDS = 30 * 60;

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

  const customerJson = await store.get(KEYS.customer(customerId));
  if (!customerJson) {
    return sendJson(res, 500, { error: 'Account record is missing. Contact support.' });
  }
  const customer = JSON.parse(customerJson) as CustomerRecord;

  const token = randomBytes(24).toString('base64url');
  await store.set(`wc:recover:${token}`, customerId, { exSeconds: TOKEN_TTL_SECONDS });

  const origin = req.headers.origin || `https://${req.headers.host}`;
  const magicLink = `${origin}/dashboard/?recover=${token}`;

  console.log(
    `[recover] issued token for ${customer.email} (customer ${customer.customer_id}); link=${magicLink}`,
  );

  return sendJson(res, 200, {
    success: true,
    sent_to: customer.email,
    magic_link: magicLink,
    expires_in_minutes: TOKEN_TTL_SECONDS / 60,
    note:
      'A sign-in link is below. Click it (or copy it into a new tab) to retrieve your API key. Once we wire up email delivery, this link will be sent to your inbox automatically.',
  });
}
