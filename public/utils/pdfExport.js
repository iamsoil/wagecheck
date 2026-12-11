// PDF Export — browser-compatible version using CDN dependencies
// This file is served from /utils/pdfExport.js and loaded dynamically in the browser

// Load jsPDF and jspdf-autotable from CDN if not already loaded
(function loadDependencies() {
  if (window.jspdf && window.jspdf.jsPDF && window.jspdf.autoTable) return Promise.resolve();
  
  const scripts = [
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
  ];
  
  return Promise.all(scripts.map(src => new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  })));
})();

// Load jsPDF and jspdf-autotable from CDN if not already loaded
(function loadDependencies() {
  if (window.jspdf && window.jspdf.jsPDF && window.jspdf.autoTable) return Promise.resolve();
  
  const scripts = [
    'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
    'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
  ];
  
  return Promise.all(scripts.map(src => new Promise((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) return resolve();
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  })));
})();

// Dependency loading helper
let _depsReady = null;
function depsReady() {
  if (!_depsReady) {
    _depsReady = (async () => {
      if (window.jspdf && window.jspdf.jsPDF && window.jspdf.autoTable) return;
      const scripts = [
        'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
        'https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js'
      ];
      await Promise.all(scripts.map(src => new Promise((resolve, reject) => {
        if (document.querySelector(`script[src="${src}"]`)) return resolve();
        const script = document.createElement('script');
        script.src = src;
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      })));
    })();
  }
  return _depsReady;
}

// Exact brand colors from the site (tailwind emerald palette)
const EMERALD_600 = [5, 150, 105];      // #059669 - primary brand
const EMERALD_700 = [4, 120, 87];       // #047857 - darker
const EMERALD_50 = [236, 253, 245];     // #ecfdf5 - light bg
const EMERALD_100 = [209, 250, 229];    // #d1fad5
const EMERALD_200 = [167, 243, 208];    // #a7f3d0
const SLATE_900 = [15, 23, 42];         // #0f172a
const SLATE_700 = [51, 65, 85];         // #334155
const SLATE_600 = [71, 85, 105];        // #475569
const SLATE_500 = [100, 116, 139];      // #64748b
const SLATE_300 = [203, 213, 225];      // #cbd5e1
const WHITE = [255, 255, 255];

const PAGE_W = 210;  // A4 width in mm
const MARGIN = 16;

function addHeader(doc, title, subtitle) {
  const w = PAGE_W;

  // Gradient-like header: three horizontal bands (simulated gradient)
  doc.setFillColor(...EMERALD_700);
  doc.rect(0, 0, w, 14, 'F');
  doc.setFillColor(...EMERALD_600);
  doc.rect(0, 14, w, 14, 'F');
  doc.setFillColor(...EMERALD_50);
  doc.rect(0, 28, w, 14, 'F');

  // Logo/brand text
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('WageCheck', MARGIN, 20.5);

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(subtitle, MARGIN, 28.5);

  // Date on right
  doc.setFontSize(8);
  doc.text(`Generated ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}`, w - MARGIN, 28.5, { align: 'right' });

  // Thin accent line
  doc.setDrawColor(...EMERALD_200);
  doc.setLineWidth(0.4);
  doc.line(MARGIN, 44, w - MARGIN, 44);
}

function addFooter(doc) {
  const w = PAGE_W;
  doc.setDrawColor(...EMERALD_200);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, 278, w - MARGIN, 278);

  doc.setTextColor(...SLATE_500);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('wagecheck.co.uk  |  UK salary, tax & stamp duty calculators  |  2026/27 HMRC rates', w / 2, 283, { align: 'center' });
  doc.text('Estimates only — not financial advice. Consult HMRC or a qualified accountant.', w / 2, 288, { align: 'center' });
}

function addDisclaimer(doc, y) {
  doc.setTextColor(...SLATE_500);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.text('Disclaimer: Estimates based on 2026/27 HMRC guidance. Not professional financial advice.', MARGIN, y, { maxWidth: PAGE_W - 2 * MARGIN });
  doc.text('Consult HMRC or a qualified accountant for your specific circumstances.', MARGIN, y + 5, { maxWidth: PAGE_W - 2 * MARGIN });
}

// ===== Helpers =====
function sectionTitle(doc, text, y) {
  doc.setTextColor(...SLATE_900);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(text, MARGIN, y);
}

