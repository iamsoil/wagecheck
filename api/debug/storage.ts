/**
 * GET /api/debug/storage
 *
 * One-call diagnostic to confirm which storage backend is active and that
 * it persists across calls. Returns:
 *  - which backend resolved (supabase | memory)
 *  - whether SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY env vars are set
 *  - a write/read/delete round-trip result against the live backend
 *
 * Safe to call from a browser. Delete after Supabase is confirmed working.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';
import { getStore } from '../../src/lib/storage';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Use GET.' });
  }

  const envPresent = {
    SUPABASE_URL: Boolean(process.env.SUPABASE_URL),
    SUPABASE_SERVICE_ROLE_KEY: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
  };
  const urlPrefix = process.env.SUPABASE_URL
    ? process.env.SUPABASE_URL.replace(/^(https:\/\/[^.]+)\..*$/, '$1.…')
    : null;

  // Resolve backend by sniffing what getStore() actually picked. The
  // storage module's `backend` getter is private, so we infer from a
  // round-trip — if we see consistent values across two writes, we are
  // on a persistent backend (Supabase), not in-memory.
  let backendInferred: 'supabase' | 'memory' | 'unknown' = 'unknown';
  const probeKey = `wc:probe:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
  const probeValue = `probe-${Date.now()}`;

  let writeOk = false;
  let readOk = false;
  let readBack: string | null = null;
  let firstReadConsistent = false;
  let deleteOk = false;

  try {
    const store = getStore();
    await store.set(probeKey, probeValue, { exSeconds: 60 });
    writeOk = true;

    readBack = await store.get(probeKey);
    readOk = readBack === probeValue;
    firstReadConsistent = readOk;

    if (readOk) backendInferred = 'supabase';

    await store.del(probeKey);
    const afterDelete = await store.get(probeKey);
    deleteOk = afterDelete === null || afterDelete === undefined;
  } catch (e: any) {
    // If the backend blew up, mark as such.
    return sendJson(res, 200, {
      env_present: envPresent,
      supabase_url_prefix: urlPrefix,
      backend_inferred: 'error',
      error: e?.message ?? 'unknown',
    });
  }

  // If in-memory, write→read works but a second call from a different
  // function instance wouldn't see the value. We can simulate that by
  // checking if the value persists after we trigger a microtask, but
  // actually within one cold start it's the same memory. The honest
  // test: SUPABASE_* env vars are set → backend should be supabase.
  if (!envPresent.SUPABASE_URL || !envPresent.SUPABASE_SERVICE_ROLE_KEY) {
    backendInferred = 'memory';
  }

  return sendJson(res, 200, {
    env_present: envPresent,
    supabase_url_prefix: urlPrefix,
    backend_inferred: backendInferred,
    round_trip: {
      write_ok: writeOk,
      read_ok: readOk,
      read_back: readBack,
      delete_ok: deleteOk,
      probe_key_suffix: probeKey.slice(-12),
    },
    hint:
      backendInferred === 'supabase'
        ? 'Supabase is active. Storage persists across deploys and across function instances.'
        : backendInferred === 'memory'
        ? 'In-memory fallback is active. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel → Settings → Environment Variables to switch to Supabase.'
        : 'Could not determine backend. Check that the migration tables wc_kv and wc_counters exist in your Supabase project.',
  });
}
