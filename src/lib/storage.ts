/**
 * Storage abstraction for the wagecheck API monetisation layer.
 *
 * Why this exists: Vercel KV is the production target, but the same
 * interface must work in local dev (no KV available) so we can build and
 * test without provisioning KV first. The interface is intentionally tiny
 * (get / set / delete / incr) so swapping the backend is one line.
 *
 * Backend resolution at module load:
 *   1. `KV_REST_API_URL` + `KV_REST_API_TOKEN` env vars set → Vercel KV.
 *   2. Otherwise → in-memory Map (dev only; per-serverless-instance, so
 *      data is NOT shared across instances and is lost on cold start).
 *
 * Never commit a real KV token. The env file lives at the deploy boundary
 * and is gitignored.
 */

type Backend = 'vercel-kv' | 'memory';

interface KVStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, opts?: { exSeconds?: number }): Promise<void>;
  del(key: string): Promise<void>;
  incr(key: string, by?: number): Promise<number>;
  close(): Promise<void>;
}

function resolveBackend(): Backend {
  // Vercel KV (retired) and Upstash for Redis both expose the same
  // REST interface. The integration can name the env vars either:
  //   - KV_REST_API_URL + KV_REST_API_TOKEN (the names this code uses),
  //   - <CONNECTION_NAME>_KV_REST_API_URL + <…>_TOKEN (Upstash default).
  // Accept either, and prefer the unprefixed form when both are set.
  if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) return 'vercel-kv';
  for (const key of Object.keys(process.env)) {
    if (key.endsWith('_KV_REST_API_URL') && process.env[`${key.replace(/_URL$/, '_TOKEN')}`]) {
      return 'vercel-kv';
    }
  }
  return 'memory';
}

function createStore(): KVStore {
  const backend = resolveBackend();
  if (backend === 'vercel-kv') return new VercelKVStore();
  return new MemoryStore();
}

class MemoryStore implements KVStore {
  private map = new Map<string, { value: string; expiresAt?: number }>();

  async get(key: string): Promise<string | null> {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt && entry.expiresAt < Date.now()) {
      this.map.delete(key);
      return null;
    }
    return entry.value;
  }

  async set(key: string, value: string, opts?: { exSeconds?: number }): Promise<void> {
    this.map.set(key, {
      value,
      expiresAt: opts?.exSeconds ? Date.now() + opts.exSeconds * 1000 : undefined,
    });
  }

  async del(key: string): Promise<void> {
    this.map.delete(key);
  }

  async incr(key: string, by = 1): Promise<number> {
    const entry = this.map.get(key);
    const current = entry ? Number(entry.value) || 0 : 0;
    const next = current + by;
    await this.set(key, String(next), entry?.expiresAt ? { exSeconds: Math.ceil((entry.expiresAt - Date.now()) / 1000) } : undefined);
    return next;
  }

  async close(): Promise<void> {
    this.map.clear();
  }
}

class VercelKVStore implements KVStore {
  private base: string;
  private headers: Record<string, string>;
  private debugTokenPrefix: string;

  constructor() {
    // Resolve env var name at construction time so Upstash's
    // <CONNECTION>_KV_REST_API_URL form is picked up alongside the
    // plain KV_REST_API_URL form.
    const urlVar =
      process.env.KV_REST_API_URL ??
      Object.keys(process.env).find((k) => k.endsWith('_KV_REST_API_URL'));
    const tokenVar =
      process.env.KV_REST_API_TOKEN ??
      (urlVar ? process.env[urlVar.replace(/_URL$/, '_TOKEN')] : undefined);
    if (!urlVar || !tokenVar) {
      throw new Error('KV env vars not set (looked for KV_REST_API_URL/TOKEN or *_KV_REST_API_URL/TOKEN).');
    }
    this.base = process.env[urlVar]!;
    const token = process.env[tokenVar]!;
    this.headers = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
    // DEBUG: surface the env var name + token prefix on first use so we
    // can see in Vercel logs whether the right env var is wired up.
    // Lasts only while debugging Block 1; remove after.
    this.debugTokenPrefix = token.slice(0, 8);
    console.log(`[KV DEBUG] urlVar=${urlVar} tokenVar=${tokenVar} tokenPrefix=${this.debugTokenPrefix} tokenLen=${token.length}`);
  }

  private async call(cmd: unknown[]): Promise<unknown> {
    const res = await fetch(`${this.base}`, {
      method: 'POST',
      headers: this.headers,
      body: JSON.stringify(cmd),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Vercel KV error ${res.status}: ${text.slice(0, 200)}`);
    }
    const j = (await res.json()) as { result: unknown };
    return j.result;
  }

  async get(key: string): Promise<string | null> {
    const r = await this.call(['GET', key]);
    return r == null ? null : String(r);
  }

  async set(key: string, value: string, opts?: { exSeconds?: number }): Promise<void> {
    if (opts?.exSeconds) {
      await this.call(['SET', key, value, 'EX', opts.exSeconds]);
    } else {
      await this.call(['SET', key, value]);
    }
  }

  async del(key: string): Promise<void> {
    await this.call(['DEL', key]);
  }

  async incr(key: string, by = 1): Promise<number> {
    return Number(await this.call(['INCRBY', key, by]));
  }

  async close(): Promise<void> {
    /* nothing to close for HTTP-backed KV */
  }
}

// Lazy singleton — the first call resolves the backend.
let _store: KVStore | null = null;
export function getStore(): KVStore {
  if (!_store) _store = createStore();
  return _store;
}

// --- Typed helpers for the records this app stores ---

export interface CustomerRecord {
  customer_id: string;            // wc:customer:{id}
  email: string;
  stripe_customer_id: string;
  stripe_subscription_id: string | null;
  plan: 'free' | 'builder' | 'pro' | 'business';
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  current_period_end: string | null;
  created_at: string;
}

export interface ApiKeyRecord {
  key_id: string;
  customer_id: string;
  key_hash: string;
  label: string;
  last_used_at: string | null;
  created_at: string;
  revoked_at: string | null;
}

export const KEYS = {
  customer: (id: string) => `wc:customer:${id}`,
  customerByEmail: (email: string) => `wc:customer:by-email:${email.toLowerCase()}`,
  customerByStripe: (sid: string) => `wc:customer:by-stripe:${sid}`,
  apiKey: (id: string) => `wc:key:${id}`,
  apiKeyByHash: (hash: string) => `wc:key:by-hash:${hash}`,
  apiKeysForCustomer: (cid: string) => `wc:keys:for:${cid}`,
  usage: (keyId: string, yyyymm: string) => `wc:usage:${keyId}:${yyyymm}`,
  customerIdCounter: 'wc:counters:customer_id',
  apiKeyIdCounter: 'wc:counters:key_id',
};

export function currentYYYYMM(now = new Date()): string {
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}${m}`;
}
