/**
 * API tier definitions for the wagecheck monetisation layer.
 *
 * Source of truth for: quota per month, requests-per-minute, and which
 * Stripe price ID maps to which tier. Price IDs are read from env at
 * module load so the same code works for both Stripe test mode and live.
 *
 * The free tier is a fallback for callers who arrive without an API key —
 * they get the per-IP rate limit we already had. Anyone with a key is
 * billed against the quota of their plan.
 */

export type PlanId = 'free' | 'builder' | 'pro' | 'business';

export interface Tier {
  id: PlanId;
  name: string;
  monthlyQuota: number;        // soft cap per calendar month
  rateLimitPerMinute: number;  // burst cap
  monthlyPriceGbp: number;     // 0 for free
  description: string;
  stripePriceEnvVar: string | null; // env var name holding the Stripe price ID
}

const PRICE_BUILDER = process.env.STRIPE_PRICE_BUILDER;
const PRICE_PRO = process.env.STRIPE_PRICE_PRO;
const PRICE_BUSINESS = process.env.STRIPE_PRICE_BUSINESS;

export const TIERS: Record<PlanId, Tier> = {
  free: {
    id: 'free',
    name: 'Free',
    monthlyQuota: 1_000,
    rateLimitPerMinute: 60,
    monthlyPriceGbp: 0,
    description: 'For prototyping and small personal projects. Anonymous callers only.',
    stripePriceEnvVar: null,
  },
  builder: {
    id: 'builder',
    name: 'Builder',
    monthlyQuota: 25_000,
    rateLimitPerMinute: 300,
    monthlyPriceGbp: 29,
    description: 'For indie developers and side projects with growing traffic.',
    stripePriceEnvVar: 'STRIPE_PRICE_BUILDER',
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    monthlyQuota: 250_000,
    rateLimitPerMinute: 1_000,
    monthlyPriceGbp: 99,
    description: 'For production fintech, payroll, HR, and comparison apps.',
    stripePriceEnvVar: 'STRIPE_PRICE_PRO',
  },
  business: {
    id: 'business',
    name: 'Business',
    monthlyQuota: 1_000_000,
    rateLimitPerMinute: 5_000,
    monthlyPriceGbp: 349,
    description: 'For high-volume integrations and payroll SaaS at scale.',
    stripePriceEnvVar: 'STRIPE_PRICE_BUSINESS',
  },
};

export function tierForPriceId(priceId: string | null | undefined): PlanId {
  if (!priceId) return 'free';
  if (priceId === PRICE_BUILDER) return 'builder';
  if (priceId === PRICE_PRO) return 'pro';
  if (priceId === PRICE_BUSINESS) return 'business';
  return 'free';
}

export function tierForCustomerPlan(plan: string | null | undefined): PlanId {
  if (plan === 'builder' || plan === 'pro' || plan === 'business' || plan === 'free') {
    return plan;
  }
  return 'free';
}

export function paidTiers(): Tier[] {
  return [TIERS.builder, TIERS.pro, TIERS.business];
}
