/**
 * OpenAPI 3.1 description of the public wagecheck API.
 *
 * This is the machine-readable contract for the three live endpoints:
 *   POST /api/tax
 *   POST /api/stamp-duty
 *   POST /api/contact
 *
 * It is prerendered to /openapi.json by src/pages/openapi.json.ts.
 *
 * Every request and response field below mirrors the handlers in api/tax.ts,
 * api/stamp-duty.ts and api/contact.ts, and every rate figure comes from the
 * shared engine in src/utils/tax.ts (see RATES_SOURCES there for the
 * gov.uk citations).
 */

const RATE_LIMIT_DESCRIPTION =
  '10 requests per minute per IP address. Requests over the limit return HTTP 429.';

const ERROR_SCHEMA = {
  type: 'object',
  properties: {
    error: {
      type: 'string',
      description: 'Human-readable explanation of what went wrong.',
    },
  },
  required: ['error'],
} as const;

export const OPENAPI_DOCUMENT = {
  openapi: '3.1.0',
  info: {
    title: 'Wagecheck UK Tax & Salary Calculation API',
    version: '1.0.0',
    summary:
      'UK take-home pay, stamp duty and account API for the 2026/27 tax year. Free for prototyping, paid tiers for production use.',
    'description': [
      'Wagecheck calculates UK take-home pay, income tax, National Insurance,',
      'student loan repayments, pension contributions and stamp duty using',
      'published HM Revenue & Customs rates for the 2026/27 tax year.',
      '',
      'The public calculation endpoints (`/api/tax`, `/api/stamp-duty`) are',
      'free to use without an API key, capped at 10 requests per minute per',
      'IP. To go above that, sign up at https://www.wagecheck.co.uk/pricing/',
      'get an API key (`wc_live_…`), and pass it as',
      '`Authorization: Bearer wc_live_…`. Paid tiers (Builder £29/mo, Pro',
      '£99/mo, Business £349/mo) include monthly quotas from 25,000 to',
      '1,000,000 requests and higher burst limits.',
      '',
      'Results are estimates for general guidance only and are not financial or',
      'tax advice. The underlying rates are published on gov.uk and gov.scot.',
    ].join('\n'),
    contact: {
      name: 'Wagecheck',
      url: 'https://www.wagecheck.co.uk/contact/',
    },
    license: {
      name: 'Free to use with attribution',
      url: 'https://www.wagecheck.co.uk/about/',
    },
  },
  servers: [
    {
      url: 'https://www.wagecheck.co.uk',
      description: 'Production',
    },
  ],
  tags: [
    {
      name: 'Take-home pay',
      description: 'Gross salary to take-home pay for UK employees.',
    },
    {
      name: 'Stamp duty',
      description: 'SDLT, LBTT and LTT on residential property.',
    },
    {
      name: 'Contact',
      description: 'Contact form Turnstile verification.',
    },
  ],
  paths: {
    '/api/tax': {
      post: {
        tags: ['Take-home pay'],
        summary: 'Calculate take-home pay from a gross annual salary',
        description:
          'Returns a full breakdown: income tax, National Insurance, student loan, pension and the resulting take-home pay, monthly, weekly, daily and hourly figures.',
        operationId: 'calculateTakeHomePay',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TaxRequest' },
              examples: {
                standard: {
                  summary: '£45,000 salary, 5% pension, Plan 2 student loan',
                  value: {
                    grossAnnualSalary: 45000,
                    pensionContributionPercent: 5,
                    studentLoanPlan: 'plan2',
                    region: 'rest-of-uk',
                  },
                },
                scotland: {
                  summary: '£45,000 salary taxed on Scottish bands',
                  value: {
                    grossAnnualSalary: 45000,
                    studentLoanPlan: 'none',
                    region: 'scotland',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'The calculation.',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/TaxResponse' },
              },
            },
          },
          '400': {
            description: 'The request body was missing or invalid.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '405': {
            description: 'The endpoint only accepts POST.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '429': {
            description: RATE_LIMIT_DESCRIPTION,
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
        },
      },
    },
    '/api/stamp-duty': {
      post: {
        tags: ['Stamp duty'],
        summary: 'Calculate stamp duty on a residential property purchase',
        description:
          'Returns the band-by-band calculation and the effective rate as a percentage of the price.',
        operationId: 'calculateStampDuty',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/StampDutyRequest' },
              examples: {
                england: {
                  summary: '£350,000 in England, standard buyer',
                  value: {
                    propertyPrice: 350000,
                    location: 'england',
                    buyerType: 'standard',
                  },
                },
                firstTimeBuyer: {
                  summary: '£350,000 in England, first-time buyer relief',
                  value: {
                    propertyPrice: 350000,
                    location: 'england',
                    buyerType: 'first-time-buyer',
                  },
                },
                scotland: {
                  summary: '£350,000 in Scotland, buy-to-let',
                  value: {
                    propertyPrice: 350000,
                    location: 'scotland',
                    buyerType: 'buy-to-let',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'The calculation.',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/StampDutyResponse' },
              },
            },
          },
          '400': {
            description: 'The request body was missing or invalid.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '405': {
            description: 'The endpoint only accepts POST.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '429': {
            description: RATE_LIMIT_DESCRIPTION,
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
        },
      },
    },
    '/api/contact': {
      post: {
        tags: ['Contact'],
        summary: 'Verify a Cloudflare Turnstile token for the contact form',
        description: 'Server-side verification of the Turnstile widget token. Returns success if the token is valid and originates from an allowed hostname.',
        operationId: 'verifyTurnstileToken',
        requestBody: {
          required: true,
          content: {
            'application/x-www-form-urlencoded': {
              schema: {
                type: 'object',
                required: ['cf-turnstile-response'],
                properties: {
                  'cf-turnstile-response': {
                    type: 'string',
                    description: 'The token returned by the Turnstile widget after user interaction.',
                    minLength: 1,
                    maxLength: 2048,
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Token verified successfully.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                  },
                  required: ['success'],
                },
              },
            },
          },
          '400': {
            description: 'Missing or malformed request.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '403': {
            description: 'Token invalid, expired, or from disallowed hostname.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '405': {
            description: 'The endpoint only accepts POST.',
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
          '429': {
            description: RATE_LIMIT_DESCRIPTION,
            content: { 'application/json': { schema: ERROR_SCHEMA } },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      TaxRequest: {
        type: 'object',
        required: ['grossAnnualSalary'],
        properties: {
          grossAnnualSalary: {
            type: 'number',
            minimum: 0,
            maximum: 10000000,
            description: 'Gross annual salary in pounds, before tax and deductions.',
            examples: [45000],
          },
          pensionContributionPercent: {
            type: 'number',
            minimum: 0,
            maximum: 100,
            default: 0,
            description:
              'Employee pension contribution as a percentage of gross pay. Deducted before income tax, so it reduces taxable income.',
            examples: [5],
          },
          studentLoanPlan: {
            type: 'string',
            enum: ['none', 'plan1', 'plan2', 'plan4', 'plan5', 'postgraduate'],
            default: 'none',
            description: 'UK student loan repayment plan.',
          },
          region: {
            type: 'string',
            enum: ['rest-of-uk', 'scotland'],
            default: 'rest-of-uk',
            description:
              'Which income tax bands to apply. "scotland" uses the Scottish 19/20/21/42/45/48% bands; "rest-of-uk" covers England, Wales and Northern Ireland.',
          },
          pensionType: {
            type: 'string',
            enum: ['on-gross', 'qualifying'],
            default: 'on-gross',
            description:
              'Whether the pension percentage applies to all gross pay ("on-gross") or only to qualifying earnings between the 2026/27 auto-enrolment lower and upper earnings limits ("qualifying").',
          },
          annualBonus: {
            type: 'number',
            minimum: 0,
            default: 0,
            description: 'Annual bonus in pounds, taxed separately from the salary.',
          },
          taxCode: {
            type: 'string',
            description:
              'HMRC tax code. The leading digits multiplied by 10 set the personal allowance, so 1257L gives the standard £12,570 allowance.',
            examples: ['1257L'],
          },
          blindAllowance: {
            type: 'boolean',
            default: false,
            description: 'Add the Blind Person\'s Allowance of £3,250 for 2026/27.',
          },
          marriageAllowance: {
            type: 'boolean',
            default: false,
            description: 'Add the Marriage Allowance of £1,260 for 2026/27.',
          },
          salarySacrifice: {
            type: 'number',
            minimum: 0,
            default: 0,
            description:
              'Annual salary sacrifice in pounds. Deducted from gross pay before tax.',
          },
          childcareVouchers: {
            type: 'number',
            minimum: 0,
            default: 0,
            description:
              'Annual taxable value of childcare vouchers in pounds. Deducted from gross pay before tax.',
          },
          hoursPerWeek: {
            type: 'number',
            minimum: 1,
            maximum: 168,
            default: 37.5,
            description: 'Contracted weekly hours, used for the hourly take-home figure.',
          },
        },
      },
      TaxResponse: {
        type: 'object',
        required: ['success', 'data', 'meta'],
        properties: {
          success: { type: 'boolean', const: true },
          data: { $ref: '#/components/schemas/TaxResult' },
          meta: { $ref: '#/components/schemas/Meta' },
        },
      },
      TaxResult: {
        type: 'object',
        properties: {
          gross: { type: 'number', description: 'Gross annual salary in pounds.' },
          bonus: { type: 'number', description: 'Annual bonus in pounds.' },
          pension: { type: 'number', description: 'Employee pension contribution in pounds.' },
          salaryAfterPension: {
            type: 'number',
            description: 'Gross pay after pension, salary sacrifice and childcare vouchers.',
          },
          personalAllowance: {
            type: 'number',
            description: 'Personal allowance applied, in pounds.',
          },
          taxableIncome: {
            type: 'number',
            description: 'Income subject to income tax, after the personal allowance.',
          },
          incomeTax: { type: 'number', description: 'Income tax in pounds.' },
          bonusTax: {
            type: 'number',
            description: 'Extra income tax caused by the bonus being taxed separately.',
          },
          nationalInsurance: {
            type: 'number',
            description: 'Employee (primary) Class 1 National Insurance in pounds.',
          },
          studentLoan: {
            type: 'number',
            description: 'Student loan repayment deducted in pounds.',
          },
          totalDeductions: {
            type: 'number',
            description: 'All deductions combined, in pounds.',
          },
          annualTakeHome: { type: 'number', description: 'Take-home pay per year, in pounds.' },
          annualTakeHomeExcludingBonus: {
            type: 'number',
            description: 'Take-home pay per year excluding the bonus, in pounds.',
          },
          monthlyTakeHome: { type: 'number', description: 'Take-home pay per month, in pounds.' },
          weeklyTakeHome: { type: 'number', description: 'Take-home pay per week, in pounds.' },
          dailyTakeHome: { type: 'number', description: 'Take-home pay per day (260 days), in pounds.' },
          hourlyTakeHome: { type: 'number', description: 'Take-home pay per hour, in pounds.' },
          percentageTakenHome: {
            type: 'number',
            description: 'Take-home pay as a percentage of gross pay.',
          },
          deductions: {
            type: 'array',
            description: 'Itemised deductions.',
            items: { $ref: '#/components/schemas/Deduction' },
          },
        },
      },
      Deduction: {
        type: 'object',
        properties: {
          label: { type: 'string', examples: ['Income Tax'] },
          yearly: { type: 'number', description: 'Amount per year, in pounds.' },
          monthly: { type: 'number', description: 'Amount per month, in pounds.' },
          weekly: { type: 'number', description: 'Amount per week, in pounds.' },
          percentOfGross: { type: 'number', description: 'Amount as a percentage of gross pay.' },
        },
      },
      StampDutyRequest: {
        type: 'object',
        required: ['propertyPrice'],
        properties: {
          propertyPrice: {
            type: 'number',
            minimum: 0,
            maximum: 100000000,
            description: 'Property price or consideration in pounds.',
            examples: [350000],
          },
          location: {
            type: 'string',
            enum: ['england', 'wales', 'scotland'],
            default: 'england',
            description:
              'Where the property is. "england" covers England and Northern Ireland (SDLT); "wales" applies Land Transaction Tax; "scotland" applies LBTT.',
          },
          buyerType: {
            type: 'string',
            enum: ['first-time-buyer', 'standard', 'buy-to-let', 'non-uk-resident'],
            default: 'standard',
            description:
              'Buyer status. "first-time-buyer" applies first-time buyer relief; "buy-to-let" applies the higher rates for additional dwellings (including the Scottish Additional Dwelling Supplement); "non-uk-resident" applies the non-UK resident surcharge.',
          },
        },
      },
      StampDutyResponse: {
        type: 'object',
        required: ['success', 'data', 'meta'],
        properties: {
          success: { type: 'boolean', const: true },
          data: { $ref: '#/components/schemas/StampDutyResult' },
          meta: { $ref: '#/components/schemas/Meta' },
        },
      },
      StampDutyResult: {
        type: 'object',
        properties: {
          bands: {
            type: 'array',
            description: 'The band-by-band calculation.',
            items: { $ref: '#/components/schemas/StampDutyBand' },
          },
          total: { type: 'number', description: 'Total stamp duty payable, in pounds.' },
          effectiveRate: {
            type: 'number',
            description: 'Total stamp duty as a percentage of the property price.',
          },
        },
      },
      StampDutyBand: {
        type: 'object',
        properties: {
          label: { type: 'string', examples: ['£125,001 - £250,000'] },
          rate: { type: 'number', description: 'Rate applied to this band.' },
          taxableAmount: {
            type: 'number',
            description: 'Portion of the price falling in this band, in pounds.',
          },
          tax: { type: 'number', description: 'Tax due on this band, in pounds.' },
        },
      },
      Meta: {
        type: 'object',
        properties: {
          engine: { type: 'string', examples: ['wagecheck-v1'] },
          taxYear: { type: 'string', examples: ['2026-27'] },
          disclaimer: {
            type: 'string',
            description: 'Estimates only; not financial or tax advice.',
          },
          docs: { type: 'string', description: 'Link to the human-readable documentation.' },
        },
      },
    },
  },
} as const;

