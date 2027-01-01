/**
 * GET /api/debug/kv
 *
 * Returns the env var state for the storage backend (now Supabase) plus
 * Stripe creds. Redacts all but the first 6 and last 4 chars of any
 * secret so we can compare values without leaking them in chat.
 *
 * DELETE THIS FILE once signup is working end-to-end.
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

  const storageEnv: Record<string, { present: boolean; len: number; prefix: string; suffix: string }> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (
      name === 'KV_REST_API_URL' ||
      name === 'KV_REST_API_TOKEN' ||
      name === 'SUPABASE_URL' ||
      name === 'SUPABASE_SERVICE_ROLE_KEY' ||
      name.endsWith('_KV_REST_API_URL') ||
      name.endsWith('_KV_REST_API_TOKEN')
    ) {
      storageEnv[name] = redact(value);
    }
  }

  return sendJson(res, 200, {
    success: true,
    note: 'Diagnostic only. DELETE this endpoint once storage + signup are working.',
    backend_resolved:
      process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
        ? 'supabase'
        : 'memory',
    storage_env_vars: storageEnv,
    stripe_env_vars: {
      STRIPE_SECRET_KEY: redact(process.env.STRIPE_SECRET_KEY),
      STRIPE_WEBHOOK_SECRET: redact(process.env.STRIPE_WEBHOOK_SECRET),
      STRIPE_PRICE_BUILDER: redact(process.env.STRIPE_PRICE_BUILDER),
      STRIPE_PRICE_PRO: redact(process.env.STRIPE_PRICE_PRO),
      STRIPE_PRICE_BUSINESS: redact(process.env.STRIPE_PRICE_BUSINESS),
    },
  });
}
