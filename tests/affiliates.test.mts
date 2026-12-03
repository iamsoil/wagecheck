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
  assert.equal(u.searchParams.get('clickref2'), 'rental-yield-buy-to-let-mortgages');
  assert.equal(u.searchParams.get('awinaffid'), PUBLISHER);
});

test('the placement slug never occupies ClickRef1', () => {
  // MoneySuperMarket requires ClickRef1 to stay free so its own click
  // appends survive validation. Only ClickRef1 reaches the advertiser's
  // landing page, so our slug must live in ClickRef2.
  // Source: https://success.awin.com/s/article/What-is-click-reference-and-what-can-I-use-this-for
  const link = awinLink('https://www.moneysupermarket.com/savings/', 'salary-calculator-savings');
  const u = new URL(link);
  assert.equal(u.searchParams.get('clickref'), null, `ClickRef1 must stay empty: ${link}`);
  assert.equal(u.searchParams.get('clickref2'), 'salary-calculator-savings');
});

test('extr carries the referring wagecheck page', () => {
  const source = 'https://www.wagecheck.co.uk/salary-calculator/';
  const link = awinLink('https://www.moneysupermarket.com/isas/', 'x', source);
  assert.equal(new URL(link).searchParams.get('extr'), source);
});

test('clickref2 is lowercase and within Awin 50-char limit', () => {
  const link = awinLink(
    'https://www.moneysupermarket.com/savings/',
    'A-VERY-LONG-CLICKREF-'.repeat(6),
  );
  const ref = new URL(link).searchParams.get('clickref2') ?? '';
  assert.ok(ref.length <= 50, `clickref2 too long: ${ref.length}`);
  assert.equal(ref, ref.toLowerCase());
  assert.ok(!/[#+";&|']/.test(ref), `illegal clickref2 chars: ${ref}`);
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

test('Fidelity SIPP routes to the SIPP programme, not the ISA one', () => {
  // Fidelity runs two separate programmes. A SIPP link sent to the ISA
  // programme would be attributed to the wrong advertiser and not paid.
  assert.equal(
    advertiserForUrl('https://www.fidelity.co.uk/sipp'),
    'fidelitySipp',
  );
  assert.equal(
    advertiserForUrl('https://www.fidelity.co.uk/pensions'),
    'fidelitySipp',
  );
  const link = awinLink('https://www.fidelity.co.uk/sipp', 'self-employed-sipp');
  assert.ok(link.includes('awinmid=9993'), link);
  assert.ok(!link.includes('awinmid=9992'), link);
});

test('MoneySuperMarket paths are not captured by Fidelity path rules', () => {
  // Regression: the Fidelity path rules must be host-scoped. MoneySuperMarket
  // has its own /isas/ and /pensions/ pages, and misrouting those to the
  // Fidelity programmes would pay commission to the wrong advertiser.
  assert.equal(
    advertiserForUrl('https://www.moneysupermarket.com/isas/'),
    'moneysupermarket',
  );
  assert.equal(
    advertiserForUrl('https://www.moneysupermarket.com/pensions/'),
    'moneysupermarket',
  );
  assert.equal(
    advertiserForUrl('https://www.moneysupermarket.com/savings/lifetime-isas/'),
    'moneysupermarket',
  );
  const isas = awinLink(
    'https://www.moneysupermarket.com/isas/',
    'salary-calculator-isas',
  );
  assert.ok(isas.includes('awinmid=61791'), isas);
  assert.ok(!isas.includes('awinmid=9992'), isas);
});

test('pageSlug produces a clean clickref-safe slug', () => {
  assert.equal(pageSlug('/salary-calculator/'), 'salary-calculator');
  assert.equal(pageSlug('/'), 'home');
  assert.equal(pageSlug('/salary/45000/'), 'salary-45000');
  assert.ok(!/[#+";&|']/.test(pageSlug('/a b/c/')));
});
