export type StudentLoanPlan = 'none' | 'plan1' | 'plan2' | 'plan4' | 'plan5' | 'postgraduate';

export type SalaryRegion = 'rest-of-uk' | 'scotland';
export type PensionType = 'on-gross' | 'qualifying';

export type SalaryCalculationInput = {
  grossAnnualSalary: number;
  pensionContributionPercent: number;
  studentLoanPlan: StudentLoanPlan;
  region?: SalaryRegion;
  hoursPerWeek?: number;
  annualBonus?: number;
  taxCode?: string;
  blindAllowance?: boolean;
  marriageAllowance?: boolean;
  salarySacrifice?: number;
  childcareVouchers?: number;
  pensionType?: PensionType;
};

export type SalaryDeductionRow = {
  label: string;
  yearly: number;
  monthly: number;
  weekly: number;
  percentOfGross: number;
};

export type SalaryCalculationResult = {
  gross: number;
  bonus: number;
  pension: number;
  salaryAfterPension: number;
  personalAllowance: number;
  taxableIncome: number;
  incomeTax: number;
  bonusTax: number;
  nationalInsurance: number;
  studentLoan: number;
  totalDeductions: number;
  annualTakeHome: number;
  annualTakeHomeExcludingBonus: number;
  monthlyTakeHome: number;
  weeklyTakeHome: number;
  dailyTakeHome: number;
  hourlyTakeHome: number;
  percentageTakenHome: number;
  deductions: SalaryDeductionRow[];
};

export type StampDutyLocation = 'england' | 'wales' | 'scotland';
export type StampDutyBuyerType = 'first-time-buyer' | 'standard' | 'buy-to-let' | 'non-uk-resident';

export type StampDutyBandResult = {
  label: string;
  rate: number;
  taxableAmount: number;
  tax: number;
};

export type StampDutyCalculationResult = {
  bands: StampDutyBandResult[];
  total: number;
  effectiveRate: number;
};

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

export function calculatePersonalAllowance(adjustedIncome: number) {
  if (adjustedIncome <= PERSONAL_ALLOWANCE_TAPER_THRESHOLD) {
    return PERSONAL_ALLOWANCE;
  }

  const reduction = (adjustedIncome - PERSONAL_ALLOWANCE_TAPER_THRESHOLD) / 2;
  return clamp(PERSONAL_ALLOWANCE - reduction, 0, PERSONAL_ALLOWANCE);
}

type TaxBand = { lower: number; upper: number; rate: number };

function taxFromBands(taxableIncome: number, bands: TaxBand[]) {
  let total = 0;

  for (const band of bands) {
    const taxableAmount = Math.max(Math.min(taxableIncome, band.upper) - band.lower, 0);
    total += taxableAmount * band.rate;
  }

  return total;
}

export const TAX_YEAR = '2026/27';

/**
 * Every rate in this file is drawn from a primary source. Re-verified against
 * these sources on 16 November 2026 (tax year 2026/27).
 */
export const RATES_SOURCES = {
  incomeTaxGrossBands: 'https://www.gov.uk/income-tax-rates/current-rates-and-allowances',
  incomeTaxAfterAllowances:
    'https://www.gov.uk/government/publications/rates-and-allowances-income-tax/income-tax-rates-and-allowances-current-and-past',
  scottishBands: 'https://www.gov.scot/publications/scottish-income-tax-rates-and-bands/pages/2026-to-2027/',
  employersRates: 'https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027',
  nationalInsurance:
    'https://www.gov.uk/government/publications/rates-and-allowances-national-insurance-contributions/rates-and-allowances-national-insurance-contributions',
  studentLoans: 'https://www.gov.uk/repaying-your-student-loan/when-you-start-repaying',
  minimumWage: 'https://www.gov.uk/national-minimum-wage-rates',
  statutorySickPay: 'https://www.gov.uk/employers-sick-pay',
  sspChanges2026: 'https://www.gov.uk/guidance/sickness-absences-that-start-before-and-end-on-or-after-6-april-2026',
  pensionAutoEnrolment:
    'https://www.gov.uk/government/publications/review-of-the-automatic-enrolment-earnings-trigger-and-qualifying-earnings-band-for-202627/review-of-the-automatic-enrolment-earnings-trigger-and-qualifying-earnings-band-for-202627',
  marriageAllowance: 'https://www.gov.uk/marriage-allowance',
  sdltEngland: 'https://www.gov.uk/stamp-duty-land-tax/residential-property-rates',
  sdltHigherRates: 'https://www.gov.uk/guidance/stamp-duty-land-tax-buying-an-additional-residential-property',
  sdltNonUk: 'https://www.gov.uk/guidance/rates-of-stamp-duty-land-tax-for-non-uk-residents',
  lbttScotland:
    'https://www.gov.scot/publications/scottish-budget-2026-2027-scottish-tax-ready-reckoners/pages/4/',
  lttWales: 'https://www.gov.wales/land-transaction-tax-rates-and-bands',
} as const;

