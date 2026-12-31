/**
 * Rate limiting shared by /api/tax and /api/stamp-duty.
 *
 * Two layers:
 *   1. Per-key per-minute burst limit (sliding window via MemoryStore).
 *   2. Per-key monthly quota (incremented in api-auth.consume).
 *
 * Anonymous callers (no Authorization header) get the legacy per-IP
 * rate limit at 10 req/min — preserved exactly so existing API users
 * are not affected by this change.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { authenticate, consume, AuthSuccess, AuthFailure } from './api-auth';
import { isRateLimited, sendJson } from '../../api/_lib';

interface RateLimitResult {
  auth?: AuthSuccess;
  usageAfterConsume?: number;
}

export async function checkRateLimit(req: VercelRequest, res: VercelResponse): Promise<RateLimitResult | null> {
  const authHeader = req.headers.authorization || req.headers.Authorization;
  const hasKey = typeof authHeader === 'string' && authHeader.startsWith('Bearer wc_');

  if (!hasKey) {
    // Anonymous legacy path — unchanged from the previous behaviour.
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'anon')
      .split(',')[0]
      .trim();
    if (isRateLimited(clientIp, 10, 60_000)) {
      sendJson(res, 429, { error: 'Rate limit exceeded (10 requests per minute on free tier).' });
      return null;
    }
    return {};
  }

  // Authenticated path — quota + per-minute burst.
  const authResult = await authenticate(req);
  if (!authResult.ok) {
    sendJson(res, authResult.status, authResult.body);
    return null;
  }

  // Monthly quota check.
  const usage = await consume(authResult);
  if (usage > authResult.quota) {
    res.setHeader('X-RateLimit-Limit', String(authResult.quota));
    res.setHeader('X-RateLimit-Remaining', '0');
    res.setHeader('X-RateLimit-Reset', '0');
    sendJson(res, 429, {
      error: `Monthly quota exceeded (${authResult.quota.toLocaleString()} requests). Upgrade your plan or wait for the next billing cycle.`,
      code: 'quota_exceeded',
      quota: authResult.quota,
      plan: authResult.plan,
    });
    return null;
  }

  res.setHeader('X-RateLimit-Limit', String(authResult.quota));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, authResult.quota - usage)));
  res.setHeader('X-RateLimit-Plan', authResult.plan);
  return { auth: authResult, usageAfterConsume: usage };
}
