/**
 * GET /api/debug/kv
 *
 * Returns the env var state for the KV connection. Redacts all but the
 * first 6 and last 4 chars of any token so we can compare values without
 * leaking secrets in chat.
 *
 * DELETE THIS FILE once the KV auth issue is resolved.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';

function redact(s: string | undefined): { present: boolean; len: number; prefix: string; suffix: string } {
  if (!s) return { present: false, len: 0, prefix: '', suffix: '' };
  return {
    present: true,
    len: s.length,
    prefix: s.slice(0, 6),
    suffix: s.slice(-4),
  };
}

export default function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use GET.' });
  }

  // Find every env var that looks KV-related.
  const kvRelated: Record<string, { present: boolean; len: number; prefix: string; suffix: string }> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (
      name === 'KV_REST_API_URL' ||
      name === 'KV_REST_API_TOKEN' ||
      name.endsWith('_KV_REST_API_URL') ||
      name.endsWith('_KV_REST_API_TOKEN')
    ) {
      kvRelated[name] = redact(value);
    }
  }

  return sendJson(res, 200, {
    success: true,
    note: 'Diagnostic only. DELETE this endpoint after KV auth is working.',
    kv_env_vars: kvRelated,
    stripe_env_vars: {
      STRIPE_SECRET_KEY: redact(process.env.STRIPE_SECRET_KEY),
      STRIPE_WEBHOOK_SECRET: redact(process.env.STRIPE_WEBHOOK_SECRET),
      STRIPE_PRICE_BUILDER: redact(process.env.STRIPE_PRICE_BUILDER),
      STRIPE_PRICE_PRO: redact(process.env.STRIPE_PRICE_PRO),
      STRIPE_PRICE_BUSINESS: redact(process.env.STRIPE_PRICE_BUSINESS),
    },
  });
}