/**
 * BAND CONVENTION
 * `calculateIncomeTax` is handed TAXABLE income — income after the Personal
 * Allowance has been deducted — so every band edge below is expressed in
 * income AFTER allowances. Gross equivalents are noted beside each band.
 */

/** Class 1 employee NI: primary threshold £12,570, upper earnings limit £50,270. */
const NI_PRIMARY_THRESHOLD = 12_570;
const NI_UPPER_EARNINGS_LIMIT = 50_270;
const NI_RATE_MAIN = 0.08;
const NI_RATE_ADDITIONAL = 0.02;

/** Personal Allowance £12,570, tapered £1 for every £2 above £100,000. */
const PERSONAL_ALLOWANCE = 12_570;
const PERSONAL_ALLOWANCE_TAPER_THRESHOLD = 100_000;

/** Blind Person's Allowance 2026/27: £3,250 (2025/26 £3,130; 2024/25 £3,070). */
const BLIND_PERSON_ALLOWANCE = 3_250;

/** Marriage Allowance: £1,260 transferred between spouses. */
const MARRIAGE_ALLOWANCE = 1_260;

/** Automatic enrolment qualifying earnings band 2026/27: LEL £6,240, UEL £50,270. */
const PENSION_QUALIFYING_LEL = 6_240;
const PENSION_QUALIFYING_UEL = 50_270;

// England, Wales and Northern Ireland 2026/27 — income AFTER allowances.
// HMRC's published "income after allowances" bands: 20% up to £37,700,
// 40% £37,701 to £125,140, 45% over £125,140.
// The £125,140 edge is deliberate and matches HMRC's gross band table: the
// Personal Allowance tapers to nil at gross £125,140, so taxable income then
// equals gross income and the 45% additional rate starts at the same figure.
// Applying these edges to taxable income reproduces the published 60% effective
// taper rate between £100,000 and £125,140.
// Source: gov.uk "Rates and allowances for income tax" (income after allowances).
const REST_OF_UK_BANDS: TaxBand[] = [
  { lower: 0, upper: 37700, rate: 0.2 },
  { lower: 37700, upper: 125140, rate: 0.4 },
  { lower: 125140, upper: Infinity, rate: 0.45 },
];

// Scotland 2026/27 — income AFTER allowances.
// HMRC's published Scottish bands after allowances: 19% up to £3,967,
// 20% to £16,956, 21% to £31,092, 42% to £62,430, 45% to £125,140,
// 48% above. Gross equivalents (assuming the standard Personal Allowance):
// 19% to £16,537, 20% to £29,526, 21% to £43,662, 42% to £75,000,
// 45% to £125,140, 48% above.
// Source: https://www.gov.scot/publications/scottish-income-tax-rates-and-bands/pages/2026-to-2027/
const SCOTLAND_BANDS: TaxBand[] = [
  { lower: 0, upper: 3967, rate: 0.19 },
  { lower: 3967, upper: 16956, rate: 0.2 },
  { lower: 16956, upper: 31092, rate: 0.21 },
  { lower: 31092, upper: 62430, rate: 0.42 },
  { lower: 62430, upper: 125140, rate: 0.45 },
  { lower: 125140, upper: Infinity, rate: 0.48 },
];

