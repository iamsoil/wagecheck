import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateIncomeTax, calculateTakeHomePay } from "../src/utils/tax.ts";

// Official 2026/27 bands, expressed as TAXABLE income (i.e. after the £12,570
// Personal Allowance), exactly as HMRC publishes them in the "income after
// allowances" table of "Rates and allowances for income tax".
//   England/Wales/NI: 20% up to £37,700, 40% £37,701-£125,140, 45% above
//   Scotland: 19% up to £3,967, 20% to £16,956, 21% to £31,092, 42% to £62,430,
//             45% to £125,140, 48% above
//
// Note the £125,140 edge for the top band: the Personal Allowance tapers to nil
// at gross £125,140, so taxable income then equals gross income and the 45% /
// 48% rate starts at the same figure HMRC publishes in the gross band table.

const near = (actual: number, expected: number, msg: string) =>
  assert.ok(Math.abs(actual - expected) < 0.5, `${msg}: got ${actual}, expected ${expected}`);

test("rUK: no tax on nil taxable income", () => {
  assert.equal(calculateIncomeTax(0, "rest-of-uk"), 0);
});

test("rUK: gross income at or below the personal allowance pays no tax", () => {
  // Taxable income is already net of the allowance, so the zero-tax case is
  // gross income at or below £12,570 (see calculateTakeHomePay).
  const at = (gross: number) =>
    calculateTakeHomePay({
      grossAnnualSalary: gross,
      pensionContributionPercent: 0,
      studentLoanPlan: "none",
      region: "rest-of-uk",
    }).incomeTax;
  assert.equal(at(12_570), 0);
  assert.equal(at(0), 0);
});

test("rUK: basic rate applies to taxable income up to £37,700", () => {
  near(calculateIncomeTax(37700, "rest-of-uk"), 7540, "20% of £37,700");
});

test("rUK: income above £37,700 taxable is charged at the higher rate", () => {
  // gross £60,000 -> taxable £47,430 -> 20% of 37,700 + 40% of 9,730
  near(calculateIncomeTax(47430, "rest-of-uk"), 7540 + 3892, "£60k taxable tax");
});

test("rUK: additional rate applies above £125,140 taxable", () => {
  // gross £150,000 -> taxable £137,430 (allowance fully tapered away)
  near(
    calculateIncomeTax(137430, "rest-of-uk"),
    7540 + (125140 - 37700) * 0.4 + (137430 - 125140) * 0.45,
    "£150k taxable tax",
  );
});

test("Scotland: starter rate band ends at £3,967 taxable", () => {
  near(calculateIncomeTax(3967, "scotland"), 3967 * 0.19, "19% starter band");
});

test("Scotland: basic rate band ends at £16,956 taxable", () => {
  near(calculateIncomeTax(16956, "scotland"), 3967 * 0.19 + (16956 - 3967) * 0.2, "basic band");
});

test("Scotland: intermediate rate band ends at £31,092 taxable", () => {
  near(
    calculateIncomeTax(31092, "scotland"),
    3967 * 0.19 + (16956 - 3967) * 0.2 + (31092 - 16956) * 0.21,
    "intermediate band",
  );
});

test("Scotland: higher rate band ends at £62,430 taxable", () => {
  near(
    calculateIncomeTax(62430, "scotland"),
    3967 * 0.19 +
      (16956 - 3967) * 0.2 +
      (31092 - 16956) * 0.21 +
      (62430 - 31092) * 0.42,
    "higher band",
  );
});

test("Scotland: advanced rate band ends at £125,140 taxable", () => {
  near(
    calculateIncomeTax(125140, "scotland"),
    3967 * 0.19 +
      (16956 - 3967) * 0.2 +
      (31092 - 16956) * 0.21 +
      (62430 - 31092) * 0.42 +
      (125140 - 62430) * 0.45,
    "advanced band",
  );
});

test("Scotland: top rate applies above £125,140 taxable", () => {
  near(
    calculateIncomeTax(137430, "scotland"),
    3967 * 0.19 +
      (16956 - 3967) * 0.2 +
      (31092 - 16956) * 0.21 +
      (62430 - 31092) * 0.42 +
      (125140 - 62430) * 0.45 +
      (137430 - 125140) * 0.48,
    "top band",
  );
});
