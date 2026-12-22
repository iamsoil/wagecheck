# wagecheck.co.uk — SEO context

Product: Free UK salary, tax and stamp duty calculators (Astro static site, 202+ pages).
Conversion: affiliate clicks via Awin (publisher 3108092). All external links wrap through
`src/config/affiliates.ts` `awinLink()`.
Monetisation: affiliate only (no ads). Approved: none of the money programmes —
MoneySuperMarket (61791), Fidelity ISA (9992), Fidelity SIPP (9993) are all PENDING:
clicks track, nothing pays until approved.
Competitors: MSE (moneysavingexpert.com), SalaryCalculator.co.uk, UKTaxCalculators.co.uk,
thesalarycalculator.co.uk, income-tax.co.uk, Reed/Konverting-style tools.
Sources: OpenSEO MCP project 54199965-56b3-47cc-ae0f-c02e0de7ac43 (GSC), GA4 G-85FH3WGZ51.

## GSC snapshot (2026-06-19 → 2026-12-19)
~61 clicks / 6 months. Biggest pages by impressions:
- /hourly-wage-calculator/  9,553 imps, pos 30.8, 11 clicks
- /national-minimum-wage/  9,857 imps, pos 28.0, 7 clicks
- /pro-rata-calculator/     7,606 imps, pos 23.4, 16 clicks (best performer)
- /self-employed-tax-calculator/ 2,086 imps, pos 53.3, 1 click
- /bonus-calculator/        1,332 imps, pos 30.9, 1 click
- /mortgage-affordability/    835 imps, pos 94.6 (indexed on the NON-www host!)

## Known issues (fix first)
- Trailing-slash duplicates rank separately: /hourly-wage-calculator (no slash, pos 18,
  469 imps) vs /hourly-wage-calculator/ (pos 30.8) — the site uses trailing slashes
  (`trailingSlash: always`) but GSC shows both URLs indexed. Same for /about vs /about/.
- Non-www URL for /mortgage-affordability/ appears in GSC — canonical/301 check needed.
- "minimum wage monthly" sits at pos 8.6 with 222 imps and 0.9% CTR — striking distance #1.