export function calculateIncomeTax(taxableIncome: number, region: SalaryRegion = 'rest-of-uk') {
  const bands = region === 'scotland' ? SCOTLAND_BANDS : REST_OF_UK_BANDS;
  return taxFromBands(taxableIncome, bands);
}

export function calculateNationalInsurance(taxableSalary: number) {
  const mainRate =
    Math.max(
      Math.min(taxableSalary - NI_PRIMARY_THRESHOLD, NI_UPPER_EARNINGS_LIMIT - NI_PRIMARY_THRESHOLD),
      0,
    ) * NI_RATE_MAIN;
  const additionalRate = Math.max(taxableSalary - NI_UPPER_EARNINGS_LIMIT, 0) * NI_RATE_ADDITIONAL;

  return mainRate + additionalRate;
}

// Student loan repayment thresholds 2026/27:
// https://www.gov.uk/repaying-your-student-loan/when-you-start-repaying
const STUDENT_LOAN_THRESHOLDS: Record<Exclude<StudentLoanPlan, 'none'>, number> = {
  plan1: 26900,
  plan2: 29385,
  plan4: 33795,
  plan5: 25000,
  postgraduate: 21000,
};

export function calculateStudentLoan(taxableSalary: number, plan: StudentLoanPlan) {
  if (plan === 'none') {
    return 0;
  }

  const rate = plan === 'postgraduate' ? 0.06 : 0.09;
  return Math.max(taxableSalary - STUDENT_LOAN_THRESHOLDS[plan], 0) * rate;
}

export function parseTaxCode(taxCode: string | undefined) {
  if (!taxCode) {
    return 12570;
  }

  const match = taxCode.match(/^\s*(\d+)/);
  if (!match) {
    return 12570;
  }

  return clamp(parseInt(match[1], 10) * 10, 0, 125140);
}

