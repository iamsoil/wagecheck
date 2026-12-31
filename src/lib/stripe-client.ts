/**
 * Stripe client wrapper for the wagecheck monetisation layer.
 *
 * Initialised lazily — the first call to getStripe() reads
 * STRIPE_SECRET_KEY from the environment. If it's missing, every Stripe
 * call will throw a clear error rather than crashing the whole serverless
 * function on import.
 */

import Stripe from 'stripe';

let _stripe: Stripe | null = null;

export function getStripe(): Stripe {
  if (_stripe) return _stripe;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new Error('STRIPE_SECRET_KEY is not set. Add it to your environment (and to state/stripe.keys locally).');
  }
  _stripe = new Stripe(key, { apiVersion: '2024-06-20' });
  return _stripe;
}

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}
