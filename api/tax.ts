import type { VercelRequest, VercelResponse } from '@vercel/node';
import { calculateTakeHomePay, StudentLoanPlan, SalaryRegion, PensionType } from '../src/utils/tax';
import { API_RATE_LIMIT_PER_MINUTE, API_RATE_LIMIT_WINDOW_MS } from '../src/utils/apiLimits';
import { sendJson, isRateLimited } from './_lib';

const VALID_STUDENT_LOANS: StudentLoanPlan[] = ['none', 'plan1', 'plan2', 'plan4', 'plan5', 'postgraduate'];
const VALID_REGIONS: SalaryRegion[] = ['rest-of-uk', 'scotland'];
const VALID_PENSION_TYPES: PensionType[] = ['on-gross', 'qualifying'];

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === 'OPTIONS') {
    return sendJson(res, 204, {});
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method Not Allowed. Use POST.' });
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'anon').split(',')[0].trim();
  if (isRateLimited(clientIp, 10, 60000)) {
    return sendJson(res, 429, { error: 'Rate limit exceeded (10 requests per minute on free tier).' });
  }

  const body = req.body || {};

  const grossAnnualSalary = Number(body.grossAnnualSalary);
  if (!Number.isFinite(grossAnnualSalary) || grossAnnualSalary < 0 || grossAnnualSalary > 10_000_000) {
    return sendJson(res, 400, { error: 'grossAnnualSalary is required and must be a number between 0 and 10,000,000.' });
  }

  const pensionContributionPercent = Math.max(0, Math.min(100, Number(body.pensionContributionPercent ?? 0) || 0));
  const studentLoanPlan: StudentLoanPlan = VALID_STUDENT_LOANS.includes(body.studentLoanPlan)
    ? body.studentLoanPlan
    : 'none';
  const region: SalaryRegion = VALID_REGIONS.includes(body.region) ? body.region : 'rest-of-uk';
  const pensionType: PensionType = VALID_PENSION_TYPES.includes(body.pensionType) ? body.pensionType : 'on-gross';
  const annualBonus = Math.max(0, Number(body.annualBonus ?? 0) || 0);

  try {
    const calculation = calculateTakeHomePay({
      grossAnnualSalary,
      pensionContributionPercent,
      studentLoanPlan,
      region,
      pensionType,
      annualBonus: annualBonus > 0 ? annualBonus : undefined,
      taxCode: typeof body.taxCode === 'string' && body.taxCode.trim() ? body.taxCode.trim() : undefined,
      blindAllowance: Boolean(body.blindAllowance),
      marriageAllowance: Boolean(body.marriageAllowance),
      salarySacrifice: Math.max(0, Number(body.salarySacrifice ?? 0) || 0),
      childcareVouchers: Math.max(0, Number(body.childcareVouchers ?? 0) || 0),
      hoursPerWeek: Math.max(1, Math.min(168, Number(body.hoursPerWeek ?? 37.5) || 37.5)),
    });

    return sendJson(res, 200, {
      success: true,
      data: calculation,
      meta: {
        engine: 'wagecheck-v1',
        taxYear: '2026-27',
        disclaimer: 'This API returns estimates only and does not constitute formal financial or tax advice.',
        docs: 'https://www.wagecheck.co.uk/api-docs/',
      },
    });
  } catch (err: any) {
    return sendJson(res, 500, { error: 'Calculation error: ' + (err?.message || 'Unknown error') });
  }
}
