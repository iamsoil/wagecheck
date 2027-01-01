/**
 * Storage abstraction for the wagecheck monetisation layer.
 *
 * Backend: Supabase (Postgres) via the REST API. The KVStore interface
 * (`get / set / del / incr`) is the same as before so callers don't need
 * to change. Counter keys (`wc:counters:*`) route to a dedicated
 * counters table for atomic increments.
 *
 * If Supabase env vars are not set, falls back to an in-memory Map
 * (only useful for local dev — data won't persist across function
 * instances).
 *
 * Env vars:
 *   - SUPABASE_URL
 *   - SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface KVStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, opts?: { exSeconds?: number }): Promise<void>;
  /**
   * Atomically sets `key` to `value` only if `key` does not exist.
   * Returns true if we claimed the key (this caller is the first), false
   * if it was already present. Used by webhooks for idempotency.
   */
  claimIfNew(key: string, value: string, opts?: { exSeconds?: number }): Promise<boolean>;
  del(key: string): Promise<void>;
  incr(key: string, by?: number): Promise<number>;
  /**
   * Returns up to `limit` keys matching the given prefix. Used by the
   * webhook event-log debug endpoint to list processed Stripe events.
   */
  listByPrefix(prefix: string, limit?: number): Promise<string[]>;
  close(): Promise<void>;
}

type Backend = 'supabase' | 'memory';

function resolveBackend(): Backend {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return 'supabase';
  return 'memory';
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

  async claimIfNew(key: string, value: string, opts?: { exSeconds?: number }): Promise<boolean> {
    const existing = this.map.get(key);
    if (existing && (!existing.expiresAt || existing.expiresAt >= Date.now())) {
      return false;
    }
    this.map.set(key, {
      value,
      expiresAt: opts?.exSeconds ? Date.now() + opts.exSeconds * 1000 : undefined,
    });
    return true;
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

  async listByPrefix(prefix: string, limit = 100): Promise<string[]> {
    const out: string[] = [];
    for (const [k, v] of this.map) {
      if (!k.startsWith(prefix)) continue;
      if (v.expiresAt && v.expiresAt < Date.now()) continue;
      out.push(k);
      if (out.length >= limit) break;
    }
    return out;
  }
}

class SupabaseStore implements KVStore {
  private client: SupabaseClient;
  private counterPrefix = 'wc:counters:';

  constructor() {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY missing.');
    }
    this.client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  private isCounterKey(key: string): boolean {
    return key.startsWith(this.counterPrefix);
  }

  private counterName(key: string): string {
    return key.slice(this.counterPrefix.length);
  }

  async get(key: string): Promise<string | null> {
    if (this.isCounterKey(key)) {
      const { data, error } = await this.client
        .rpc('wc_get_counter', { counter_name: this.counterName(key) });
      if (error) throw new Error(`Supabase get-counter error: ${error.message}`);
      if (data == null) return null;
      return String(data);
    }
    const { data, error } = await this.client
      .from('wc_kv')
      .select('value, expires_at')
      .eq('key', key)
      .maybeSingle();
    if (error) throw new Error(`Supabase get error: ${error.message}`);
    if (!data) return null;
    if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) return null;
    return data.value;
  }

  async set(key: string, value: string, opts?: { exSeconds?: number }): Promise<void> {
    if (this.isCounterKey(key)) {
      throw new Error(`Use incr() to modify a counter key: ${key}`);
    }
    const expires_at = opts?.exSeconds ? new Date(Date.now() + opts.exSeconds * 1000).toISOString() : null;
    const { error } = await this.client
      .from('wc_kv')
      .upsert({ key, value, expires_at }, { onConflict: 'key' });
    if (error) throw new Error(`Supabase set error: ${error.message}`);
  }

  async claimIfNew(key: string, value: string, opts?: { exSeconds?: number }): Promise<boolean> {
    if (this.isCounterKey(key)) {
      throw new Error(`claimIfNew does not apply to counter keys: ${key}`);
    }
    const expires_at = opts?.exSeconds ? new Date(Date.now() + opts.exSeconds * 1000).toISOString() : null;
    // upsert with ignoreDuplicates:true is atomic: if the key already
    // exists, no row is returned and no error is raised. If the insert
    // happened, `data` is a one-element array.
    const { data, error } = await this.client
      .from('wc_kv')
      .upsert({ key, value, expires_at }, { onConflict: 'key', ignoreDuplicates: true })
      .select('key');
    if (error) {
      // 23505 is unique-violation; treat as "already claimed" rather than throw.
      if ((error as any).code === '23505') return false;
      throw new Error(`Supabase claimIfNew error: ${error.message}`);
    }
    return Array.isArray(data) && data.length > 0;
  }

  async del(key: string): Promise<void> {
    if (this.isCounterKey(key)) {
      const { error } = await this.client
        .from('wc_counters')
        .delete()
        .eq('name', this.counterName(key));
      if (error) throw new Error(`Supabase del-counter error: ${error.message}`);
      return;
    }
    const { error } = await this.client.from('wc_kv').delete().eq('key', key);
    if (error) throw new Error(`Supabase del error: ${error.message}`);
  }

  async incr(key: string, by = 1): Promise<number> {
    if (!this.isCounterKey(key)) {
      throw new Error(`SupabaseStore.incr requires wc:counters:... key, got: ${key}`);
    }
    const { data, error } = await this.client
      .rpc('wc_incr_counter', { counter_name: this.counterName(key), increment_by: by });
    if (error) throw new Error(`Supabase incr error: ${error.message}`);
    if (data == null) throw new Error('Supabase incr returned null');
    return Number(data);
  }

  async close(): Promise<void> {
    /* no-op for HTTP client */
  }

  async listByPrefix(prefix: string, limit = 100): Promise<string[]> {
    // Supabase: query the wc_kv table with a LIKE on the key column.
    // Note: `key` is the primary key (text), so this scans but is fine for
    // small diagnostic listings (< few thousand rows).
    const likePattern = `${prefix}%`;
    const { data, error } = await this.client
      .from('wc_kv')
      .select('key, expires_at')
      .like('key', likePattern)
      .limit(limit);
    if (error) throw new Error(`Supabase listByPrefix error: ${error.message}`);
    if (!data) return [];
    const now = Date.now();
    return data
      .filter((r: any) => !r.expires_at || new Date(r.expires_at).getTime() > now)
      .map((r: any) => r.key as string);
  }
}

function createStore(): KVStore {
  const backend = resolveBackend();
  if (backend === 'supabase') return new SupabaseStore();
  return new MemoryStore();
}

let _store: KVStore | null = null;
export function getStore(): KVStore {
  if (!_store) _store = createStore();
  return _store;
}

export interface CustomerRecord {
  customer_id: string;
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
