import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Company, Customer, Loan, RepaymentFrequency } from '@/lib/types';
import { allocateExactRupeesByWeights, computeLoanInterestSplit } from '@/lib/utils/interestSplit';

export interface ParsedNewLoanInstallment {
  dueDate: string;
  amountDue: number;
  paymentThrough?: string;
  chqNo?: string;
  depositDate?: string;
  registerCode?: string;
  borrowerCode?: string;
  companySplits: Record<string, number>;
  remarks?: string;
}

export interface ParsedNewLoanRow {
  rowNumber: number;
  customerName: string;
  matchedCustomerId?: string;
  isNewBorrower: boolean;
  place?: string;
  codeNo?: string;
  totalAmount: number;
  disbursedAmount: number | null;
  interestAmount: number | null;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  isOpeningBalanceOnly: boolean;
  startDate: string;
  frequency: RepaymentFrequency;
  installmentCount: number;
  paymentThrough?: string;
  chequeNumber?: string;
  depositDate?: string;
  registerCode?: string;
  borrowerCode?: string;
  remarks?: string;
  splits: {
    companyId: string;
    companyCode: string;
    splitPercent: number;
    splitAmount: number;
    principalAmount?: number;
    interestAmount?: number;
    isOutsideParty?: boolean;
  }[];
  installments: ParsedNewLoanInstallment[];
  errors: string[];
  isValid: boolean;
}

const SAMPLE_MARKER = '[SAMPLE EXAMPLE - AUTO SKIPPED]';
const ENTRY_START_MARKER = 'TYPE YOUR NEW LOANS BELOW';

function getDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function buildLiveExampleLoanRow(
  loan: Loan | undefined,
  fallbackCustomer: Customer | undefined,
  activeCompanies: Company[]
): {
  customerName: string;
  place: string;
  codeNo: string;
  totalAmount: number;
  disbursedAmount: number | '';
  interestAmount: number | '';
  openingBalance: number;
  openingBalanceType: string;
  startDate: string;
  frequency: string;
  installmentCount: number;
  paymentThrough: string;
  chequeNumber: string;
  depositDate: string;
  registerCode: string;
  borrowerCode: string;
  companyPercents: Record<string, number>;
  remarks: string;
} {
  const today = getDateStamp();

  if (loan) {
    const firstInst = loan.installments?.[0];
    const companyPercents: Record<string, number> = {};
    const total = Number(loan.totalAmount) || 0;

    if (loan.splits && loan.splits.length > 0) {
      loan.splits.forEach((sp) => {
        const code = String(sp.companyCode || '').trim().toUpperCase();
        if (!code) return;
        const pct =
          sp.splitPercent > 0
            ? Number(sp.splitPercent.toFixed(2))
            : total > 0 && sp.splitAmount > 0
              ? Number(((sp.splitAmount / total) * 100).toFixed(2))
              : 0;
        if (pct > 0) companyPercents[code] = pct;
      });
    } else if (activeCompanies[0]) {
      companyPercents[activeCompanies[0].shortCode.toUpperCase()] = 100;
    }

    const computedInterest = loan.interestAmount ? Number(loan.interestAmount) : 0;
    const computedDisbursed =
      loan.disbursedAmount != null && Number(loan.disbursedAmount) > 0
        ? Number(loan.disbursedAmount)
        : computedInterest > 0 && total > computedInterest
          ? total - computedInterest
          : '';

    return {
      customerName: loan.customerName,
      place: loan.place || 'CHENNAI',
      codeNo: loan.codeNo || '',
      totalAmount: total,
      disbursedAmount: computedDisbursed,
      interestAmount: computedInterest > 0 ? computedInterest : '',
      openingBalance: Number(loan.openingBalance) || 0,
      openingBalanceType: loan.openingBalanceType || 'DEBIT',
      startDate: loan.startDate || today,
      frequency: loan.frequency || 'Monthly',
      installmentCount: Number(loan.installmentCount) || loan.installments?.length || 1,
      paymentThrough: firstInst?.paymentThrough || '',
      chequeNumber: firstInst?.chqNo || '',
      depositDate: firstInst?.depositDate || '',
      registerCode: firstInst?.registerCode || '',
      borrowerCode: firstInst?.borrowerCode || '',
      companyPercents,
      remarks: SAMPLE_MARKER,
    };
  }

  // Fallback derived dynamically from live registered customer & companies if no loans exist yet
  const companyPercents: Record<string, number> = {};
  if (activeCompanies.length >= 2) {
    companyPercents[activeCompanies[0].shortCode.toUpperCase()] = 50;
    companyPercents[activeCompanies[1].shortCode.toUpperCase()] = 50;
  } else if (activeCompanies[0]) {
    companyPercents[activeCompanies[0].shortCode.toUpperCase()] = 100;
  }

  return {
    customerName: fallbackCustomer?.name || 'Existing Client Name',
    place: fallbackCustomer?.place || 'CHENNAI',
    codeNo: fallbackCustomer?.codeNo || '',
    totalAmount: 100000,
    disbursedAmount: 95000,
    interestAmount: 5000,
    openingBalance: 0,
    openingBalanceType: 'DEBIT',
    startDate: today,
    frequency: 'Monthly',
    installmentCount: 5,
    paymentThrough: 'CHEQUE',
    chequeNumber: '',
    depositDate: '',
    registerCode: '',
    borrowerCode: '',
    companyPercents,
    remarks: SAMPLE_MARKER,
  };
}

/**
 * Generates an easy-to-understand Excel template matching the New Loan Wizard steps,
 * pre-populated with plain examples per column plus 2 real existing customer examples from the live DB.
 */
