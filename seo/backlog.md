# SEO backlog (expected clicks per hour of work, highest first)

1. **Fix trailing-slash duplication (redirects via vercel.json added)** — /hourly-wage-calculator (no slash) ranks separately
   (pos 18) from /hourly-wage-calculator/ (pos 30.8); same for /about. Add 301s (vercel.json
   redirects) for non-slash → slash, and ensure every internal link uses the slash form.
   This alone merges two split signals (~10k combined impressions).
2. **National Minimum Wage page: capture "minimum wage monthly" (pos 8.6, 222 imps, 0.9% CTR)**
   — add an H2 "Monthly pay at the minimum wage" table (monthly gross + take-home at
   £12.71/hr), refresh title to "Minimum Wage 2026/27: Hourly & Monthly Take-Home".
3. **Sick Pay page push (pos 15.8, 828 imps)** — internal links from the 3 blog posts,
   add "sick pay after tax" H2, FAQ schema.
4. **Self-Employed Tax page content depth (pos 53, 2,086 imps)** — thin page; add worked
   example, Class 2/4 thresholds table, links from blog/self-employed-tax-guide.
5. **Salary pages programmatic expansion** — /salary/[amount]/ exists; build top-salary internal links (25000/30000/35000/40000/50000) into calculator result footers. **DONE** — added salary page link cards to salary-calculator.astro and pro-rata-calculator.astro.
6. **Title/CTR pass on hourly-wage-calculator** — **DONE** — new title "Hourly to Salary Calculator UK 2026/27 — Hourly Rate to Take-Home Pay | wagecheck" (0.1% CTR → answer-focused title).
7. **Mortgage Affordability** — confirm canonical points at www host (GSC shows the
   non-www URL at pos 94.6).

Format: query, page, change — every item names its target page.
