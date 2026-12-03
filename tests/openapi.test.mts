import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { OPENAPI_DOCUMENT } from '../src/utils/openapi.ts';
import {
  calculateStampDuty,
  calculateTakeHomePay,
  type StampDutyBuyerType,
  type StampDutyLocation,
  type StudentLoanPlan,
  type SalaryRegion,
  type PensionType,
} from '../src/utils/tax.ts';

const doc = OPENAPI_DOCUMENT as any;
const schema = (name: string) => doc.components.schemas[name];
const pathNames = Object.keys(doc.paths);

/**
 * Every file in api/ becomes a Vercel function route, and the spec has to
 * describe the same set. This is the guard against a handler being added,
 * renamed or removed without the published spec being updated.
 */
const apiFunctionFiles = readdirSync(new URL('../api/', import.meta.url))
  .filter((name) => name.endsWith('.ts') && !name.startsWith('_'))
  .map((name) => `/api/${name.replace(/\.ts$/, '')}`);

test('the spec describes every API function that exists', () => {
  assert.deepEqual(
    [...pathNames].sort(),
    [...apiFunctionFiles].sort(),
    'the paths in the OpenAPI spec and the files in api/ must match',
  );
});

test('the spec is valid OpenAPI 3.1', () => {
  assert.equal(doc.openapi, '3.1.0');
  assert.ok(doc.info?.title, 'info.title is required');
  assert.ok(doc.info?.version, 'info.version is required');
  assert.ok(Array.isArray(doc.servers) && doc.servers.length > 0);
  assert.equal(doc.servers[0].url, 'https://www.wagecheck.co.uk');
});

test('every schema reference in the spec resolves', () => {
  const referenced = new Set<string>();
  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      const match = /^#\/components\/schemas\/(.+)$/.exec(node);
      if (match) referenced.add(match[1]);
      return;
    }
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node && typeof node === 'object') {
      Object.values(node).forEach(walk);
    }
  };
  walk(doc);

  assert.ok(referenced.size > 0, 'the spec should reference some schemas');
  for (const name of referenced) {
    assert.ok(schema(name), `the spec references a missing schema: ${name}`);
  }
});

test('the spec advertises no student loan plan the engine rejects', () => {
  const advertised = schema('TaxRequest').properties.studentLoanPlan.enum as StudentLoanPlan[];
  assert.ok(advertised.length > 0);

  for (const plan of advertised) {
    const result = calculateTakeHomePay({
      grossAnnualSalary: 45000,
      pensionContributionPercent: 0,
      studentLoanPlan: plan,
      region: 'rest-of-uk',
    });
    assert.ok(result.annualTakeHome > 0, `plan ${plan} produced no take-home pay`);
    assert.ok(
      result.studentLoan >= 0,
      `plan ${plan} produced a negative student loan`,
    );
  }
});

test('the spec advertises no region the engine rejects', () => {
  const advertised = schema('TaxRequest').properties.region.enum as SalaryRegion[];
  assert.deepEqual([...advertised].sort(), ['rest-of-uk', 'scotland']);

  for (const region of advertised) {
    const result = calculateTakeHomePay({
      grossAnnualSalary: 45000,
      pensionContributionPercent: 0,
      studentLoanPlan: 'none',
      region,
    });
    assert.ok(result.incomeTax > 0, `region ${region} produced no income tax`);
  }
});

test('the spec advertises no pension type the engine rejects', () => {
  const advertised = schema('TaxRequest').properties.pensionType.enum as PensionType[];
  assert.deepEqual([...advertised].sort(), ['on-gross', 'qualifying']);

  for (const pensionType of advertised) {
    const result = calculateTakeHomePay({
      grossAnnualSalary: 45000,
      pensionContributionPercent: 5,
      studentLoanPlan: 'none',
      region: 'rest-of-uk',
      pensionType,
    });
    assert.ok(result.pension >= 0, `pension type ${pensionType} produced a negative pension`);
  }
});

test('the spec advertises no stamp duty location the engine rejects', () => {
  const advertised = schema('StampDutyRequest').properties.location.enum as StampDutyLocation[];
  assert.deepEqual([...advertised].sort(), ['england', 'scotland', 'wales']);

  for (const location of advertised) {
    const result = calculateStampDuty(350000, location, 'standard');
    assert.ok(result.total > 0, `location ${location} produced no stamp duty`);
    assert.ok(result.bands.length > 0, `location ${location} produced no bands`);
  }
});

test('the spec advertises no buyer type the engine rejects', () => {
  const advertised = schema('StampDutyRequest').properties.buyerType
    .enum as StampDutyBuyerType[];
  assert.deepEqual(
    [...advertised].sort(),
    ['buy-to-let', 'first-time-buyer', 'non-uk-resident', 'standard'],
  );

  for (const buyerType of advertised) {
    const result = calculateStampDuty(350000, 'england', buyerType);
    assert.ok(result.total >= 0, `buyer type ${buyerType} produced a negative total`);
  }
});

test('the spec states the rate limit the handlers actually enforce', () => {
  // The limit is applied at the call site in each handler:
  // isRateLimited(clientIp, 10, 60_000) in api/tax.ts and api/stamp-duty.ts.
  const limits = apiFunctionFiles.map((route) => {
    const file = new URL(`../api/${route.replace('/api/', '')}.ts`, import.meta.url);
    const source = readFileSync(file, 'utf-8');
    const match = /isRateLimited\([^)]*?,\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(source);
    assert.ok(match, `could not find the rate limit in ${route}`);
    return Number(match[1]) * (60_000 / Number(match[2]));
  });

  assert.ok(limits.length > 0, 'there should be at least one rate-limited handler');
  for (const perMinute of limits) {
    const description = String(doc.info.description);
    assert.ok(
      description.includes(`${perMinute} requests per minute`),
      `the spec must state the enforced limit of ${perMinute} requests per minute`,
    );
  }
});

test('the spec does not advertise a paid tier we do not sell', () => {
  const body = JSON.stringify(doc);
  assert.ok(!/£\s?20/.test(body), 'the spec must not mention a £20 tier');
  assert.ok(
    /no paid tier/i.test(body),
    'the spec should say plainly that there is no paid tier',
  );
});
