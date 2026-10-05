import type { VercelRequest, VercelResponse } from '@vercel/node';
import { calculateStampDuty, StampDutyLocation, StampDutyBuyerType } from '../src/utils/tax';
import { sendJson, isRateLimited } from './_lib';

const VALID_LOCATIONS: StampDutyLocation[] = ['england', 'wales', 'scotland'];
const VALID_BUYER_TYPES: StampDutyBuyerType[] = ['first-time-buyer', 'standard', 'buy-to-let', 'non-uk-resident'];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon').split(',')[0].trim();
  if (isRateLimited(clientIp, 10, 60_000)) {
    return sendJson(res, 429, { error: 'Rate limit exceeded (10 requests per minute on free tier).' });
  }

  const body = req.body || {};

  const propertyPrice = Number(body.propertyPrice ?? body.price);
  if (!Number.isFinite(propertyPrice) || propertyPrice < 0 || propertyPrice > 100_000_000) {
    return sendJson(res, 400, { error: 'propertyPrice is required and must be a number between 0 and 100,000,000.' });
  }

  const location: StampDutyLocation = VALID_LOCATIONS.includes(body.location) ? body.location : 'england';
  const buyerType: StampDutyBuyerType = VALID_BUYER_TYPES.includes(body.buyerType) ? body.buyerType : 'standard';

  try {
    const calculation = calculateStampDuty(propertyPrice, location, buyerType);

    return sendJson(res, 200, {
      success: true,
      data: calculation,
      meta: {
        engine: 'wagecheck-v1',
        taxYear: '2026-27',
        disclaimer: 'This API returns estimates only and does not constitute legal or tax advice.',
        docs: 'https://www.wagecheck.co.uk/api-docs/',
      },
    });
  } catch (err: any) {
    return sendJson(res, 500, { error: 'Calculation error: ' + (err?.message || 'Unknown error') });
  }
}
