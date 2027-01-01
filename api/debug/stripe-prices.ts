/**
 * GET /api/debug/stripe-prices
 *
 * Diagnostic to identify why Pro checkout fails. Returns:
 *  - First/last 8 chars of each STRIPE_PRICE_* env var (safe to expose)
 *  - Stripe retrieval result for each (valid / not_found / error)
 *  - Full list of live prices on the account with product name + amount
 *  - Live test: attempts checkout.sessions.create() for each paid price
 *    with a throwaway customer, and returns the EXACT Stripe error if any.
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

async function stripeGet(secretKey: string, path: string): Promise<{ ok: boolean; status: number; body: any }> {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const body = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body };
}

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

  // 1. Try to retrieve each env-var price from Stripe.
  const checks: Record<string, any> = {};
  for (const [tier, id] of Object.entries(slots)) {
    if (!id) {
      checks[tier] = { slot_value: '(unset)', stripe: { ok: false, error: 'env var not set' } };
      continue;
    }
    const r = await stripeGet(secretKey, `prices/${id}`);
    if (r.ok) {
      checks[tier] = {
        slot_value: safeSlice(id),
        stripe: {
          ok: true,
          id: r.body.id,
          active: r.body.active,
          currency: r.body.currency,
          unit_amount: r.body.unit_amount,
          product_id: r.body.product,
          recurring: r.body.recurring?.interval ?? null,
          nickname: r.body.nickname ?? null,
          type: r.body.type,
        },
      };
    } else {
      checks[tier] = {
        slot_value: safeSlice(id),
        stripe: {
          ok: false,
          status: r.status,
          error: r.body.error?.message ?? r.body.error?.code ?? 'unknown',
          code: r.body.error?.code,
          type: r.body.error?.type,
        },
      };
    }
  }

  // 2. List all live prices on the account.
  let allPrices: any[] = [];
  let listError: string | null = null;
  {
    const r = await stripeGet(secretKey, 'prices?limit=100&active=true');
    if (r.ok && Array.isArray(r.body.data)) {
      const productIds = Array.from(new Set(r.body.data.map((p: any) => p.product))).slice(0, 20) as string[];
      const productMap: Record<string, string> = {};
      await Promise.all(
        productIds.map(async (pid) => {
          const pr = await stripeGet(secretKey, `products/${pid}`);
          if (pr.ok) productMap[pid] = pr.body.name ?? pr.body.id;
        }),
      );
      allPrices = r.body.data.map((p: any) => ({
        id: p.id,
        active: p.active,
        currency: p.currency,
        unit_amount: p.unit_amount,
        recurring_interval: p.recurring?.interval ?? null,
        nickname: p.nickname ?? null,
        type: p.type,
        product_id: p.product,
        product_name: productMap[p.product] ?? '(not loaded)',
        assigned_to_slot:
          p.id === slots.builder ? 'builder' :
          p.id === slots.pro ? 'pro' :
          p.id === slots.business ? 'business' : null,
      }));
    } else {
      listError = r.body.error?.message ?? `Stripe ${r.status}`;
    }
  }

  // 3. LIVE TEST: try to actually create a Checkout Session for each paid
  //    price — exactly what signup.ts does. Uses one throwaway customer
  //    and immediately expires the session so it doesn't pollute Stripe.
  const checkoutTests: Record<string, any> = {};
  let throwawayCustomerId: string | null = null;
  for (const tier of ['builder', 'pro', 'business']) {
    const id = slots[tier as keyof typeof slots];
    if (!id) { checkoutTests[tier] = { ok: false, error: 'no price id' }; continue; }
    try {
      if (!throwawayCustomerId) {
        const custParams = new URLSearchParams({ email: `diag+${Date.now()}@wagecheck-test.example` });
        const cr = await fetch('https://api.stripe.com/v1/customers', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: custParams.toString(),
        });
        const cb: any = await cr.json();
        if (!cr.ok) {
          checkoutTests[tier] = { ok: false, status: cr.status, error: cb.error?.message ?? 'customer.create failed', code: cb.error?.code, type: cb.error?.type };
          continue;
        }
        throwawayCustomerId = cb.id;
      }
      const customerIdForCheckout: string = throwawayCustomerId as string;

      const params = new URLSearchParams();
      params.set('mode', 'subscription');
      params.set('customer', customerIdForCheckout);
      params.append('line_items[0][price]', id);
      params.set('line_items[0][quantity]', '1');
      params.set('success_url', 'https://www.wagecheck.co.uk/dashboard?upgraded=1');
      params.set('cancel_url', 'https://www.wagecheck.co.uk/pricing?cancelled=1');
      params.set('metadata[wagecheck_diag]', '1');

      const sr = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const sb: any = await sr.json();
      if (sr.ok) {
        checkoutTests[tier] = {
          ok: true,
          session_id_prefix: (sb.id?.slice(0, 14) ?? '') + '…',
          mode: sb.mode,
          payment_status: sb.payment_status,
          amount_total: sb.amount_total,
          currency: sb.currency,
        };
        try {
          await fetch(`https://api.stripe.com/v1/checkout/sessions/${sb.id}/expire`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${secretKey}` },
          });
        } catch (_) { /* ignore */ }
      } else {
        checkoutTests[tier] = {
          ok: false,
          status: sr.status,
          error: sb.error?.message ?? 'unknown',
          code: sb.error?.code,
          type: sb.error?.type,
          param: sb.error?.param ?? null,
          decline_code: sb.error?.decline_code ?? null,
        };
      }
    } catch (e: any) {
      checkoutTests[tier] = { ok: false, error: e?.message ?? 'fetch failed' };
    }
  }

  return sendJson(res, 200, {
    stripe_account_id_prefix: safeSlice(secretKey),
    env_var_slots: checks,
    all_live_prices: listError ? null : allPrices,
    all_live_prices_error: listError,
    checkout_session_live_tests: checkoutTests,
    hint:
      'If env_var_slots.<tier>.stripe.ok is true but checkout_session_live_tests.<tier>.ok is false, ' +
      'the price ID is valid but Stripe refuses to create a checkout session for it. Read the error ' +
      'message in the failing tier — common causes: restricted key lacks checkout.sessions.write, ' +
      'price currency does not match account default, product has tax/shipping settings that need attention.',
  });
}
