/**
 * POST /api/account/recover
 *
 * Generates a one-time recovery token for an existing account and emails a
 * magic link via Resend. If RESEND_API_KEY is not configured (e.g. local dev
 * or a misconfigured deploy), we fall back to returning the link in the API
 * response so the UI can still surface it.
 *
 * Flow:
 *   1. User enters email on /signup/ recovery form
 *   2. POST /api/account/recover → Resend sends an email with the link
 *   3. User clicks link in their inbox
 *   4. /dashboard/?recover=<token> auto-calls POST /api/account/claim-recovery
 *   5. claim-recovery issues a new API key, revokes old ones
 *
 * Tokens expire in 30 minutes and are single-use.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomBytes } from 'node:crypto';
import { sendJson, CORS_HEADERS, isRateLimited, getClientIp } from '../_lib';
import { getStore, KEYS, CustomerRecord } from '../../src/lib/storage';

interface RecoverBody {
  email?: string;
}

const TOKEN_TTL_SECONDS = 30 * 60;

async function sendRecoveryEmail(to: string, magicLink: string): Promise<{ ok: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromAddress = process.env.RESEND_FROM ?? 'wagecheck <hello@wagecheck.co.uk>';
  if (!apiKey) {
    return { ok: false, error: 'RESEND_API_KEY not set' };
  }
  const subject = 'Your wagecheck sign-in link';
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
      <h1 style="font-size:22px;margin:0 0 12px;color:#059669;">wagecheck sign-in</h1>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.55;color:#334155;">
        We received a request to recover the API key for the wagecheck account tied to this email.
        Click the button below to retrieve it. The link expires in 30 minutes and works once.
      </p>
      <p style="margin:24px 0;">
        <a href="${magicLink}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600;font-size:15px;">
          Retrieve my API key
        </a>
      </p>
      <p style="margin:16px 0 8px;font-size:13px;color:#64748b;">
        If the button does not work, paste this link into a new tab:
      </p>
      <p style="word-break:break-all;font-size:12px;color:#475569;background:#f8fafc;padding:10px 12px;border-radius:8px;border:1px solid #e2e8f0;">
        ${magicLink}
      </p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;">
      <p style="margin:0;font-size:12px;color:#94a3b8;">
        If you did not request this, you can ignore the email — your account has not been changed.
        Sent by wagecheck.co.uk on behalf of the account holder.
      </p>
    </div>`;
  const text =
    `wagecheck sign-in\n\n` +
    `We received a request to recover the API key for the wagecheck account tied to this email.\n` +
    `Open this link within 30 minutes to retrieve it:\n\n${magicLink}\n\n` +
    `If you did not request this, you can ignore the email.\n`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: fromAddress, to: [to], subject, html, text }),
    });
    if (!res.ok) {
      const body = await res.text();
      return { ok: false, error: `Resend ${res.status}: ${body.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'fetch failed' };
  }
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

  // Brute-force + email-enumeration protection: max 5 recovery requests
  // per 5 minutes per IP. Each request would send a real email via Resend
  // on success, so we want to be strict.
  if (isRateLimited(getClientIp(req), 5, 5 * 60_000)) {
    return sendJson(res, 429, {
      error: 'Too many recovery requests from your IP. Please wait a few minutes and try again.',
    });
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

  const emailResult = await sendRecoveryEmail(customer.email, magicLink);
  if (!emailResult.ok) {
    console.warn(
      `[recover] email send failed for ${customer.email} (customer ${customer.customer_id}): ${emailResult.error}. Falling back to in-response link.`,
    );
  } else {
    console.log(`[recover] email sent for ${customer.email} (customer ${customer.customer_id})`);
  }

  return sendJson(res, 200, {
    success: true,
    sent_to: customer.email,
    email_delivered: emailResult.ok,
    magic_link: emailResult.ok ? undefined : magicLink,
    expires_in_minutes: TOKEN_TTL_SECONDS / 60,
    note: emailResult.ok
      ? 'A sign-in link has been emailed to you. It expires in 30 minutes.'
      : 'Email delivery is not configured on this deployment — the link is shown here so the UI can still surface it. (Reason: ' + (emailResult.error ?? 'unknown') + ')',
  });
}