export function calculateTakeHomePay(input: SalaryCalculationInput): SalaryCalculationResult {
  const gross = Math.max(input.grossAnnualSalary, 0);
  const bonus = Math.max(input.annualBonus ?? 0, 0);
  const hoursPerWeek = clamp(input.hoursPerWeek ?? 37.5, 1, 80);
  const region = input.region ?? 'rest-of-uk';
  const pensionType = input.pensionType ?? 'on-gross';

  const pensionPercent = clamp(input.pensionContributionPercent, 0, 20);
  const pensionEarnings =
    pensionType === 'qualifying'
      ? Math.max(Math.min(gross, PENSION_QUALIFYING_UEL) - PENSION_QUALIFYING_LEL, 0)
      : gross;
  const pension = (pensionEarnings * pensionPercent) / 100;

  const salarySacrifice = Math.max(input.salarySacrifice ?? 0, 0);
  const childcareVouchers = Math.max(input.childcareVouchers ?? 0, 0);
  const salaryAfterPension = Math.max(gross - pension - salarySacrifice - childcareVouchers, 0);

  let personalAllowance = calculatePersonalAllowance(salaryAfterPension + bonus);
  if (input.blindAllowance) {
    personalAllowance += BLIND_PERSON_ALLOWANCE;
  }
  if (input.marriageAllowance) {
    personalAllowance += MARRIAGE_ALLOWANCE;
  }
  personalAllowance = clamp(personalAllowance, 0, 125140);

  const taxableIncome = Math.max(salaryAfterPension - personalAllowance, 0);
  const incomeTax = calculateIncomeTax(taxableIncome, region);

  const taxableIncomeWithBonus = Math.max(salaryAfterPension + bonus - personalAllowance, 0);
  const incomeTaxWithBonus = calculateIncomeTax(taxableIncomeWithBonus, region);
  const bonusTax = Math.max(incomeTaxWithBonus - incomeTax, 0);

  const nationalInsurance = calculateNationalInsurance(salaryAfterPension);
  const studentLoan = calculateStudentLoan(salaryAfterPension, input.studentLoanPlan);

  const totalDeductions = incomeTax + bonusTax + nationalInsurance + studentLoan + pension + salarySacrifice + childcareVouchers;
  const annualTakeHomeExcludingBonus = Math.max(salaryAfterPension - incomeTax - nationalInsurance - studentLoan, 0);
  const annualTakeHome = Math.max(annualTakeHomeExcludingBonus + bonus - bonusTax, 0);

  const deductions: SalaryDeductionRow[] = [
    {
      label: 'Income Tax',
      yearly: incomeTax,
      monthly: incomeTax / 12,
      weekly: incomeTax / 52,
      percentOfGross: gross > 0 ? (incomeTax / gross) * 100 : 0,
    },
    {
      label: 'National Insurance',
      yearly: nationalInsurance,
      monthly: nationalInsurance / 12,
      weekly: nationalInsurance / 52,
      percentOfGross: gross > 0 ? (nationalInsurance / gross) * 100 : 0,
    },
    {
      label: 'Pension',
      yearly: pension,
      monthly: pension / 12,
      weekly: pension / 52,
      percentOfGross: gross > 0 ? (pension / gross) * 100 : 0,
    },
  ];

  if (studentLoan > 0) {
    deductions.push({
      label: 'Student Loan',
      yearly: studentLoan,
      monthly: studentLoan / 12,
      weekly: studentLoan / 52,
      percentOfGross: gross > 0 ? (studentLoan / gross) * 100 : 0,
    });
  }

  if (bonusTax > 0) {
    deductions.push({
      label: 'Bonus Tax',
      yearly: bonusTax,
      monthly: bonusTax / 12,
      weekly: bonusTax / 52,
      percentOfGross: gross > 0 ? (bonusTax / gross) * 100 : 0,
    });
  }

  return {
    gross,
    bonus,
    pension,
    salaryAfterPension,
    personalAllowance,
    taxableIncome,
    incomeTax,
    bonusTax,
    nationalInsurance,
    studentLoan,
    totalDeductions,
    annualTakeHome,
    annualTakeHomeExcludingBonus,
    monthlyTakeHome: annualTakeHome / 12,
    weeklyTakeHome: annualTakeHome / 52,
    dailyTakeHome: annualTakeHome / 260,
    hourlyTakeHome: annualTakeHome / (hoursPerWeek * 52),
    percentageTakenHome: gross > 0 ? (annualTakeHome / gross) * 100 : 0,
    deductions,
  };
}

type RawBand = { lower: number; upper: number; rate: number; label: string };

function calculateBands(price: number, bands: RawBand[]): StampDutyBandResult[] {
  return bands.map((band) => {
    const taxableAmount = Math.max(Math.min(price, band.upper) - band.lower, 0);
    const tax = taxableAmount * band.rate;

    return {
      label: band.label,
      rate: band.rate,
      taxableAmount,
      tax,
    };
  });
}

/**
 * England & Northern Ireland SDLT 2026/27 — standard rates.
 * Source: RATES_SOURCES.sdltEngland
 */
function englandStandardBands(): RawBand[] {
  return [
    { lower: 0, upper: 125_000, rate: 0, label: 'Up to £125,000' },
    { lower: 125_000, upper: 250_000, rate: 0.02, label: '£125,001 - £250,000' },
    { lower: 250_000, upper: 925_000, rate: 0.05, label: '£250,001 - £925,000' },
    { lower: 925_000, upper: 1_500_000, rate: 0.1, label: '£925,001 - £1.5m' },
    { lower: 1_500_000, upper: Infinity, rate: 0.12, label: 'Above £1.5m' },
  ];
}

/**
 * First-time buyer relief in England & Northern Ireland: no SDLT up to £300,000,
 * then 5% up to £500,000. Relief is not available at all above £500,000, so
 * above that price the standard bands apply in full.
 * Source: RATES_SOURCES.sdltEngland
 */
