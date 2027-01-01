/**
 * GET /api/debug/stripe-prices
 *
 * Diagnostic to identify the correct Pro price ID. Returns:
 *  - First/last 8 chars of each STRIPE_PRICE_* env var (safe to expose)
 *  - Stripe retrieval result for each (valid / not_found / error)
 *  - Full list of live prices on the account with product name + amount
 *
 * Safe to call from a browser — never returns the full Stripe key or price ID.
 * Delete this endpoint once Pro checkout works.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { sendJson, CORS_HEADERS } from '../_lib';

const safeSlice = (s: string | undefined): string => {
  if (!s) return '(unset)';
  if (s.length <= 16) return `${s.slice(0, 4)}…${s.slice(-4)} (len ${s.length})`;
  return `${s.slice(0, 12)}…${s.slice(-6)} (len ${s.length})`;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    return sendJson(res, 405, { error: 'Use GET.' });
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    return sendJson(res, 500, { error: 'STRIPE_SECRET_KEY not set in this deploy.' });
  }

  const slots = {
    builder: process.env.STRIPE_PRICE_BUILDER,
    pro: process.env.STRIPE_PRICE_PRO,
    business: process.env.STRIPE_PRICE_BUSINESS,
  };

  // Try to retrieve each env-var price from Stripe.
  const checks: Record<string, any> = {};
  for (const [tier, id] of Object.entries(slots)) {
    if (!id) {
      checks[tier] = { slot_value: '(unset)', stripe: { ok: false, error: 'env var not set' } };
      continue;
    }
    try {
      const r = await fetch(`https://api.stripe.com/v1/prices/${id}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      const body: any = await r.json();
      if (r.ok) {
        checks[tier] = {
          slot_value: safeSlice(id),
          stripe: {
            ok: true,
            id: body.id,
            active: body.active,
            currency: body.currency,
            unit_amount: body.unit_amount,
            product_id: body.product,
            recurring: body.recurring?.interval ?? null,
            nickname: body.nickname ?? null,
          },
        };
      } else {
        checks[tier] = {
          slot_value: safeSlice(id),
          stripe: { ok: false, status: r.status, error: body.error?.message ?? body.error?.code ?? 'unknown', code: body.error?.code },
        };
      }
    } catch (e: any) {
      checks[tier] = {
        slot_value: safeSlice(id),
        stripe: { ok: false, error: e?.message ?? 'fetch failed' },
      };
    }
  }

  // List all live prices on the account so the user can identify the Pro one.
  let allPrices: any[] = [];
  let listError: string | null = null;
  try {
    const r = await fetch('https://api.stripe.com/v1/prices?limit=100&active=true', {
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const body: any = await r.json();
    if (r.ok && Array.isArray(body.data)) {
      // Pull product name for each price. Stripe returns product as an id only
      // by default; embed-expand would be cheaper but the list endpoint caps
      // at 10 expanded fields. We fetch the first 20 product ids in parallel.
      const productIds = Array.from(new Set(body.data.map((p: any) => p.product))).slice(0, 20) as string[];
      const productMap: Record<string, string> = {};
      await Promise.all(
        productIds.map(async (pid) => {
          try {
            const pr = await fetch(`https://api.stripe.com/v1/products/${pid}`, {
              headers: { Authorization: `Bearer ${secretKey}` },
            });
            const pbody: any = await pr.json();
            if (pr.ok) productMap[pid] = pbody.name ?? pbody.id;
          } catch (_) { /* ignore */ }
        }),
      );
      allPrices = body.data.map((p: any) => ({
        id: p.id,
        active: p.active,
        currency: p.currency,
        unit_amount: p.unit_amount,
        recurring_interval: p.recurring?.interval ?? null,
        nickname: p.nickname ?? null,
        product_id: p.product,
        product_name: productMap[p.product] ?? '(product name not loaded)',
        // Mark which slot this id is currently set in (if any)
        assigned_to_slot:
          p.id === slots.builder ? 'builder' :
          p.id === slots.pro ? 'pro' :
          p.id === slots.business ? 'business' : null,
      }));
    } else {
      listError = body.error?.message ?? `Stripe ${r.status}`;
    }
  } catch (e: any) {
    listError = e?.message ?? 'list fetch failed';
  }

  return sendJson(res, 200, {
    stripe_account_id_prefix: safeSlice(secretKey),
    env_var_slots: checks,
    all_live_prices: listError ? null : allPrices,
    all_live_prices_error: listError,
    hint:
      'Look for a price with `unit_amount` 9900 (£99) or 99.00 USD and a recurring monthly interval whose product name says "Pro". ' +
      'That id is what you need in `STRIPE_PRICE_PRO`. Update via Vercel dashboard → Settings → Environment Variables.',
  });
}
