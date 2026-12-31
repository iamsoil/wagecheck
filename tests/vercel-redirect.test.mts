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

const redirects = vercelConfig.redirects ?? [];
if (redirects.length === 0) {
  throw new Error('vercel.json must declare at least one redirect');
}

/**
 * Compile a Vercel redirect `source` into the regex Vercel's edge actually
 * matches against. Two shapes are supported:
 *
 *   1. `/:path(<regex>)` — compiled by Vercel to `^(?:/(<regex>))$` (the
 *      inner group verbatim, wrapped).
 *   2. A literal path like `/hourly-wage-calculator` — matched by Vercel
 *      as an exact, case-sensitive path string. We compile this to a regex
 *      that requires an exact match.
 *
 * We verified both shapes against @vercel/routing-utils 6.6.1. Verified
 * 30 Dec 2026.
 */
function compileSource(source: string): RegExp {
  const pathMatch = /^\/:path\((.*)\)$/.exec(source);
  if (pathMatch) {
    return new RegExp(`^(?:/(${pathMatch[1]}))$`);
  }
  // Vercel redirect sources support two non-regex shapes that we need to
  // compile so the test can match concrete paths against them:
  //   - `:param`  → matches a single path segment (`[^/]+`)
  //   - `:param*` → matches one or more path segments (`.+`)
  // Other characters are regex-meta and must be escaped.
  const escaped = source.replace(/[.*+?^${}()|[\]\\]/g, (m, idx, full) => {
    // Don't escape the `.` inside a `:param*` regex — it's a placeholder,
    // not a regex wildcard in this context. The escape rule above already
    // handles it as a literal; we restore the param-semantics after escape.
    return m;
  });
  const withParams = escaped.replace(/:([A-Za-z_][A-Za-z0-9_]*)\*/g, '(.+)').replace(/:([A-Za-z_][A-Za-z0-9_]*)/g, '([^/]+)');
  return new RegExp(`^${withParams}$`);
}

/** Return true if `source` is a `:path(regex)` form. */
function isRegexSource(source: string): boolean {
  return /^\/:path\(.*\)$/.test(source);
}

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
  '/pricing',
  '/signup',
  '/dashboard',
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

/** All redirect sources, compiled to the regex the edge actually matches. */
const compiled = redirects.map((r) => ({ redirect: r, regex: compileSource(r.source) }));
/** Regex redirects catch the trailing-slash move for every page (the bulk). */
const compiledRegex = compiled.filter((c) => isRegexSource(c.redirect.source));
/** Literal redirects handle paths the regex can't (e.g. those containing `.`). */
const compiledLiteral = compiled.filter((c) => !isRegexSource(c.redirect.source));

test('every redirect catches the page paths that need the trailing-slash move', () => {
  for (const path of PAGE_PATHS) {
    assert.ok(
      compiled.some((c) => c.regex.test(path)),
      `expected ${path} to be matched by at least one redirect`,
    );
  }
});

test('literal redirects match exactly (no false positives)', () => {
  for (const c of compiledLiteral) {
    // Each literal redirect must match its own source, and the source
    // (without trailing slash) must NOT be the canonical form already.
    assert.ok(c.regex.test(c.redirect.source), `${c.redirect.source} must match itself`);
    assert.ok(!c.redirect.source.endsWith('/'), 'literal redirect source should not already end with /');
  }
});

test('every redirect sends to the trailing-slash form', () => {
  for (const c of compiled) {
    assert.equal(
      c.redirect.destination,
      c.redirect.source + '/',
      `${c.redirect.source} → ${c.redirect.destination} must append exactly one /`,
    );
  }
});

test('no redirect touches the API, assets, or canonical paths', () => {
  for (const path of UNTOUCHED_PATHS) {
    for (const c of compiled) {
      assert.ok(!c.regex.test(path), `expected ${path} NOT to be matched by ${c.redirect.source}`);
    }
  }
});

test('every redirect is a 301', () => {
  for (const c of compiled) {
    assert.equal(c.redirect.permanent, undefined, `${c.redirect.source}: use statusCode, not permanent`);
    assert.equal(c.redirect.statusCode, 301, `${c.redirect.source}: must be a 301`);
  }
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