function englandFirstTimeBuyerBands(price: number): RawBand[] {
  if (price > 500_000) {
    return englandStandardBands();
  }

  return [
    { lower: 0, upper: 300_000, rate: 0, label: 'Up to £300,000 (first-time buyer relief)' },
    { lower: 300_000, upper: 500_000, rate: 0.05, label: '£300,001 - £500,000 (first-time buyer relief)' },
  ];
}

/**
 * Higher rates for additional residential properties in England & Northern
 * Ireland: 5 percentage points added to each standard band
 * (0% -> 5%, 2% -> 7%, 5% -> 10%, 10% -> 15%, 12% -> 17%).
 * Source: RATES_SOURCES.sdltHigherRates
 */
function englandHigherRatesBands(): RawBand[] {
  return [
    { lower: 0, upper: 125_000, rate: 0.05, label: 'Up to £125,000 (additional dwelling rate)' },
    { lower: 125_000, upper: 250_000, rate: 0.07, label: '£125,001 - £250,000 (additional dwelling rate)' },
    { lower: 250_000, upper: 925_000, rate: 0.1, label: '£250,001 - £925,000 (additional dwelling rate)' },
    { lower: 925_000, upper: 1_500_000, rate: 0.15, label: '£925,001 - £1.5m (additional dwelling rate)' },
    { lower: 1_500_000, upper: Infinity, rate: 0.17, label: 'Above £1.5m (additional dwelling rate)' },
  ];
}

/**
 * Non-UK resident surcharge in England & Northern Ireland: 2 percentage points
 * added to each standard band (0% -> 2%, 2% -> 4%, 5% -> 7%, 10% -> 12%, 12% -> 14%).
 * Source: RATES_SOURCES.sdltNonUk
 */
function englandNonUkResidentBands(): RawBand[] {
  return [
    { lower: 0, upper: 125_000, rate: 0.02, label: 'Up to £125,000 (non-UK resident rate)' },
    { lower: 125_000, upper: 250_000, rate: 0.04, label: '£125,001 - £250,000 (non-UK resident rate)' },
    { lower: 250_000, upper: 925_000, rate: 0.07, label: '£250,001 - £925,000 (non-UK resident rate)' },
    { lower: 925_000, upper: 1_500_000, rate: 0.12, label: '£925,001 - £1.5m (non-UK resident rate)' },
    { lower: 1_500_000, upper: Infinity, rate: 0.14, label: 'Above £1.5m (non-UK resident rate)' },
  ];
}

/**
 * LBTT Scotland 2026/27 — standard rates, with a £175,000 nil band for
 * first-time buyers. No first-time buyer relief applies in Wales.
 * Source: RATES_SOURCES.lbttScotland
 */
function scotlandBands(firstTimeBuyer: boolean): RawBand[] {
  const nilBand = firstTimeBuyer ? 175_000 : 145_000;
  const nilLabel = firstTimeBuyer ? 'Up to £175,000 (first-time buyer relief)' : 'Up to £145,000';

  return [
    { lower: 0, upper: nilBand, rate: 0, label: nilLabel },
    { lower: nilBand, upper: 250_000, rate: 0.02, label: `£${(nilBand + 1).toLocaleString('en-GB')} - £250,000` },
    { lower: 250_000, upper: 325_000, rate: 0.05, label: '£250,001 - £325,000' },
    { lower: 325_000, upper: 750_000, rate: 0.1, label: '£325,001 - £750,000' },
    { lower: 750_000, upper: Infinity, rate: 0.12, label: 'Above £750,000' },
  ];
}

/**
 * Wales Land Transaction Tax 2026/27 — rates and thresholds unchanged for
 * 2026/27. Wales has no first-time buyer relief.
 * Source: RATES_SOURCES.lttWales
 */
