import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

type VercelRedirect = {
  source: string;
  destination: string;
  statusCode?: number;
  permanent?: boolean;
};

const vercelConfig = JSON.parse(
  readFileSync(new URL('../vercel.json', import.meta.url), 'utf-8'),
) as { redirects?: VercelRedirect[] };

const redirect = vercelConfig.redirects?.[0];
if (!redirect) {
  throw new Error('vercel.json must declare a redirect');
}

/**
 * Vercel compiles a `/:path(<regex>)` source into
 * `^(?:\/(<regex>))$` — the inner group verbatim, wrapped. We verified this
 * against @vercel/routing-utils 6.6.1 (the library Vercel itself uses to
 * compile these routes) for this exact pattern: the compiled regex and the
 * plain-JS equivalent below agreed on every path we tested.
 *
 * The extraction is deliberately strict — if someone changes the shape of the
 * `source` string, the test fails loudly rather than silently testing
 * something the edge would not do.
 */
function compileSource(source: string): RegExp {
  const match = /^\/:path\((.*)\)$/.exec(source);
  if (!match) {
    throw new Error(`unexpected redirect source shape: ${source}`);
  }
  return new RegExp(`^(?:/(${match[1]}))$`);
}

const compiled = compileSource(redirect.source);

/** Page paths that must be redirected to their trailing-slash form. */
const PAGE_PATHS = [
  '/about',
  '/salary-calculator',
  '/hourly-wage-calculator',
  '/national-minimum-wage',
  '/stamp-duty-calculator',
  '/mortgage-affordability',
  '/compare-salaries',
  '/api-docs',
  '/salary/45000',
  '/stamp-duty/350000',
  '/blog/minimum-wage-guide',
  '/blog/tax-codes-guide',
];

/**
 * Paths that must NOT be redirected. A 301 on any of these either breaks a
 * live endpoint or breaks a static asset.
 */
const UNTOUCHED_PATHS = [
  // The root already is the canonical form.
  '/',
  // Already canonical — redirecting would loop.
  '/about/',
  '/salary/45000/',
  // Serverless function routes. A redirect here would break the API, and
  // this is the failure mode the `api/` guard exists to prevent.
  '/api/tax',
  '/api/stamp-duty',
  '/api/openapi.json',
  // Static assets and metadata files. These have extensions, so they must
  // never pick up a trailing slash.
  '/favicon.ico',
  '/favicon.svg',
  '/apple-touch-icon.png',
  '/og-image.png',
  '/hero-glass.png',
  '/site.webmanifest',
  '/robots.txt',
  '/ads.txt',
  '/sitemap-index.xml',
  '/sitemap-0.xml',
  '/_astro/Layout.BALAFgd7.css',
  // Reserved by Vercel for ACME challenges — cannot be redirected.
  '/.well-known/acme-challenge',
];

test('the redirect sends every page path to its trailing-slash form', () => {
  for (const path of PAGE_PATHS) {
    assert.ok(compiled.test(path), `expected ${path} to be redirected`);
  }
});

test('the redirect never touches the API, assets, or canonical paths', () => {
  for (const path of UNTOUCHED_PATHS) {
    assert.ok(!compiled.test(path), `expected ${path} NOT to be redirected`);
  }
});

test('the redirect is permanent and preserves the path', () => {
  // `permanent` and `statusCode` are mutually exclusive in vercel.json.
  assert.equal(redirect.permanent, undefined, 'use statusCode, not permanent');
  assert.equal(redirect.statusCode, 301, 'a permanent 301 is required for a canonical move');
  assert.equal(redirect.destination, '/:path/', 'the destination must append the trailing slash');
});

test('the site builds trailing-slash URLs, so the redirect target is the real page', () => {
  // astro.config.mjs sets trailingSlash: 'always', so the built page lives
  // at /about/index.html. If that ever changes, this redirect would point
  // at a 404 and the rule must be revisited.
  const astroConfig = readFileSync(
    new URL('../astro.config.mjs', import.meta.url),
    'utf-8',
  );
  assert.match(astroConfig, /trailingSlash:\s*'always'/);
});
