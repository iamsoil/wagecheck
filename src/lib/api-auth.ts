/**
 * API key auth for the wagecheck monetisation layer.
 *
 * How callers authenticate:
 *   - Free (anonymous) callers: no header. They fall through to the
 *     per-IP rate limit we had before, capped at 1,000 req/month.
 *   - Paid callers: send `Authorization: Bearer wc_live_***`. The key is
 *     looked up in storage, validated against a SHA-256 hash, and the
 *     monthly usage counter is incremented atomically.
 *
 * Key format: `wc_live_<32 random base32 chars>` for live, `wc_test_<...>`
 * for test. We never store the raw key on the server — only its hash. The
 * raw key is shown to the customer ONCE at creation time and never again.
 *
 * All errors return a stable JSON shape: { error, code, ... } so the
 * OpenAPI doc can describe them once.
 */

import { createHash, randomBytes } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';
import { TIERS, PlanId } from './api-tiers';
import { getStore, ApiKeyRecord, CustomerRecord, KEYS, currentYYYYMM } from './storage';

export const KEY_PREFIX_LIVE = 'wc_live_';
export const KEY_PREFIX_TEST = 'wc_test_';

export interface AuthSuccess {
  ok: true;
  customer: CustomerRecord;
  apiKey: ApiKeyRecord;
  plan: PlanId;
  /** Monthly requests used so far (after incrementing this request). */
  usageThisMonth: number;
  /** Monthly quota for the plan. */
  quota: number;
  /** Requests-per-minute cap for the plan. */
  rateLimitPerMinute: number;
}

export interface AuthFailure {
  ok: false;
  status: number;
  body: { error: string; code: string };
}

export function generateRawKey(testMode = false): string {
  const prefix = testMode ? KEY_PREFIX_TEST : KEY_PREFIX_LIVE;
  const body = randomBytes(20).toString('base64url'); // 32 chars after base64url
  return `${prefix}${body}`;
}

export function hashKey(rawKey: string): string {
  return createHash('sha256').update(rawKey).digest('hex');
}

/**
 * Resolve the Authorization header to an authenticated customer, or a
 * typed failure. Does NOT consume a quota slot — quota is counted only
 * when `consume()` is called after a successful auth.
 */
export async function authenticate(req: VercelRequest): Promise<AuthSuccess | AuthFailure> {
  const header = req.headers.authorization || req.headers.Authorization;
  if (!header || typeof header !== 'string') {
    return { ok: false, status: 401, body: { error: 'Missing Authorization header.', code: 'auth_required' } };
  }
  const match = /^Bearer\s+(wc_(live|test)_[A-Za-z0-9_-]+)$/.exec(header.trim());
  if (!match) {
    return { ok: false, status: 401, body: { error: 'Malformed Authorization header. Expected: Bearer wc_live_…', code: 'auth_malformed' } };
  }
  const rawKey = match[1];
  const hash = hashKey(rawKey);

  const store = getStore();
  const keyId = await store.get(KEYS.apiKeyByHash(hash));
  if (!keyId) {
    return { ok: false, status: 401, body: { error: 'Invalid API key.', code: 'auth_invalid' } };
  }
  const apiKeyJson = await store.get(KEYS.apiKey(keyId));
  if (!apiKeyJson) {
    return { ok: false, status: 401, body: { error: 'Invalid API key.', code: 'auth_invalid' } };
  }
  const apiKey = JSON.parse(apiKeyJson) as ApiKeyRecord;
  if (apiKey.revoked_at) {
    return { ok: false, status: 401, body: { error: 'API key has been revoked.', code: 'auth_revoked' } };
  }

  const customerJson = await store.get(KEYS.customer(apiKey.customer_id));
  if (!customerJson) {
    return { ok: false, status: 500, body: { error: 'Customer record missing for valid API key.', code: 'internal' } };
  }
  const customer = JSON.parse(customerJson) as CustomerRecord;
  if (customer.status === 'canceled') {
    return { ok: false, status: 402, body: { error: 'Subscription canceled. Reactivate to continue.', code: 'sub_canceled' } };
  }
  const plan: PlanId = (customer.plan as PlanId) ?? 'free';
  const tier = TIERS[plan];

  return {
    ok: true,
    customer,
    apiKey,
    plan,
    usageThisMonth: 0,
    quota: tier.monthlyQuota,
    rateLimitPerMinute: tier.rateLimitPerMinute,
  };
}

/**
 * Increment monthly usage atomically and return the new value.
 * Called once per successful authenticated request.
 */
export async function consume(auth: AuthSuccess): Promise<number> {
  const store = getStore();
  const usageKey = KEYS.usage(auth.apiKey.key_id, currentYYYYMM());
  const used = await store.incr(usageKey);
  await store.set(KEYS.apiKey(auth.apiKey.key_id), JSON.stringify({ ...auth.apiKey, last_used_at: new Date().toISOString() }));
  return used;
}

/** Reset usage at the start of each month — wired in by webhook handler. */
export async function resetUsageForKey(keyId: string, yyyymm: string): Promise<void> {
  await getStore().del(KEYS.usage(keyId, yyyymm));
}