function walesBands(): RawBand[] {
  return [
    { lower: 0, upper: 225_000, rate: 0, label: 'Up to £225,000' },
    { lower: 225_000, upper: 400_000, rate: 0.06, label: '£225,001 - £400,000' },
    { lower: 400_000, upper: 750_000, rate: 0.075, label: '£400,001 - £750,000' },
    { lower: 750_000, upper: 1_500_000, rate: 0.1, label: '£750,001 - £1.5m' },
    { lower: 1_500_000, upper: Infinity, rate: 0.12, label: 'Above £1.5m' },
  ];
}

/**
 * Wales higher residential rates (additional dwellings and second homes),
 * applying to transactions with an effective date on or after 11 December 2024.
 * Source: RATES_SOURCES.lttWales
 */
function walesHigherRatesBands(): RawBand[] {
  return [
    { lower: 0, upper: 180_000, rate: 0.05, label: 'Up to £180,000 (higher residential rate)' },
    { lower: 180_000, upper: 250_000, rate: 0.085, label: '£180,001 - £250,000 (higher residential rate)' },
    { lower: 250_000, upper: 400_000, rate: 0.1, label: '£250,001 - £400,000 (higher residential rate)' },
    { lower: 400_000, upper: 750_000, rate: 0.125, label: '£400,001 - £750,000 (higher residential rate)' },
    { lower: 750_000, upper: 1_500_000, rate: 0.15, label: '£750,001 - £1.5m (higher residential rate)' },
    { lower: 1_500_000, upper: Infinity, rate: 0.17, label: 'Above £1.5m (higher residential rate)' },
  ];
}

/**
 * LBTT Additional Dwelling Supplement — a flat 8% of the consideration,
 * charged in addition to LBTT.
 * Source: RATES_SOURCES.lbttScotland
 */
const SCOTLAND_ADS_RATE = 0.08;

export function calculateStampDuty(price: number, location: StampDutyLocation, buyerType: StampDutyBuyerType): StampDutyCalculationResult {
  const sanitizedPrice = Math.max(price, 0);

  let bands: StampDutyBandResult[];

  if (location === 'wales') {
    bands = calculateBands(sanitizedPrice, buyerType === 'buy-to-let' ? walesHigherRatesBands() : walesBands());
  } else if (location === 'scotland') {
    bands = calculateBands(sanitizedPrice, scotlandBands(buyerType === 'first-time-buyer'));

    if (buyerType === 'buy-to-let') {
      bands.push({
        label: 'Additional Dwelling Supplement (8%)',
        rate: SCOTLAND_ADS_RATE,
        taxableAmount: sanitizedPrice,
        tax: sanitizedPrice * SCOTLAND_ADS_RATE,
      });
    }
  } else if (buyerType === 'first-time-buyer') {
    bands = calculateBands(sanitizedPrice, englandFirstTimeBuyerBands(sanitizedPrice));
  } else if (buyerType === 'buy-to-let') {
    bands = calculateBands(sanitizedPrice, englandHigherRatesBands());
  } else if (buyerType === 'non-uk-resident') {
    bands = calculateBands(sanitizedPrice, englandNonUkResidentBands());
  } else {
    bands = calculateBands(sanitizedPrice, englandStandardBands());
  }

  const total = bands.reduce((sum, band) => sum + band.tax, 0);

  return {
    bands,
    total,
    effectiveRate: sanitizedPrice > 0 ? (total / sanitizedPrice) * 100 : 0,
  };
}

export function findRequiredGross(
  desiredNet: number,
  input: Omit<SalaryCalculationInput, 'grossAnnualSalary'>,
): number {
  if (desiredNet <= 0) return 0;
  let low = desiredNet;
  let high = desiredNet * 2.5 + 1000;
  let gross = low;
  for (let i = 0; i < 50; i++) {
    gross = (low + high) / 2;
    const result = calculateTakeHomePay({ ...input, grossAnnualSalary: gross });
    if (Math.abs(result.annualTakeHome - desiredNet) < 1) break;
    if (result.annualTakeHome < desiredNet) low = gross;
    else high = gross;
  }
  return gross;
}
