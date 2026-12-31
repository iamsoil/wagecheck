/**
 * GET /api/account/usage
 *
 * Returns the current month's request usage for the authenticated API
 * key's customer. Used by the dashboard.
 *
 * Auth: same `Authorization: Bearer wc_live_***` as the public API.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { authenticate } from '../../src/lib/api-auth';
import { getStore, KEYS, currentYYYYMM } from '../../src/lib/storage';
import { TIERS, PlanId } from '../../src/lib/api-tiers';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use GET.' });
  }

  const auth = await authenticate(req);
  if (!auth.ok) {
    return sendJson(res, auth.status, auth.body);
  }

  const store = getStore();
  const yyyymm = currentYYYYMM();
  const used = Number(await store.get(KEYS.usage(auth.apiKey.key_id, yyyymm)) ?? '0');
  const tier = TIERS[auth.plan as PlanId];

  return sendJson(res, 200, {
    success: true,
    customer_id: auth.customer.customer_id,
    email: auth.customer.email,
    plan: auth.plan,
    plan_name: tier.name,
    status: auth.customer.status,
    current_period_end: auth.customer.current_period_end,
    period: yyyymm,
    usage: {
      used,
      quota: tier.monthlyQuota,
      remaining: Math.max(0, tier.monthlyQuota - used),
      rate_limit_per_minute: tier.rateLimitPerMinute,
    },
    key: {
      key_id: auth.apiKey.key_id,
      label: auth.apiKey.label,
      created_at: auth.apiKey.created_at,
      last_used_at: auth.apiKey.last_used_at,
    },
  });
}