function inputTable(doc, data, startY) {
  doc.autoTable({
    startY,
    head: [['Input', 'Value']],
    body: data,
    headStyles: { fillColor: EMERALD_600, textColor: WHITE, fontStyle: 'bold', fontSize: 10 },
    styles: { fontSize: 9.5, cellPadding: 3.5, font: 'helvetica' },
    margin: { left: MARGIN, right: MARGIN },
    theme: 'striped',
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 60 } },
  });
  return doc.lastAutoTable.finalY;
}

function resultsTable(doc, head, body, startY, options = {}) {
  doc.autoTable({
    startY,
    head: [head],
    body,
    headStyles: { fillColor: EMERALD_600, textColor: WHITE, fontStyle: 'bold', fontSize: 9.5 },
    styles: { fontSize: 9, cellPadding: 3, font: 'helvetica' },
    margin: { left: MARGIN, right: MARGIN },
    theme: 'striped',
    columnStyles: options.columnStyles || {},
    foot: options.foot,
    footStyles: { fillColor: EMERALD_50, fontStyle: 'bold', textColor: EMERALD_700 },
    didParseCell: options.didParseCell,
  });
  return doc.lastAutoTable.finalY;
}

// ===== PDF Generators =====
export async function generateSalaryPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Salary Calculation Report', 'Take-home pay breakdown for 2026/27');

  let y = inputTable(doc, [
    ['Gross Salary', d.grossSalary],
    ['Tax Code', d.taxCode],
    ['Pension Contribution', d.pension],
    ['Student Loan Plan', d.studentLoan],
    ['Region', d.region],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['', 'Annual', 'Monthly', 'Weekly'], [
    ['Gross Salary', d.annualGross, d.monthlyGross, d.weeklyGross],
    ['Income Tax', d.annualTax, d.monthlyTax, d.weeklyTax],
    ['National Insurance', d.annualNI, d.monthlyNI, d.weeklyNI],
    ['Pension', d.annualPension, d.monthlyPension, d.weeklyPension],
    ['Student Loan', d.annualSL, d.monthlySL, d.weeklySL],
    ['Take-Home Pay', d.annualNet, d.monthlyNet, d.weeklyNet],
  ], y + 12, {
    columnStyles: { 0: { fontStyle: 'bold' } },
    didParseCell: (hook) => {
      if (hook.row.index === 5) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fillColor = EMERALD_50;
        hook.cell.styles.textColor = EMERALD_700;
      }
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-salary-${d.grossSalaryRaw || 'report'}.pdf`);
}

export async function generateStampDutyPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Stamp Duty Calculation Report', 'SDLT / LBTT / LTT for 2026/27');

  let y = inputTable(doc, [
    ['Property Price', d.propertyPrice],
    ['Buyer Type', d.buyerType],
    ['Location', d.location],
  ], 50);

  sectionTitle(doc, 'Calculation Breakdown', y + 8);
  y = resultsTable(doc, ['Band', 'Rate', 'Taxable Amount', 'Tax'], d.bands.map(b => [b.band, b.rate, b.taxable, b.tax]), y + 12, {
    foot: [['', '', 'Total SDLT', d.totalTax]],
    columnStyles: { 3: { halign: 'right' } },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-stamp-duty-${d.propertyPriceRaw || 'report'}.pdf`);
}

export async function generateBonusPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Bonus Tax Calculation Report', 'Tax on bonus payment for 2026/27');

  let y = inputTable(doc, [
    ['Annual Salary', d.salary],
    ['Bonus Amount', d.bonus],
    ['Tax Code', d.taxCode],
    ['Pension Contribution', d.pension],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Description', 'Amount'], [
    ['Gross Bonus', d.grossBonus],
    ['Income Tax on Bonus', d.tax],
    ['NI on Bonus', d.ni],
    ['Pension on Bonus', d.pensionDeduction],
    ['Net Bonus (You Keep)', d.netBonus],
  ], y + 12, {
    didParseCell: (hook) => {
      if (hook.row.index === 4) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fillColor = EMERALD_50;
        hook.cell.styles.textColor = EMERALD_700;
      }
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-bonus-${d.bonusRaw || 'report'}.pdf`);
}

export async function generatePayRisePDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Pay Rise Comparison Report', 'Before vs after pay increase for 2026/27');

  let y = inputTable(doc, [
    ['Current Salary', d.currentSalary],
    ['New Salary', d.newSalary],
    ['Tax Code', d.taxCode],
    ['Pension Contribution', d.pension],
  ], 50);

  sectionTitle(doc, 'Before vs After', y + 8);
  y = resultsTable(doc, ['', 'Current', 'New', 'Change'], [
    ['Gross Salary', d.currentGross, d.newGross, d.grossChange],
    ['Monthly Take-Home', d.currentMonthlyNet, d.newMonthlyNet, d.monthlyChange],
    ['Annual Take-Home', d.currentAnnualNet, d.newAnnualNet, d.annualChange],
    ['Tax Paid', d.currentTax, d.newTax, d.taxChange],
    ['NI Paid', d.currentNI, d.newNI, d.niChange],
  ], y + 12);

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-pay-rise-${d.newSalaryRaw || 'report'}.pdf`);
}

export async function generateMortgagePDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Mortgage Affordability Report', 'Borrowing capacity for 2026/27');

  let y = inputTable(doc, [
    ['Your Salary', d.yourSalary],
    ['Partner Salary', d.partnerSalary || 'N/A'],
    ['Deposit', d.deposit],
    ['Interest Rate', d.interestRate],
    ['Term (years)', d.term],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Description', 'Amount'], [
    ['Max Borrowing', d.maxBorrowing],
    ['Max Property Price', d.maxPropertyPrice],
    ['Monthly Payment', d.monthlyPayment],
    ['Deposit %', d.depositPercent],
    ['Affordability', d.affordability],
  ], y + 12, {
    didParseCell: (hook) => {
      if (hook.row.index === 0) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fillColor = EMERALD_50;
        hook.cell.styles.textColor = EMERALD_700;
      }
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-mortgage-${d.yourSalaryRaw || 'report'}.pdf`);
}

export async function generateHourlyWagePDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Hourly Wage Calculation Report', 'Take-home from hourly rate for 2026/27');

  let y = inputTable(doc, [
    ['Hourly Rate', d.hourlyRate],
    ['Hours per Week', d.hoursPerWeek],
    ['Weeks per Year', d.weeksPerYear],
    ['Tax Code', d.taxCode],
    ['Pension', d.pension],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Period', 'Gross', 'Tax', 'NI', 'Take-Home'], [
    ['Annual', d.annualGross, d.annualTax, d.annualNI, d.annualNet],
    ['Monthly', d.monthlyGross, d.monthlyTax, d.monthlyNI, d.monthlyNet],
    ['Weekly', d.weeklyGross, d.weeklyTax, d.weeklyNI, d.weeklyNet],
  ], y + 12);

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-hourly-${d.hourlyRateRaw || 'report'}.pdf`);
}

export async function generateProRataPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Pro-Rata Salary Report', 'Part-time equivalent for 2026/27');

  let y = inputTable(doc, [
    ['Full-Time Salary', d.fullTimeSalary],
    ['Full-Time Hours/Week', d.fullTimeHours],
    ['Your Hours/Week', d.yourHours],
    ['Weeks per Year', d.weeksPerYear],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Period', 'Gross', 'Tax', 'NI', 'Take-Home'], [
    ['Annual', d.annualGross, d.annualTax, d.annualNI, d.annualNet],
    ['Monthly', d.monthlyGross, d.monthlyTax, d.monthlyNI, d.monthlyNet],
    ['Weekly', d.weeklyGross, d.weeklyTax, d.weeklyNI, d.weeklyNet],
    ['Hourly', d.hourlyRate, '-', '-', '-'],
  ], y + 12);

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-prorata-${d.fullTimeSalaryRaw || 'report'}.pdf`);
}

export async function generateRentalYieldPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Rental Yield Calculation Report', 'Property investment analysis for 2026/27');

  let y = inputTable(doc, [
    ['Property Price', d.propertyPrice],
    ['Monthly Rent', d.monthlyRent],
    ['Annual Mortgage Interest', d.annualInterest || 'N/A'],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Metric', 'Value'], [
    ['Gross Rental Yield', d.grossYield],
    ['Net Rental Yield', d.netYield],
    ['Annual Rent', d.annualRent],
    ['Monthly Rent', d.monthlyRent],
    ['Annual Interest', d.annualInterest || 'N/A'],
  ], y + 12, {
    didParseCell: (hook) => {
      if (hook.row.index === 0) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fillColor = EMERALD_50;
        hook.cell.styles.textColor = EMERALD_700;
      }
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-rental-yield-${d.propertyPriceRaw || 'report'}.pdf`);
}