export async function downloadNewLoanExcelTemplate(
  companies: Company[],
  customers: Customer[],
  loans: Loan[] = []
) {
  const activeCompanies = companies.filter((c) => c.shortCode && c.name);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ASR GROUP';
  workbook.lastModifiedBy = 'ASR GROUP';
  workbook.created = new Date();
  workbook.modified = new Date();

  const ws = workbook.addWorksheet('New Loans Import', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 4, activeCell: 'A8' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  type ColumnSection = 'borrower' | 'terms' | 'cheque' | 'company' | 'notes';
  const baseColumns: Array<{
    header: string;
    exampleGuide: string;
    width: number;
    align: 'left' | 'center' | 'right';
    section: ColumnSection;
  }> = [
    {
      header: 'Borrower / Client Name *',
      exampleGuide: 'Must fill · Example: Copy from Sheet 2 or type new name',
      width: 30,
      align: 'left',
      section: 'borrower',
    },
    {
      header: 'City / Place',
      exampleGuide: 'Optional · Example: CHENNAI',
      width: 18,
      align: 'left',
      section: 'borrower',
    },
    {
      header: 'Loan Code',
      exampleGuide: 'Optional · Example: KL-14',
      width: 16,
      align: 'center',
      section: 'borrower',
    },
    {
      header: 'Total Loan Amount *',
      exampleGuide: 'Must fill · Example: 100000 (numbers only)',
      width: 22,
      align: 'right',
      section: 'terms',
    },
    {
      header: 'Principal Given',
      exampleGuide: 'Optional · Net cash paid (leave blank = Total - Interest)',
      width: 24,
      align: 'right',
      section: 'terms',
    },
    {
      header: 'Upfront Interest',
      exampleGuide: 'Optional · Split by company % (ASR vs Outside)',
      width: 22,
      align: 'right',
      section: 'terms',
    },
    {
      header: 'Old Balance',
      exampleGuide: 'Optional · Type 0 if none',
      width: 18,
      align: 'right',
      section: 'terms',
    },
    {
      header: 'Balance Type',
      exampleGuide: 'Pick DEBIT or CREDIT (Default: DEBIT)',
      width: 18,
      align: 'center',
      section: 'terms',
    },
    {
      header: 'Loan Start Date *',
      exampleGuide: 'Must fill · Format: 2026-12-23',
      width: 22,
      align: 'center',
      section: 'terms',
    },
    {
      header: 'Payment Plan *',
      exampleGuide: 'Pick: Monthly / Weekly / Bi-Weekly',
      width: 24,
      align: 'center',
      section: 'terms',
    },
    {
      header: 'Total EMIs *',
      exampleGuide: 'Must fill · Example: 5 (number of parts)',
      width: 18,
      align: 'center',
      section: 'terms',
    },
    {
      header: 'Payment Mode',
      exampleGuide: 'Optional · Pick CHEQUE / CASH / UPI',
      width: 20,
      align: 'center',
      section: 'cheque',
    },
    {
      header: 'Cheque Number',
      exampleGuide: 'Optional · Example: 445511',
      width: 20,
      align: 'center',
      section: 'cheque',
    },
    {
      header: 'Cheque Date',
      exampleGuide: 'Optional · Format: 2026-12-23',
      width: 20,
      align: 'center',
      section: 'cheque',
    },
    {
      header: 'Register Code',
      exampleGuide: 'Optional · Example: REG-01',
      width: 16,
      align: 'center',
      section: 'cheque',
    },
    {
      header: 'Borrower Code',
      exampleGuide: 'Optional · Example: TN-01',
      width: 16,
      align: 'center',
      section: 'cheque',
    },
  ];

  const companyCols = activeCompanies.map((c) => ({
    header: `${c.shortCode} (%)`,
    exampleGuide: `${c.name} (${c.isOutsideParty ? 'Outside' : 'ASR Own'}) · Total = 100%`,
    width: Math.max(22, Math.min(30, c.name.length + 10)),
    align: 'right' as const,
    section: 'company' as const,
  }));

  const tailColumns = [
    {
      header: 'Notes / Remarks',
      exampleGuide: 'Optional · Any extra note for this loan',
      width: 34,
      align: 'left' as const,
      section: 'notes' as const,
    },
  ];

  const allColumns = [...baseColumns, ...companyCols, ...tailColumns];
  const totalCols = allColumns.length;

  // Row 1: Executive Title Banner
  ws.mergeCells(1, 1, 1, totalCols);
  const titleCell = ws.getCell('A1');
  titleCell.value = 'ASR GROUP — EASY NEW LOAN EXCEL SHEET (FILL FROM ROW 8 BELOW)';
  titleCell.font = { name: 'Calibri', size: 12.5, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  // Row 2: Plain-English Step Group Headers (Matches New Loan Wizard visually)
  const stepRow = ws.getRow(2);
  stepRow.height = 24;
  const companyStartCol = 17;
  const companyEndCol = 16 + Math.max(1, companyCols.length);
  const notesCol = 17 + companyCols.length;

  const stepGroups: Array<{ start: number; end: number; title: string; fill: string; text: string }> = [
    { start: 1, end: 3, title: 'STEP 1 · WHO IS BORROWING?', fill: 'FF4A1024', text: 'FFEED8A1' },
    { start: 4, end: 11, title: 'STEP 2 · LOAN AMOUNT, DATES & EMIs', fill: 'FF78350F', text: 'FFFEF3C7' },
    { start: 12, end: 16, title: 'STEP 3 · PAYMENT & CHEQUE (OPTIONAL)', fill: 'FF1E3A8A', text: 'FFDBEAFE' },
  ];
  if (companyCols.length > 0) {
    stepGroups.push({
      start: companyStartCol,
      end: companyEndCol,
      title: 'STEP 4 · WHICH COMPANY GAVE MONEY? (TOTAL MUST BE 100%)',
      fill: 'FF6B1537',
      text: 'FFEED8A1',
    });
  }
  stepGroups.push({
    start: notesCol,
    end: notesCol,
    title: 'STEP 5 · NOTES',
    fill: 'FF334155',
    text: 'FFF8FAFC',
  });

  stepGroups.forEach((grp) => {
    if (grp.end > grp.start) ws.mergeCells(2, grp.start, 2, grp.end);
    const cell = stepRow.getCell(grp.start);
    cell.value = grp.title;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: grp.fill } };
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: grp.text } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    for (let c = grp.start; c <= grp.end; c++) {
      stepRow.getCell(c).border = {
        top: { style: 'thin', color: { argb: 'FFC5A059' } },
        bottom: { style: 'thin', color: { argb: 'FFC5A059' } },
        left: { style: 'thin', color: { argb: 'FF475569' } },
        right: { style: 'thin', color: { argb: 'FF475569' } },
      };
    }
  });

  // Row 3: Clear Non-Technical Column Headings
  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  const sectionPalette: Record<ColumnSection, { fill: string; text: string }> = {
    borrower: { fill: 'FF701A35', text: 'FFEED8A1' },
    terms: { fill: 'FF92400E', text: 'FFFEF3C7' },
    cheque: { fill: 'FF1D4ED8', text: 'FFFFFFFF' },
    company: { fill: 'FF831843', text: 'FFEED8A1' },
    notes: { fill: 'FF1E293B', text: 'FFF8FAFC' },
  };

  allColumns.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = col.width;
    const cell = headerRow.getCell(idx + 1);
    const palette = sectionPalette[col.section];
    cell.value = col.header;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: palette.fill } };
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: palette.text } };
    cell.alignment = { vertical: 'middle', horizontal: col.align, wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FF4B1D30' } },
      right: { style: 'thin', color: { argb: 'FF4B1D30' } },
    };
  });

  // Row 4: Plain-English Guide & Example For Every Single Heading
  const guideRow = ws.getRow(4);
  guideRow.height = 34;
  allColumns.forEach((col, idx) => {
    const cell = guideRow.getCell(idx + 1);
    cell.value = col.exampleGuide;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
    cell.font = { name: 'Calibri', size: 8.5, italic: true, color: { argb: 'FF78350F' } };
    cell.alignment = { vertical: 'middle', horizontal: col.align, wrapText: true };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFD97706' } },
      left: { style: 'thin', color: { argb: 'FFE5DDD0' } },
      right: { style: 'thin', color: { argb: 'FFE5DDD0' } },
    };
  });

  // Rows 5 & 6: Two Live Examples from Existing Database Loans / Customers (Auto-Skipped on Upload)
  const exampleLoans: Loan[] = [];
  const usedCustomerNames = new Set<string>();
  for (const l of loans) {
    const key = l.customerName.trim().toLowerCase();
    if (!usedCustomerNames.has(key)) {
      usedCustomerNames.add(key);
      exampleLoans.push(l);
    }
    if (exampleLoans.length >= 2) break;
  }

  const sample1 = buildLiveExampleLoanRow(exampleLoans[0], customers[0], activeCompanies);
  const sample2 = buildLiveExampleLoanRow(exampleLoans[1], customers[1] || customers[0], activeCompanies);

  [sample1, sample2].forEach((sample, sIdx) => {
    const rowNum = 5 + sIdx;
    const row = ws.getRow(rowNum);
    row.height = 23;
    const rowValues: (string | number)[] = [
      sample.customerName,
      sample.place,
      sample.codeNo,
      sample.totalAmount,
      sample.disbursedAmount,
      sample.interestAmount,
      sample.openingBalance,
      sample.openingBalanceType,
      sample.startDate,
      sample.frequency,
      sample.installmentCount,
      sample.paymentThrough,
      sample.chequeNumber,
      sample.depositDate,
      sample.registerCode,
      sample.borrowerCode,
      ...activeCompanies.map((c) => sample.companyPercents[c.shortCode.toUpperCase()] || ''),
      sample.remarks,
    ];

    rowValues.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: colIdx === 0 || colIdx === 3,
        color: { argb: colIdx === rowValues.length - 1 ? 'FF047857' : 'FF064E3B' },
      };
      cell.alignment = { vertical: 'middle', horizontal: allColumns[colIdx].align };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFA7F3D0' } },
        bottom: { style: 'thin', color: { argb: 'FFA7F3D0' } },
        left: { style: 'thin', color: { argb: 'FFD1FAE5' } },
        right: { style: 'thin', color: { argb: 'FFD1FAE5' } },
      };
      if ([3, 4, 5, 6].includes(colIdx) && typeof val === 'number') {
        cell.numFmt = '#,##0';
      }
    });
  });

  // Row 7: Visual Start-Typing Divider Banner
  ws.mergeCells(7, 1, 7, totalCols);
  const startBanner = ws.getCell('A7');
  startBanner.value = `▼ ${ENTRY_START_MARKER} (ROWS 5 & 6 ABOVE ARE LIVE EXAMPLES FROM YOUR SYSTEM — AUTOMATICALLY SKIPPED ON UPLOAD) ▼`;
  startBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
  startBanner.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF701A35' } };
  startBanner.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  startBanner.border = {
    top: { style: 'medium', color: { argb: 'FFC5A059' } },
    bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
  };
  ws.getRow(7).height = 24;

  // Format data entry rows (Rows 8..57) with Excel Data Validation dropdowns & number formats
  const firstEntryRow = 8;
  const lastEntryRow = 57;
  for (let r = firstEntryRow; r <= lastEntryRow; r++) {
    const row = ws.getRow(r);
    row.height = 22;
    allColumns.forEach((col, idx) => {
      const cell = row.getCell(idx + 1);
      cell.alignment = { vertical: 'middle', horizontal: col.align };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
        right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
      };
      if ([3, 4, 5, 6].includes(idx)) {
        cell.numFmt = '#,##0';
      } else if ([8, 13].includes(idx)) {
        cell.numFmt = 'yyyy-mm-dd';
      }
    });

    row.getCell(8).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"DEBIT,CREDIT"'],
    };
    row.getCell(10).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Monthly,Weekly,Bi-Weekly,Custom"'],
    };
    row.getCell(12).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"CHEQUE,CASH,BANK_TRANSFER,UPI,NEFT,RTGS,OTHER"'],
    };
  }

  // Sheet 2: Dynamic Live Reference Guide (Real Companies & Borrowers from DB)
  const refSheet = workbook.addWorksheet('Database Reference & Guide');
  refSheet.getColumn(1).width = 22;
  refSheet.getColumn(2).width = 34;
  refSheet.getColumn(3).width = 22;
  refSheet.getColumn(4).width = 6;
  refSheet.getColumn(5).width = 34;
  refSheet.getColumn(6).width = 20;
  refSheet.getColumn(7).width = 16;

  refSheet.mergeCells('A1:G1');
  const refBanner = refSheet.getCell('A1');
  refBanner.value = 'ASR GROUP — SIMPLE GUIDE & REGISTERED COMPANIES / CUSTOMERS LIST';
  refBanner.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFEED8A1' } };
  refBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  refBanner.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  refSheet.getRow(1).height = 28;

  const refNotes = [
    '1. Go to Sheet 1 ("New Loans Import"). Rows 5 & 6 show 2 live examples from your existing customers so you can see how to fill.',
    '2. Scroll to Row 8 and enter your own new loans. Do not worry — Rows 5 & 6 examples are automatically ignored when importing.',
    '3. Must-fill columns (marked with *): Borrower / Client Name *, Total Loan Amount *, Loan Start Date *, Payment Plan *, Total EMIs *.',
    '4. For Company Splits: type percentages (like 40 in one company and 60 in another, totaling 100) OR exact rupee amounts.',
  ];
  refNotes.forEach((note, idx) => {
    const rowNum = 2 + idx;
    refSheet.mergeCells(rowNum, 1, rowNum, 7);
    const c = refSheet.getCell(rowNum, 1);
    c.value = note;
    c.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF1E293B' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
    refSheet.getRow(rowNum).height = 20;
  });

  const tableStartRow = 7;
  const refHeader = refSheet.getRow(tableStartRow);
  refHeader.height = 24;
  [
    'Company Short Code',
    'Company Full Name',
    'Ownership Type',
    '',
    'Existing Client Name (Copy Exactly)',
    'City / Place',
    'Code No',
  ].forEach((label, idx) => {
    const c = refHeader.getCell(idx + 1);
    c.value = label;
    if (label) {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
      c.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });

  const maxRows = Math.max(activeCompanies.length, customers.length);
  for (let i = 0; i < maxRows; i++) {
    const row = refSheet.getRow(tableStartRow + 1 + i);
    row.height = 20;
    const comp = activeCompanies[i];
    const cust = customers[i];
    if (comp) {
      row.getCell(1).value = comp.shortCode;
      row.getCell(2).value = comp.name;
      row.getCell(3).value = comp.isOutsideParty ? 'Outside Party' : 'ASR Own Entity';
    }
    if (cust) {
      row.getCell(5).value = cust.name;
      row.getCell(6).value = cust.place || 'CHENNAI';
      row.getCell(7).value = cust.codeNo || '';
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ASR-Loan-Import-Template-${getDateStamp()}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function normalizeHeaderKey(key: string): string {
  return String(key || '')
    .toUpperCase()
    .replace(/\*+/g, '')
    .replace(/\(INR\)|\(%\)|\(DEBIT\/CREDIT\)|\(YYYY-MM-DD\)|\(COUNT\)|\(MONTHLY\/WEEKLY\)/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

function parseExcelNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw).replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function parseExcelDateIso(raw: unknown): string | null {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const utcDays = Math.floor(raw - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    if (isNaN(d.getTime())) return null;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }

  const trimmed = String(raw).trim();
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }

  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

function normalizeFrequency(raw: unknown): RepaymentFrequency | null {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return 'Monthly';
  if (clean === 'monthly' || clean === 'month') return 'Monthly';
  if (clean === 'weekly' || clean === 'week') return 'Weekly';
  if (clean === 'bi-weekly' || clean === 'biweekly' || clean === 'bi weekly') return 'Bi-Weekly';
  if (clean === 'custom') return 'Custom';
  return null;
}

export function buildInstallmentSchedule(params: {
  totalAmount: number;
  startDate: string;
  frequency: RepaymentFrequency;
  installmentCount: number;
  splits: ParsedNewLoanRow['splits'];
  paymentThrough?: string;
  chequeNumber?: string;
  depositDate?: string;
  registerCode?: string;
  borrowerCode?: string;
  remarks?: string;
}): ParsedNewLoanInstallment[] {
  const {
    totalAmount,
    startDate,
    frequency,
    installmentCount,
    splits,
    paymentThrough,
    chequeNumber,
    depositDate,
    registerCode,
    borrowerCode,
    remarks,
  } = params;

  const count = Math.max(1, installmentCount);
  const equalAmount = Math.round(totalAmount / count);
  const baseDate = new Date(`${startDate}T00:00:00`);
  const chequeList = String(chequeNumber || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const pad = (n: number) => String(n).padStart(2, '0');

  return Array.from({ length: count }, (_, idx) => {
    const due = new Date(baseDate);
    if (frequency === 'Weekly') {
      due.setDate(due.getDate() + idx * 7);
    } else if (frequency === 'Bi-Weekly') {
      due.setDate(due.getDate() + idx * 14);
    } else {
      due.setMonth(due.getMonth() + idx);
    }

    const amountDue = idx === count - 1 ? totalAmount - equalAmount * (count - 1) : equalAmount;
    const rowSplits: Record<string, number> = {};
    const splitWeights = splits.map((s) => Math.max(0, Number(s.splitPercent) || Number(s.splitAmount) || 0));
    const exactParts = allocateExactRupeesByWeights(amountDue, splitWeights);
    splits.forEach((s, splitIdx) => {
      rowSplits[s.companyCode] = exactParts[splitIdx] || 0;
    });

    return {
      dueDate: `${due.getFullYear()}-${pad(due.getMonth() + 1)}-${pad(due.getDate())}`,
      amountDue,
      paymentThrough: paymentThrough || undefined,
      chqNo: chequeList[idx] || (idx === 0 ? chequeList[0] : undefined),
      depositDate: idx === 0 && depositDate ? depositDate : undefined,
      registerCode: registerCode || undefined,
      borrowerCode: borrowerCode || undefined,
      companySplits: rowSplits,
      remarks: remarks || undefined,
    };
  });
}

function getFirstValue(record: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (record[key] !== undefined && String(record[key]).trim() !== '') {
      return record[key];
    }
  }
  return '';
}

function isTemplateHelperOrSampleRow(record: Record<string, unknown>): boolean {
  const nameVal = String(
    getFirstValue(record, ['BORROWER CLIENT NAME', 'CLIENT NAME', 'CUSTOMER NAME', 'BORROWER NAME'])
  )
    .trim()
    .toLowerCase();
  const amountVal = String(
    getFirstValue(record, ['TOTAL LOAN AMOUNT', 'LOAN AMOUNT'])
  )
    .trim()
    .toLowerCase();
  const notesVal = String(
    getFirstValue(record, ['NOTES REMARKS', 'REMARKS', 'NOTES'])
  ).trim();

  if (
    nameVal.includes('must fill') ||
    nameVal.includes('required') ||
    nameVal.includes('existing or new client') ||
    nameVal.includes(ENTRY_START_MARKER.toLowerCase()) ||
    amountVal.includes('must fill') ||
    amountVal.includes('total facility')
  ) {
    return true;
  }

  return notesVal.includes(SAMPLE_MARKER);
}

/**
 * Parses an uploaded Excel (.xlsx / .xls) workbook against live database companies and customers.
 */
export async function parseNewLoanExcelFile(
  file: File,
  companies: Company[],
  customers: Customer[]
): Promise<ParsedNewLoanRow[]> {
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
    throw new Error('Only Excel spreadsheets (.xlsx or .xls) are supported.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('The uploaded Excel file has no worksheets.');
  }

  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  // Locate header row dynamically (supports both easy template headers and legacy headers)
  const headerRowIdx = matrix.findIndex((row) =>
    row.some((cell) => {
      const normalized = normalizeHeaderKey(String(cell));
      return (
        normalized === 'BORROWER CLIENT NAME' ||
        normalized === 'CLIENT NAME' ||
        normalized === 'CUSTOMER NAME' ||
        normalized === 'BORROWER NAME'
      );
    })
  );

  if (headerRowIdx < 0) {
    throw new Error(
      'Could not find the "Borrower / Client Name" column header. Please download and use the New Loan Excel template.'
    );
  }

  const rawHeaders = matrix[headerRowIdx].map((h) => String(h || '').trim());
  const normalizedHeaders = rawHeaders.map(normalizeHeaderKey);

  const companyByKey = new Map<string, Company>();
  companies.forEach((c) => {
    companyByKey.set(normalizeHeaderKey(c.shortCode), c);
    companyByKey.set(normalizeHeaderKey(c.name), c);
  });

  const parsedRows: ParsedNewLoanRow[] = [];

  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rawCells = matrix[r];
    if (!rawCells || rawCells.every((cell) => String(cell ?? '').trim() === '')) continue;

    const record: Record<string, unknown> = {};
    const companyInputs: Array<{ company: Company; numericValue: number }> = [];

    normalizedHeaders.forEach((normKey, colIdx) => {
      if (!normKey) return;
      const cellValue = rawCells[colIdx];
      record[normKey] = cellValue;

      const matchedComp = companyByKey.get(normKey);
      if (matchedComp) {
        const val = parseExcelNumber(cellValue);
        if (val > 0) {
          companyInputs.push({ company: matchedComp, numericValue: val });
        }
      }
    });

    if (isTemplateHelperOrSampleRow(record)) continue;

    const customerName = String(
      getFirstValue(record, ['BORROWER CLIENT NAME', 'CLIENT NAME', 'CUSTOMER NAME', 'BORROWER NAME'])
    ).trim();
    const place = String(
      getFirstValue(record, ['CITY PLACE', 'PLACE CITY', 'PLACE', 'CITY'])
    ).trim();
    const codeNo = String(
      getFirstValue(record, ['LOAN CODE', 'LOAN CODE NO', 'CODE NO', 'CODE'])
    ).trim();

    const rawTotal = parseExcelNumber(getFirstValue(record, ['TOTAL LOAN AMOUNT', 'LOAN AMOUNT']));
    const rawDisbursedVal = getFirstValue(record, [
      'PRINCIPAL GIVEN',
      'AMOUNT PAID OUT',
      'PAID DISBURSED',
      'NET DISBURSED',
      'DISBURSED AMOUNT',
    ]);
    const parsedDisbursed = rawDisbursedVal !== '' ? Math.max(0, Math.round(parseExcelNumber(rawDisbursedVal))) : null;
    const rawInterestVal = getFirstValue(record, ['UPFRONT INTEREST', 'INTEREST AMOUNT', 'INTEREST']);
    const parsedInterest = rawInterestVal !== '' ? Math.max(0, Math.round(parseExcelNumber(rawInterestVal))) : null;
    const openingBalance = Math.max(
      0,
      parseExcelNumber(getFirstValue(record, ['OLD BALANCE', 'OPENING BALANCE']))
    );

    if (!customerName && rawTotal === 0 && openingBalance === 0) {
      continue;
    }

    const errors: string[] = [];
    if (!customerName) errors.push('Borrower / Client Name is required.');

    const rawOpeningType = String(
      getFirstValue(record, ['BALANCE TYPE', 'OPENING TYPE']) || 'DEBIT'
    )
      .trim()
      .toUpperCase();
    const openingBalanceType: 'DEBIT' | 'CREDIT' = rawOpeningType === 'CREDIT' ? 'CREDIT' : 'DEBIT';

    const effectiveTotal = rawTotal > 0 ? rawTotal : openingBalance;
    const isOpeningBalanceOnly = rawTotal <= 0 && openingBalance > 0;

    if (effectiveTotal <= 0) {
      errors.push('Total Loan Amount (or Old Balance) must be greater than zero.');
    }

    // Derive Principal Given & Upfront Interest cleanly when one is provided or both left blank
    let resolvedInterest: number | null = parsedInterest !== null && parsedInterest > 0 ? parsedInterest : null;
    let resolvedDisbursed: number | null = parsedDisbursed !== null && parsedDisbursed > 0 ? parsedDisbursed : null;

    if (!isOpeningBalanceOnly && effectiveTotal > 0) {
      if (parsedInterest !== null && parsedInterest > effectiveTotal) {
        errors.push(
          `Upfront Interest (₹${parsedInterest.toLocaleString('en-IN')}) cannot exceed Total Loan Amount (₹${effectiveTotal.toLocaleString('en-IN')}).`
        );
      } else if (parsedDisbursed !== null && parsedDisbursed > effectiveTotal) {
        errors.push(
          `Principal Given (₹${parsedDisbursed.toLocaleString('en-IN')}) cannot exceed Total Loan Amount (₹${effectiveTotal.toLocaleString('en-IN')}).`
        );
      } else if (resolvedInterest !== null && resolvedDisbursed === null) {
        resolvedDisbursed = Math.max(0, effectiveTotal - resolvedInterest);
      } else if (resolvedDisbursed !== null && resolvedInterest === null) {
        const diff = effectiveTotal - resolvedDisbursed;
        resolvedInterest = diff > 0 ? diff : null;
      } else if (resolvedDisbursed === null && resolvedInterest === null) {
        resolvedDisbursed = effectiveTotal;
      }
    }

    const parsedStartDate = parseExcelDateIso(
      getFirstValue(record, ['LOAN START DATE', 'START DATE'])
    );
    if (!parsedStartDate) {
      errors.push('Valid Loan Start Date (YYYY-MM-DD) is required.');
    }

    const frequency = normalizeFrequency(
      getFirstValue(record, ['PAYMENT PLAN', 'FREQUENCY'])
    );
    if (!frequency) {
      errors.push('Payment Plan must be Monthly, Weekly, Bi-Weekly, or Custom.');
    }

    const emiCountVal = getFirstValue(record, ['TOTAL EMIS', 'EMIS COUNT']);
    const emiCountRaw = emiCountVal !== '' ? parseExcelNumber(emiCountVal) : 1;
    const installmentCount = Math.max(1, Math.round(emiCountRaw));

    const paymentThrough =
      String(getFirstValue(record, ['PAYMENT MODE', 'PAYMENT THROUGH']) || '').trim() || undefined;
    const chequeNumber =
      String(getFirstValue(record, ['CHEQUE NUMBER', 'CHEQUE NO']) || '').trim() || undefined;
    const depositDate =
      parseExcelDateIso(getFirstValue(record, ['CHEQUE DATE', 'DEPOSIT DATE'])) || undefined;
    const registerCode = String(record['REGISTER CODE'] || '').trim() || undefined;
    const borrowerCode = String(record['BORROWER CODE'] || '').trim() || undefined;
    const remarks =
      String(getFirstValue(record, ['NOTES REMARKS', 'REMARKS', 'NOTES']) || '').trim() || undefined;

    if (chequeNumber && !depositDate && !parsedStartDate) {
      errors.push('Cheque Date or Loan Start Date is required when Cheque Number is provided.');
    }

    const cleanTarget = customerName.toLowerCase();
    const matchedCustomer = customers.find(
      (c) =>
        c.name.trim().toLowerCase() === cleanTarget ||
        (c.codeNo && c.codeNo.trim().toLowerCase() === cleanTarget) ||
        c.id.trim().toLowerCase() === cleanTarget
    );

    const splits: ParsedNewLoanRow['splits'] = [];
    if (companyInputs.length === 0) {
      errors.push('Enter at least one company split under the company columns (total 100% or Total Loan Amount).');
    } else if (effectiveTotal > 0) {
      const inputSum = companyInputs.reduce((s, item) => s + item.numericValue, 0);
      const isPercentMode = Math.abs(inputSum - 100) <= 0.5;
      const isAmountMode = Math.abs(inputSum - effectiveTotal) <= 1;

      if (!isPercentMode && !isAmountMode) {
        errors.push(
          `Company splits sum to ${inputSum.toLocaleString('en-IN')}; must total 100 (%) or ${effectiveTotal.toLocaleString('en-IN')} (INR).`
        );
      } else if (isPercentMode) {
        const exactCapitals = allocateExactRupeesByWeights(
          effectiveTotal,
          companyInputs.map((item) => item.numericValue)
        );
        const interestBreakdown = computeLoanInterestSplit({
          totalAmount: effectiveTotal,
          disbursedAmount: resolvedDisbursed,
          interestAmount: resolvedInterest,
          splits: companyInputs.map((item, idx) => ({
            companyId: item.company.id,
            companyCode: item.company.shortCode,
            companyName: item.company.name,
            isOutsideParty: item.company.isOutsideParty,
            splitPercent: item.numericValue,
            splitAmount: exactCapitals[idx] || 0,
          })),
          companies,
        });
        interestBreakdown.companyBreakdown.forEach((b) => {
          splits.push({
            companyId: b.companyId,
            companyCode: b.companyCode,
            splitPercent: b.splitPercent,
            splitAmount: b.fundedAmount,
            principalAmount: b.principalAmount,
            interestAmount: b.interestAmount,
            isOutsideParty: b.isOutsideParty,
          });
        });
      } else {
        const interestBreakdown = computeLoanInterestSplit({
          totalAmount: effectiveTotal,
          disbursedAmount: resolvedDisbursed,
          interestAmount: resolvedInterest,
          splits: companyInputs.map((item) => {
            const amt = Math.round(item.numericValue);
            const pct = effectiveTotal > 0 ? Number(((amt / effectiveTotal) * 100).toFixed(4)) : 0;
            return {
              companyId: item.company.id,
              companyCode: item.company.shortCode,
              companyName: item.company.name,
              isOutsideParty: item.company.isOutsideParty,
              splitPercent: pct,
              splitAmount: amt,
            };
          }),
          companies,
        });
        interestBreakdown.companyBreakdown.forEach((b) => {
          splits.push({
            companyId: b.companyId,
            companyCode: b.companyCode,
            splitPercent: b.splitPercent,
            splitAmount: b.fundedAmount,
            principalAmount: b.principalAmount,
            interestAmount: b.interestAmount,
            isOutsideParty: b.isOutsideParty,
          });
        });
      }
    }

    const finalStartDate = parsedStartDate || getDateStamp();
    const finalFreq = frequency || 'Monthly';
    const installments =
      errors.length === 0
        ? buildInstallmentSchedule({
            totalAmount: effectiveTotal,
            startDate: finalStartDate,
            frequency: finalFreq,
            installmentCount,
            splits,
            paymentThrough,
            chequeNumber,
            depositDate: depositDate || finalStartDate,
            registerCode,
            borrowerCode,
            remarks,
          })
        : [];

    parsedRows.push({
      rowNumber: r + 1,
      customerName,
      matchedCustomerId: matchedCustomer?.id,
      isNewBorrower: !matchedCustomer,
      place: place || undefined,
      codeNo: codeNo || undefined,
      totalAmount: effectiveTotal,
      disbursedAmount: resolvedDisbursed,
      interestAmount: resolvedInterest,
      openingBalance,
      openingBalanceType,
      isOpeningBalanceOnly,
      startDate: finalStartDate,
      frequency: finalFreq,
      installmentCount,
      paymentThrough,
      chequeNumber,
      depositDate: depositDate || (chequeNumber ? finalStartDate : undefined),
      registerCode,
      borrowerCode,
      remarks,
      splits,
      installments,
      errors,
      isValid: errors.length === 0,
    });
  }

  return parsedRows;
}

export interface EditableLoanDraft {
  rowNumber: number;
  customerName: string;
  place: string;
  codeNo: string;
  totalAmount: number;
  disbursedAmount: number | null;
  interestAmount: number | null;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  startDate: string;
  frequency: RepaymentFrequency;
  installmentCount: number;
  paymentThrough: string;
  chequeNumber: string;
  depositDate: string;
  registerCode: string;
  borrowerCode: string;
  remarks: string;
  companyPcts: Record<string, number>;
  customInstallments?: ParsedNewLoanInstallment[];
}

/** Re-validates an edited preview row dynamically against live companies & customers. */
export function revalidateImportedLoanRow(
  draft: EditableLoanDraft,
  companies: Company[],
  customers: Customer[]
): ParsedNewLoanRow {
  const errors: string[] = [];
  const customerName = draft.customerName.trim();
  if (!customerName) errors.push('Borrower / Client Name is required.');

  const totalAmount = Number(draft.totalAmount) || 0;
  const openingBalance = Math.max(0, Number(draft.openingBalance) || 0);
  const effectiveTotal = totalAmount > 0 ? totalAmount : openingBalance;
  const isOpeningBalanceOnly = totalAmount <= 0 && openingBalance > 0;

  if (effectiveTotal <= 0) {
    errors.push('Total Loan Amount (or Old Balance) must be greater than zero.');
  }

  const parsedStart = parseExcelDateIso(draft.startDate);
  if (!parsedStart) {
    errors.push('Valid Loan Start Date (YYYY-MM-DD) is required.');
  }

  const installmentCount = Math.max(1, Math.round(Number(draft.installmentCount) || 1));

  const activeSplitEntries = Object.entries(draft.companyPcts)
    .map(([companyId, pct]) => ({
      company: companies.find((c) => c.id === companyId),
      pct: Number(pct) || 0,
    }))
    .filter((entry): entry is { company: Company; pct: number } => Boolean(entry.company && entry.pct > 0));

  const draftDisbursed =
    draft.disbursedAmount !== null && draft.disbursedAmount > 0 ? Math.round(draft.disbursedAmount) : null;
  const draftInterest =
    draft.interestAmount !== null && draft.interestAmount > 0 ? Math.round(draft.interestAmount) : null;

  let resolvedDisbursed: number | null = draftDisbursed;
  let resolvedInterest: number | null = draftInterest;

  if (!isOpeningBalanceOnly && effectiveTotal > 0) {
    if (draftInterest !== null && draftInterest > effectiveTotal) {
      errors.push(
        `Upfront Interest (₹${draftInterest.toLocaleString('en-IN')}) cannot exceed Total Loan Amount (₹${effectiveTotal.toLocaleString('en-IN')}).`
      );
    } else if (draftDisbursed !== null && draftDisbursed > effectiveTotal) {
      errors.push(
        `Principal Given (₹${draftDisbursed.toLocaleString('en-IN')}) cannot exceed Total Loan Amount (₹${effectiveTotal.toLocaleString('en-IN')}).`
      );
    } else if (resolvedInterest !== null && resolvedDisbursed === null) {
      resolvedDisbursed = Math.max(0, effectiveTotal - resolvedInterest);
    } else if (resolvedDisbursed !== null && resolvedInterest === null) {
      const diff = effectiveTotal - resolvedDisbursed;
      resolvedInterest = diff > 0 ? diff : null;
    } else if (resolvedDisbursed === null && resolvedInterest === null) {
      resolvedDisbursed = effectiveTotal;
    }
  }

  const splits: ParsedNewLoanRow['splits'] = [];
  if (activeSplitEntries.length === 0) {
    errors.push('Assign at least one company percentage totaling 100%.');
  } else {
    const pctSum = activeSplitEntries.reduce((s, e) => s + e.pct, 0);
    if (Math.abs(pctSum - 100) > 0.5) {
      errors.push(`Company splits currently total ${pctSum.toFixed(1)}% (must total 100%).`);
    } else if (effectiveTotal > 0) {
      const exactCapitals = allocateExactRupeesByWeights(
        effectiveTotal,
        activeSplitEntries.map((e) => e.pct)
      );
      const interestBreakdown = computeLoanInterestSplit({
        totalAmount: effectiveTotal,
        disbursedAmount: resolvedDisbursed,
        interestAmount: resolvedInterest,
        splits: activeSplitEntries.map((entry, idx) => ({
          companyId: entry.company.id,
          companyCode: entry.company.shortCode,
          companyName: entry.company.name,
          isOutsideParty: entry.company.isOutsideParty,
          splitPercent: entry.pct,
          splitAmount: exactCapitals[idx] || 0,
        })),
        companies,
      });
      interestBreakdown.companyBreakdown.forEach((b) => {
        splits.push({
          companyId: b.companyId,
          companyCode: b.companyCode,
          splitPercent: b.splitPercent,
          splitAmount: b.fundedAmount,
          principalAmount: b.principalAmount,
          interestAmount: b.interestAmount,
          isOutsideParty: b.isOutsideParty,
        });
      });
    }
  }

  const cleanTarget = customerName.toLowerCase();
  const matchedCustomer = customers.find(
    (c) =>
      c.name.trim().toLowerCase() === cleanTarget ||
      (c.codeNo && c.codeNo.trim().toLowerCase() === cleanTarget) ||
      c.id.trim().toLowerCase() === cleanTarget
  );

  let finalInstallments: ParsedNewLoanInstallment[] = [];
  if (draft.customInstallments && draft.customInstallments.length > 0) {
    const emiSum = draft.customInstallments.reduce((s, inst) => s + (Number(inst.amountDue) || 0), 0);
    if (Math.abs(emiSum - effectiveTotal) > 1) {
      errors.push(
        `EMI schedule sum (₹${emiSum.toLocaleString('en-IN')}) must match Total Loan Amount (₹${effectiveTotal.toLocaleString('en-IN')}).`
      );
    }
    finalInstallments = draft.customInstallments;
  } else if (errors.length === 0 && parsedStart) {
    finalInstallments = buildInstallmentSchedule({
      totalAmount: effectiveTotal,
      startDate: parsedStart,
      frequency: draft.frequency,
      installmentCount,
      splits,
      paymentThrough: draft.paymentThrough.trim() || undefined,
      chequeNumber: draft.chequeNumber.trim() || undefined,
      depositDate: draft.depositDate.trim() || parsedStart,
      registerCode: draft.registerCode.trim() || undefined,
      borrowerCode: draft.borrowerCode.trim() || undefined,
      remarks: draft.remarks.trim() || undefined,
    });
  }

  return {
    rowNumber: draft.rowNumber,
    customerName,
    matchedCustomerId: matchedCustomer?.id,
    isNewBorrower: !matchedCustomer,
    place: draft.place.trim() || undefined,
    codeNo: draft.codeNo.trim() || undefined,
    totalAmount: effectiveTotal,
    disbursedAmount: resolvedDisbursed,
    interestAmount: resolvedInterest,
    openingBalance,
    openingBalanceType: draft.openingBalanceType,
    isOpeningBalanceOnly,
    startDate: parsedStart || draft.startDate,
    frequency: draft.frequency,
    installmentCount: finalInstallments.length || installmentCount,
    paymentThrough: draft.paymentThrough.trim() || undefined,
    chequeNumber: draft.chequeNumber.trim() || undefined,
    depositDate:
      draft.depositDate.trim() || (draft.chequeNumber.trim() ? parsedStart || draft.startDate : undefined),
    registerCode: draft.registerCode.trim() || undefined,
    borrowerCode: draft.borrowerCode.trim() || undefined,
    remarks: draft.remarks.trim() || undefined,
    splits,
    installments: finalInstallments,
    errors,
    isValid: errors.length === 0,
  };
}

