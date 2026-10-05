import type { VercelResponse } from '@vercel/node';

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, max-age=0',
};

// In-memory rate limiting per serverless function instance (10 requests / min / IP)
const hits = new Map<string, number[]>();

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
