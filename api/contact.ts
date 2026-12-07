import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, isRateLimited } from './_lib';

/**
 * Turnstile siteverify for the contact form.
 *
 * The browser renders the Turnstile widget (site key is public) and sends the
 * resulting token here. Only this server-side check can confirm the visitor
 * is human — it calls Cloudflare's siteverify endpoint with the secret key,
 * which lives in Vercel env vars and never ships to the browser.
 *
 * Env vars required:
 *   TURNSTILE_SECRET    - the widget's Secret Key (Cloudflare dashboard → Turnstile)
 *   TURNSTILE_HOSTNAMES - comma-separated hostnames the widget may run on,
 *                         e.g. "www.wagecheck.co.uk,wagecheck.co.uk".
 *                         Never include localhost in the production value.
 */

const EXPECTED_HOSTNAMES = new Set(
  (process.env.TURNSTILE_HOSTNAMES ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
);

const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon')
    .split(',')[0]
    .trim();
  if (isRateLimited(clientIp, 10, 60_000)) {
    return sendJson(res, 429, { error: 'Too many requests. Please try again later.' });
  }

  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) {
    return sendJson(res, 500, { error: 'Server is missing the Turnstile secret. Contact the site owner.' });
  }

  const body = req.body || {};
  const token = typeof body['cf-turnstile-response'] === 'string' ? body['cf-turnstile-response'] : '';

  if (token.length === 0 || token.length > 2048 || EXPECTED_HOSTNAMES.size === 0) {
    return sendJson(res, 403, { error: 'Verification required.' });
  }

  let result: { success?: boolean; hostname?: string };
  try {
    const r = await fetch(SITEVERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token, remoteip: clientIp }),
    });
    if (!r.ok) throw new Error(`siteverify ${r.status}`);
    result = await r.json();
  } catch {
    return sendJson(res, 403, { error: 'Verification failed. Reload the page and try again.' });
  }

  const hostname = String(result.hostname ?? '').toLowerCase();
  if (!result.success || !EXPECTED_HOSTNAMES.has(hostname)) {
    return sendJson(res, 403, { error: 'Verification failed. Reload the page and try again.' });
  }

  return sendJson(res, 200, { success: true });
}
