-- Wagecheck storage schema (Supabase / Postgres)
-- Run this once in Supabase SQL Editor before deploying the new code.

-- Key-value store. Mirrors the Redis interface my code used to speak to,
-- so the storage layer swap doesn't need code changes elsewhere.
CREATE TABLE IF NOT EXISTS wc_kv (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wc_kv_expires
  ON wc_kv(expires_at)
  WHERE expires_at IS NOT NULL;

-- Atomic counters (for monthly usage totals and ID generation).
-- Plain `UPDATE … SET value = value + 1` works too, but using a single
-- RPC keeps the increment atomic under concurrent calls without serializable
-- isolation headaches.
CREATE TABLE IF NOT EXISTS wc_counters (
  name  TEXT PRIMARY KEY,
  value BIGINT NOT NULL DEFAULT 0
);

CREATE OR REPLACE FUNCTION wc_incr_counter(counter_name TEXT, increment_by BIGINT)
RETURNS BIGINT AS $$
DECLARE
  new_value BIGINT;
BEGIN
  INSERT INTO wc_counters (name, value)
    VALUES (counter_name, increment_by)
    ON CONFLICT (name) DO UPDATE SET value = wc_counters.value + EXCLUDED.value
    RETURNING value INTO new_value;
  RETURN new_value;
END;
$$ LANGUAGE plpgsql;

-- Optional: a helper to read a counter without incrementing.
CREATE OR REPLACE FUNCTION wc_get_counter(counter_name TEXT)
RETURNS BIGINT AS $$
DECLARE
  v BIGINT;
BEGIN
  SELECT value INTO v FROM wc_counters WHERE name = counter_name;
  RETURN COALESCE(v, 0);
END;
$$ LANGUAGE plpgsql;