export async function generateComparePDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Salary Comparison Report', 'Side-by-side job offer comparison');

  let y = inputTable(doc, [
    ['Gross Salary', d.grossA, d.grossB],
    ['Annual Take-Home', d.takeHomeA, d.takeHomeB],
    ['Monthly Take-Home', d.monthlyA, d.monthlyB],
    ['Income Tax', d.taxA, d.taxB],
    ['National Insurance', d.niA, d.niB],
    ['Pension', d.pensionA, d.pensionB],
  ], 50);

  sectionTitle(doc, 'Difference (Job B - Job A)', y + 8);
  y = resultsTable(doc, ['Metric', 'Difference'], [
    ['Annual Take-Home', d.annualDiff],
    ['Monthly Take-Home', d.monthlyDiff],
  ], y + 12, {
    didParseCell: (hook) => {
      hook.cell.styles.fontStyle = 'bold';
      hook.cell.styles.fillColor = EMERALD_50;
      hook.cell.styles.textColor = EMERALD_700;
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save('wagecheck-compare-salaries.pdf');
}

export async function generateRequiredSalaryPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Required Salary Report', 'Gross salary needed for target take-home');

  let y = inputTable(doc, [
    ['Desired Take-Home', d.desiredTakeHome],
    ['Pension Contribution', d.pension],
    ['Student Loan Plan', d.studentLoan],
    ['Region', d.region],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Description', 'Amount'], [
    ['Required Gross Salary', d.requiredGross],
    ['Annual Take-Home', d.annualNet],
    ['Monthly Take-Home', d.monthlyNet],
    ['Income Tax', d.annualTax],
    ['National Insurance', d.annualNI],
    ['Pension', d.annualPension],
    ['Student Loan', d.annualSL],
  ], y + 12, {
    didParseCell: (hook) => {
      if (hook.row.index === 0) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fillColor = EMERALD_50;
        hook.cell.styles.textColor = EMERALD_700;
      }
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save('wagecheck-required-salary.pdf');
}

export async function generateOvertimePDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Overtime Pay Report', 'Additional earnings from overtime hours');

  let y = inputTable(doc, [
    ['Hourly Rate', d.hourlyRate],
    ['Overtime Multiplier', d.multiplier],
    ['Overtime Hours', d.overtimeHours],
    ['Annual Salary', d.salary || 'Not entered'],
    ['Tax Code', d.taxCode],
  ], 50);

  sectionTitle(doc, 'Results', y + 8);
  y = resultsTable(doc, ['Item', 'Amount'], [
    ['Gross Overtime Pay', d.gross],
    ['Income Tax', d.tax],
    ['National Insurance', d.ni],
    ['Net Overtime Pay', d.net],
    ['Effective Marginal Rate', d.marginalRate],
  ], y + 12, {
    didParseCell: (hook) => {
      if (hook.row.index === 0) {
        hook.cell.styles.fontStyle = 'bold';
        hook.cell.styles.fillColor = EMERALD_50;
        hook.cell.styles.textColor = EMERALD_700;
      }
    },
  });

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save('wagecheck-overtime-pay.pdf');
}

export async function generateNMWPDF(d) { await depsReady();
  const doc = new (window.jspdf.jsPDF || window.jspdf)();
  addHeader(doc, 'Minimum Wage Report', 'National Minimum/Living Wage for 2026/27');

  let y = inputTable(doc, [
    ['Age Group', d.ageGroup],
    ['Applicable Rate', d.applicableRate],
    ['Hours per Week', d.hoursPerWeek],
    ['Weeks per Year', d.weeksPerYear],
  ], 50);

  sectionTitle(doc, 'Take-Home Breakdown', y + 8);
  y = resultsTable(doc, ['Period', 'Gross', 'Tax', 'NI', 'Take-Home'], [
    ['Annual', d.annualGross, d.annualTax, d.annualNI, d.annualNet],
    ['Monthly', d.monthlyGross, d.monthlyTax, d.monthlyNI, d.monthlyNet],
    ['Weekly', d.weeklyGross, d.weeklyTax, d.weeklyNI, d.weeklyNet],
  ], y + 12);

  addDisclaimer(doc, doc.lastAutoTable.finalY + 12);
  addFooter(doc);
  doc.save(`wagecheck-nmw-${d.ageGroupRaw || 'report'}.pdf`);
}
