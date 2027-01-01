/**
 * GET /api/debug/webhook-events
 *
 * Lists Stripe webhook events that this deploy has already processed
 * (idempotency dedup records). Each event id appears once, kept for
 * 30 days from processing time. Returns up to 100 most-recent keys.
 *
 * Safe to call from a browser. Delete once Stripe webhook activity is
 * verified in production.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { getStore } from '../../src/lib/storage';

const PREFIX = 'wc:webhook:event:';
const LIMIT = 100;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Use GET.' });
  }

  try {
    const store = getStore();
    const keys = await store.listByPrefix(PREFIX, LIMIT);
    // Strip the prefix and return event ids, newest first.
    // (Storage doesn't expose insert timestamps on wc_kv, so we sort by id
    //  lexicographically — Stripe event ids are roughly time-ordered
    //  lexicographically because they include a unix timestamp prefix.)
    const eventIds = keys
      .map((k) => k.slice(PREFIX.length))
      .filter((id) => id.startsWith('evt_'))
      .sort()
      .reverse();
    return sendJson(res, 200, {
      count: eventIds.length,
      limit: LIMIT,
      event_ids: eventIds,
      note:
        eventIds.length === 0
          ? 'No webhook events processed yet — first will appear after a checkout.session.completed or customer.subscription.* event lands.'
          : `Most recent first. ${eventIds.length} of last ${LIMIT} (30-day window) shown.`,
    });
  } catch (e: any) {
    return sendJson(res, 500, { error: e?.message ?? 'unknown' });
  }
}
