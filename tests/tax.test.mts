// Tests for the 2026/27 UK tax engine (src/utils/tax.ts).
// Run with: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  calculateIncomeTax,
  calculatePersonalAllowance,
  calculateNationalInsurance,
  calculateStudentLoan,
  calculateTakeHomePay,
  calculateStampDuty,
} from "../src/utils/tax.ts";

const round = (n: number) => Math.round(n);

test("rUK income tax uses 2026/27 bands (20% to 37,700 after allowance)", () => {
  // 37,700 after allowance => gross 50,270, all at 20%
  assert.equal(round(calculateIncomeTax(37_700)), 7_540);
  // 45,000 taxable => 7,540 + 40% of 7,300
  assert.equal(round(calculateIncomeTax(45_000)), 10_460);
  // above 125,140 taxable => 45% top slice
  assert.equal(round(calculateIncomeTax(130_000)), 44_703);
});

test("Scottish income tax uses 2026/27 bands (19% starter rate)", () => {
  // Taxable 4,000 => 19% of 3,967 + 20% of 33
  assert.equal(round(calculateIncomeTax(4_000, "scotland")), 760);
  // Taxable 20,000 => 19% of 3,967 + 20% of 12,989 + 21% of 3,044
  assert.equal(round(calculateIncomeTax(20_000, "scotland")), 3_991);
  // Taxable 40,000 => through the intermediate 21% band
  assert.equal(round(calculateIncomeTax(40_000, "scotland")), 10_061);
  // Taxable 130,000 => top rate 48% applies above 125,140
  assert.equal(round(calculateIncomeTax(130_000, "scotland")), 50_034);
});

test("personal allowance tapers above 100,000 and reaches zero at 125,140", () => {
  assert.equal(calculatePersonalAllowance(100_000), 12_570);
  assert.equal(calculatePersonalAllowance(110_000), 7_570);
  assert.equal(calculatePersonalAllowance(125_140), 0);
});

test("the personal allowance taper produces the canonical 60% / 67.5% effective rates", () => {
  // Between 100,000 and 125,140 the extra income is taxed at an effective 60%
  // in England/NI/Wales and 67.5% in Scotland, because each extra pound also
  // withdraws 50p of personal allowance.
  const taxAt = (gross: number, region: "rest-of-uk" | "scotland") =>
    calculateTakeHomePay({
      grossAnnualSalary: gross,
      pensionContributionPercent: 0,
      studentLoanPlan: "none",
      region,
    }).incomeTax;

  const ukEffective = ((taxAt(125_140, "rest-of-uk") - taxAt(100_000, "rest-of-uk")) / 25_140) * 100;
  const scEffective = ((taxAt(125_140, "scotland") - taxAt(100_000, "scotland")) / 25_140) * 100;
  assert.ok(Math.abs(ukEffective - 60) < 0.05, `rUK effective rate: got ${ukEffective}, expected 60`);
  assert.ok(Math.abs(scEffective - 67.5) < 0.05, `Scotland effective rate: got ${scEffective}, expected 67.5`);
});

test("employee National Insurance: 8% to 50,270 then 2%", () => {
  assert.equal(calculateNationalInsurance(30_000), 1_394.4);
  assert.equal(calculateNationalInsurance(60_000), 3_210.6);
  assert.equal(calculateNationalInsurance(12_570), 0);
});

test("student loan thresholds are the 2026/27 rates", () => {
  assert.equal(round(calculateStudentLoan(40_000, "plan1")), 1_179); // 9% of (40,000 - 26,900)
  assert.equal(round(calculateStudentLoan(40_000, "plan2")), 955); // 9% of (40,000 - 29,385)
  assert.equal(round(calculateStudentLoan(40_000, "plan4")), 558); // 9% of (40,000 - 33,795)
  assert.equal(round(calculateStudentLoan(40_000, "plan5")), 1_350); // 9% of (40,000 - 25,000)
  assert.equal(round(calculateStudentLoan(40_000, "postgraduate")), 1_140); // 6% of (40,000 - 21,000)
  assert.equal(calculateStudentLoan(40_000, "none"), 0);
});

test("SDLT England 2026/27 standard bands include the 2% band", () => {
  assert.equal(round(calculateStampDuty(150_000, "england", "standard").total), 500);
  assert.equal(round(calculateStampDuty(250_000, "england", "standard").total), 2_500);
  assert.equal(round(calculateStampDuty(300_000, "england", "standard").total), 5_000);
  assert.equal(round(calculateStampDuty(500_000, "england", "standard").total), 15_000);
  assert.equal(round(calculateStampDuty(1_000_000, "england", "standard").total), 43_750);
});

test("SDLT first-time buyer relief: nil to 300,000, 5% to 500,000, none above", () => {
  assert.equal(round(calculateStampDuty(300_000, "england", "first-time-buyer").total), 0);
  assert.equal(round(calculateStampDuty(400_000, "england", "first-time-buyer").total), 5_000);
  assert.equal(round(calculateStampDuty(500_000, "england", "first-time-buyer").total), 10_000);
  // Above 500,000 no relief: standard rates apply
  assert.equal(round(calculateStampDuty(600_000, "england", "first-time-buyer").total), 20_000);
});

test("SDLT additional dwellings adds 5 percentage points to each band", () => {
  assert.equal(round(calculateStampDuty(300_000, "england", "buy-to-let").total), 20_000);
  assert.equal(round(calculateStampDuty(500_000, "england", "buy-to-let").total), 40_000);
});

test("SDLT non-UK resident adds 2 percentage points to each band", () => {
  assert.equal(round(calculateStampDuty(300_000, "england", "non-uk-resident").total), 11_000);
});

test("LBTT Scotland 2026/27 standard bands and 8% additional dwelling supplement", () => {
  assert.equal(round(calculateStampDuty(300_000, "scotland", "standard").total), 4_600);
  assert.equal(round(calculateStampDuty(300_000, "scotland", "buy-to-let").total), 28_600);
  // First-time buyer nil band raised to 175,000
  assert.equal(round(calculateStampDuty(175_000, "scotland", "first-time-buyer").total), 0);
});

test("LTT Wales 2026/27 bands unchanged", () => {
  assert.equal(round(calculateStampDuty(300_000, "wales", "standard").total), 4_500);
});

test("take-home pay combines the corrected tax, NI and student loan figures", () => {
  const result = calculateTakeHomePay({
    grossAnnualSalary: 40_000,
    pensionContributionPercent: 0,
    studentLoanPlan: "plan2",
    region: "rest-of-uk",
  });
  // tax 5,486 + NI 2,194.4 + plan 2 loan 955.35
  assert.equal(round(result.incomeTax), 5_486);
  assert.equal(round(result.nationalInsurance), 2_194);
  assert.equal(round(result.studentLoan), 955);
  assert.equal(round(result.annualTakeHome), 31_364);
});
