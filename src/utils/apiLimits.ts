/**
 * Rate limit for the public API, shared by the handlers and the published
 * OpenAPI spec so the two cannot drift apart.
 *
 * Applied per IP address by isRateLimited() in api/_lib.ts.
 *
 * Note this is a burst limit, not a monthly allowance: 10 requests per
 * minute per IP. The window is one minute.
 */
export const API_RATE_LIMIT_PER_MINUTE = 10;

/** The length of the rate limit window, in milliseconds. */
export const API_RATE_LIMIT_WINDOW_MS = 60_000;
