/**
 * POST /api/account/claim-recovery
 *
 * Exchanges a one-time recovery token (from /api/account/recover) for a
 * freshly-issued API key. The old key is revoked; the new raw key is
 * returned ONCE (same contract as signup).
 *
 * Once Resend is wired up, the email goes directly to the user. For now
 * the link is shown in the recover response, so this endpoint runs as
 * soon as /dashboard/?recover=… loads.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import {
  getStore,
  KEYS,
  CustomerRecord,
  ApiKeyRecord,
} from '../../src/lib/storage';
import { generateRawKey, hashKey } from '../../src/lib/api-auth';

interface ClaimBody {
  token?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const body = (req.body ?? {}) as ClaimBody;
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) {
    return sendJson(res, 400, { error: 'A recovery token is required.' });
  }

  const store = getStore();
  const customerId = await store.get(`wc:recover:${token}`);
  if (!customerId) {
    return sendJson(res, 410, {
      error: 'This recovery link has expired or already been used. Request a new one from /signup/.',
      code: 'token_expired',
    });
  }

  // Delete the token immediately so it can't be reused.
  await store.del(`wc:recover:${token}`);

  const customerJson = await store.get(KEYS.customer(customerId));
  if (!customerJson) {
    return sendJson(res, 500, { error: 'Account record is missing. Contact support.' });
  }
  const customer = JSON.parse(customerJson) as CustomerRecord;

  // Revoke any existing active keys for this customer.
  const apiKeysJson = await store.get(KEYS.apiKeysForCustomer(customerId));
  const apiKeys: ApiKeyRecord[] = apiKeysJson ? JSON.parse(apiKeysJson) : [];
  const now = new Date().toISOString();
  for (const k of apiKeys) {
    if (!k.revoked_at) {
      k.revoked_at = now;
      await store.set(KEYS.apiKey(k.key_id), JSON.stringify(k));
    }
  }

  // Issue a new key.
  const testMode = (process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_test_');
  const rawKey = generateRawKey(testMode);
  const keyHash = hashKey(rawKey);
  const keyId = `key_${(await store.incr(KEYS.apiKeyIdCounter)).toString().padStart(6, '0')}`;

  const apiKey: ApiKeyRecord = {
    key_id: keyId,
    customer_id: customerId,
    key_hash: keyHash,
    label: 'recovered',
    last_used_at: null,
    created_at: now,
    revoked_at: null,
  };

  await store.set(KEYS.apiKey(keyId), JSON.stringify(apiKey));
  await store.set(KEYS.apiKeyByHash(keyHash), keyId);

  const updatedKeys = [...apiKeys, apiKey];
  await store.set(KEYS.apiKeysForCustomer(customerId), JSON.stringify(updatedKeys));

  return sendJson(res, 200, {
    success: true,
    customer_id: customerId,
    email: customer.email,
    plan: customer.plan,
    api_key: rawKey,         // shown once
    api_key_prefix: testMode ? 'wc_test_' : 'wc_live_',
    key_id: keyId,
    message: 'New API key issued. Save it — it will not be shown again.',
  });
}
