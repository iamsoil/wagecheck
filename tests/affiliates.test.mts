import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  awinLink,
  advertiserForUrl,
  pageSlug,
  AWIN_PUBLISHER_ID,
} from '../src/config/affiliates.ts';

const PUBLISHER = '3108092';

test('publisher id is the registered Awin account', () => {
  assert.equal(AWIN_PUBLISHER_ID, PUBLISHER);
});

test('every external affiliate link routes through Awin', () => {
  const link = awinLink(
    'https://www.moneysupermarket.com/savings/',
    'salary-calculator-savings',
  );
  assert.ok(link.startsWith('https://www.awin1.com/cread.php?'), link);
  assert.ok(link.includes(`awinaffid=${PUBLISHER}`), link);
  assert.ok(link.includes('awinmid=61791'), link);
});

test('destination URL survives as an encoded ued param', () => {
  const dest = 'https://www.moneysupermarket.com/mortgages/buy-to-let/';
  const link = awinLink(dest, 'rental-yield-buy-to-let-mortgages');
  const u = new URL(link);
  assert.equal(u.searchParams.get('ued'), dest);
  assert.equal(u.searchParams.get('clickref'), 'rental-yield-buy-to-let-mortgages');
  assert.equal(u.searchParams.get('awinaffid'), PUBLISHER);
});

test('extr carries the referring wagecheck page', () => {
  const source = 'https://www.wagecheck.co.uk/salary-calculator/';
  const link = awinLink('https://www.moneysupermarket.com/isas/', 'x', source);
  assert.equal(new URL(link).searchParams.get('extr'), source);
});

test('clickref is lowercase and within Awin 50-char limit', () => {
  const link = awinLink(
    'https://www.moneysupermarket.com/savings/',
    'A-VERY-LONG-CLICKREF-'.repeat(6),
  );
  const ref = new URL(link).searchParams.get('clickref') ?? '';
  assert.ok(ref.length <= 50, `clickref too long: ${ref.length}`);
  assert.equal(ref, ref.toLowerCase());
  assert.ok(!/[#+";&|']/.test(ref), `illegal clickref chars: ${ref}`);
});

test('non-Awin hosts are left untracked', () => {
  const dest = 'https://www.example.com/something';
  assert.equal(advertiserForUrl(dest), null);
  assert.equal(awinLink(dest, 'test'), dest);
});

test('internal relative paths are not treated as advertisers', () => {
  assert.equal(advertiserForUrl('/mortgage-affordability/'), null);
});

test('Fidelity maps to the ISA programme', () => {
  assert.equal(
    advertiserForUrl('https://www.fidelity.co.uk/isa'),
    'fidelityIsa',
  );
  const link = awinLink('https://www.fidelity.co.uk/isa', 'salary-calculator-isas');
  assert.ok(link.includes('awinmid=9992'), link);
});

test('pageSlug produces a clean clickref-safe slug', () => {
  assert.equal(pageSlug('/salary-calculator/'), 'salary-calculator');
  assert.equal(pageSlug('/'), 'home');
  assert.equal(pageSlug('/salary/45000/'), 'salary-45000');
  assert.ok(!/[#+";&|']/.test(pageSlug('/a b/c/')));
});
