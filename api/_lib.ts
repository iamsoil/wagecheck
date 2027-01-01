import type { VercelRequest, VercelResponse } from '@vercel/node';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, max-age=0',
};

/**
 * Extract the originating client IP from a Vercel request.
 *
 * Vercel sets `x-real-ip` to the client IP for all requests. When the
 * request passes through additional proxies, `x-forwarded-for` is a
 * comma-separated list where the leftmost is the original client. We
 * trust the leftmost x-forwarded-for and fall back to x-real-ip.
 *
 * For higher-traffic endpoints we should add a per-route allowlist of
 * trusted proxies. For now this is good enough for brute-force protection.
 */
export function getClientIp(req: VercelRequest): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    const first = xff.split(',')[0]?.trim();
    if (first) return first;
  }
  const xri = req.headers['x-real-ip'];
  if (typeof xri === 'string' && xri.length > 0) return xri.trim();
  return 'unknown';
}

// In-memory rate limiting per serverless function instance. Per-instance
// means cold starts reset the count — that's an acceptable limitation
// for brute-force protection because attackers hammer the same instance
// many times before warming another. For production-grade limits, use
// Upstash/Redis or Vercel KV.
const hits = new Map<string, number[]>();

/**
 * Records a hit for `ip` and returns true if the limit (over `windowMs`)
 * has been exceeded. The current timestamp is counted toward the limit
 * so the limit+1th request is the one that gets blocked.
 *
 * Default is 10 requests / 60s. Pass stricter limits for sensitive
 * endpoints (signup, recover, password reset).
 */
export function isRateLimited(ip: string, limit = 10, windowMs = 60_000): boolean {
  const now = Date.now();
  const timestamps = (hits.get(ip) ?? []).filter(t => now - t < windowMs);
  timestamps.push(now);
  hits.set(ip, timestamps);
  return timestamps.length > limit;
}

export function sendJson(res: VercelResponse, status: number, body: unknown) {
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    res.setHeader(key, value);
  }
  return res.status(status).json(body);
}
