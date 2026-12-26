import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Installment, Loan } from '@/lib/types';
import {
  getCompanyShareForPaidAmount,
  isBounceStatus,
} from '@/lib/utils/statusMapping';

export interface CompanyShareCell {
  due: number;
  paid: number;
  balance: number;
  percent: number;
}

export interface ScheduleExportRow {
  loanId: string;
  borrowerName: string;
  codeNo: string;
  place: string;
  seqNo: number | string;
  dueDate: string;
  amountDue: number;
  paidAmount: number;
  balanceDue: number;
  companyShare: number;
  companyPaid: number;
  companyBalance: number;
  companySharePct: number;
  companyBreakdown: Record<string, CompanyShareCell>;
  status: string;
  recdDate: string;
  followUpDate: string;
  paymentMode: string;
  chqNo: string;
  companiesLabel: string;
  isPaid: boolean;
  isPartial: boolean;
  isOverdue: boolean;
}

export interface ScheduleExportOptions {
  loans: Loan[];
  scopedRows: ScheduleExportRow[];
  companyCodeFilter: string; // 'ALL' or shortCode
  companyLabel: string; // e.g. 'All Companies' or 'MARS - MARS SOLUTION'
  dateScopeLabel: string; // e.g. 'Today (26 Dec, 2026)', 'This Month (Dec 2026)', 'All Dates'
  statusLabel: string;
  isSelectionExport?: boolean;
}

function getDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function sanitizeFilenameToken(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 22);
}

export function normalizeExportCompanyCode(raw?: string | null): string {
  return String(raw || '')
    .replace(/^ASR\s*[-•]?\s*/i, '')
    .trim()
    .toUpperCase();
}

export function buildScheduleExportFilename(
  companyCodeFilter: string,
  dateScopeSlug: string,
  isSelectionExport?: boolean
): string {
  const dateStamp = getDateStamp();
  const compToken =
    companyCodeFilter && companyCodeFilter !== 'ALL'
      ? sanitizeFilenameToken(companyCodeFilter.toUpperCase())
      : 'All';
  const scopeToken = dateScopeSlug ? `-${sanitizeFilenameToken(dateScopeSlug)}` : '';
  const selToken = isSelectionExport ? '-Selected' : '';
  return `ASR-Schedule-${compToken}${scopeToken}${selToken}-${dateStamp}`;
}

export function getInstallmentCompanyShare(
  loan: Loan,
  inst: Installment,
  companyCode: string
): { amount: number; percent: number } {
  if (!companyCode || companyCode === 'ALL') {
    return { amount: Number(inst.amountDue) || 0, percent: 100 };
  }

  const target = normalizeExportCompanyCode(companyCode);

  let explicitShare = 0;
  Object.entries(inst.companySplits || {}).forEach(([k, val]) => {
    if (normalizeExportCompanyCode(k) === target) {
      explicitShare += Number(val) || 0;
    }
  });

  const matchingSplit = (loan.splits || []).find(
    (s) =>
      normalizeExportCompanyCode(s.companyCode) === target ||
      normalizeExportCompanyCode(s.companyName) === target
  );

  const amountDue = Number(inst.amountDue) || 0;
  if (explicitShare > 0) {
    const pct =
      matchingSplit && matchingSplit.splitPercent > 0
        ? matchingSplit.splitPercent
        : amountDue > 0
          ? Math.round((explicitShare / amountDue) * 1000) / 10
          : 0;
    return { amount: explicitShare, percent: pct };
  }

  if (matchingSplit) {
    const pct =
      matchingSplit.splitPercent > 0
        ? matchingSplit.splitPercent
        : loan.totalAmount > 0
          ? Math.round((matchingSplit.splitAmount / loan.totalAmount) * 1000) / 10
          : 0;
    const computed = Math.round((amountDue * pct) / 100);
    return { amount: computed, percent: pct };
  }

  return { amount: 0, percent: 0 };
}

export function buildInstallmentCompanyBreakdown(
  loan: Loan,
  inst: Installment,
  amountDue: number,
  paidAmount: number
): Record<string, CompanyShareCell> {
  const codeSet = new Set<string>();
  (loan.splits || []).forEach((s) => {
    const code = normalizeExportCompanyCode(s.companyCode || s.companyName);
    if (code && (Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)) {
      codeSet.add(code);
    }
  });
  Object.entries(inst.companySplits || {}).forEach(([k, v]) => {
    const code = normalizeExportCompanyCode(k);
    if (code && Number(v) > 0) {
      codeSet.add(code);
    }
  });

  const out: Record<string, CompanyShareCell> = {};
  codeSet.forEach((code) => {
    const share = getInstallmentCompanyShare(loan, inst, code);
    if (share.amount > 0) {
      const paid = getCompanyShareForPaidAmount(share.amount, amountDue, paidAmount);
      out[code] = {
        due: share.amount,
        paid,
        balance: Math.max(0, share.amount - paid),
        percent: share.percent,
      };
    }
  });
  return out;
}

function getActiveCompanyCodes(scopedRows: ScheduleExportRow[]): string[] {
  const seen = new Set<string>();
  scopedRows.forEach((r) => {
    Object.entries(r.companyBreakdown || {}).forEach(([code, cell]) => {
      if (cell && cell.due > 0) seen.add(code);
    });
  });
  return Array.from(seen);
}

function computeCompanySummary(
  scopedRows: ScheduleExportRow[],
  codes: string[]
): { code: string; due: number; paid: number; balance: number }[] {
  return codes.map((code) => {
    let due = 0;
    let paid = 0;
    let balance = 0;
    scopedRows.forEach((r) => {
      const cell = r.companyBreakdown?.[code];
      if (cell) {
        due += cell.due;
        paid += cell.paid;
        balance += cell.balance;
      }
    });
    return { code, due, paid, balance };
  });
}

export async function exportScheduleToExcel(
  opts: ScheduleExportOptions,
  dateScopeSlug: string
): Promise<string> {
  const {
    loans,
    scopedRows,
    companyCodeFilter,
    companyLabel,
    dateScopeLabel,
    statusLabel,
    isSelectionExport,
  } = opts;
  const isCompanyFiltered = companyCodeFilter !== 'ALL';
  const activeCompanyCodes = !isCompanyFiltered ? getActiveCompanyCodes(scopedRows) : [];
  const companySummaries = computeCompanySummary(scopedRows, activeCompanyCodes);

  const totalScheduled = scopedRows.reduce((s, r) => s + r.amountDue, 0);
  const totalPaid = scopedRows.reduce((s, r) => s + r.paidAmount, 0);
  const totalBalance = scopedRows.reduce((s, r) => s + r.balanceDue, 0);
  const totalCompDue = scopedRows.reduce((s, r) => s + r.companyShare, 0);
  const totalCompPaid = scopedRows.reduce((s, r) => s + r.companyPaid, 0);
  const totalCompBal = scopedRows.reduce((s, r) => s + r.companyBalance, 0);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ASR GROUP';
  workbook.created = new Date();

  const sheetTitle = isCompanyFiltered
    ? `${companyCodeFilter.slice(0, 18)} Schedule`
    : 'Collection Schedule';

  const ws = workbook.addWorksheet(sheetTitle, {
    views: [{ state: 'frozen', ySplit: 4 }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const companyDynamicHeaders = isCompanyFiltered
    ? [
        `${companyCodeFilter} SHARE %`,
        `${companyCodeFilter} DUE (INR)`,
        `${companyCodeFilter} PAID (INR)`,
        `${companyCodeFilter} BAL DUE (INR)`,
      ]
    : activeCompanyCodes.flatMap((c) => [`${c} SHARE (INR)`, `${c} BAL DUE (INR)`]);

  const headers = [
    'S.NO',
    'EMI #',
    'DUE DATE',
    'BORROWER NAME',
    'CODE · CITY',
    'MODE / CHQ NO',
    'EMI DUE (INR)',
    'PAID (RECV) (INR)',
    'BALANCE DUE (INR)',
    ...companyDynamicHeaders,
    'STATUS',
    'RECD DATE',
    'FOLLOW-UP DATE',
  ];

  const baseWidthMap: Record<string, number> = {
    'S.NO': 7,
    'EMI #': 8,
    'DUE DATE': 13,
    'BORROWER NAME': 26,
    'CODE · CITY': 18,
    'MODE / CHQ NO': 20,
    'EMI DUE (INR)': 16,
    'PAID (RECV) (INR)': 17,
    'BALANCE DUE (INR)': 17,
    'STATUS': 12,
    'RECD DATE': 13,
    'FOLLOW-UP DATE': 15,
  };

  headers.forEach((h, idx) => {
    ws.getColumn(idx + 1).width = baseWidthMap[h] || (h.includes('%') ? 12 : 16);
  });

  const lastCol = ws.getColumn(headers.length).letter;

  // Row 1: Executive Burgundy Banner
  ws.mergeCells(`A1:${lastCol}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value = `ASR GROUP — ${isCompanyFiltered ? `${companyCodeFilter} COLLECTION SCHEDULE` : 'COLLECTIONS & INSTALLMENT SCHEDULE'}`;
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF521127' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Subtitle Summary Metadata
  const summaryDue = isCompanyFiltered ? totalCompDue : totalScheduled;
  const summaryPaid = isCompanyFiltered ? totalCompPaid : totalPaid;
  const summaryBal = isCompanyFiltered ? totalCompBal : totalBalance;
  ws.mergeCells(`A2:${lastCol}2`);
  const subCell = ws.getCell('A2');
  subCell.value = `Company: ${companyLabel}   |   Period: ${dateScopeLabel}   |   Status: ${statusLabel}   |   Due: ₹${summaryDue.toLocaleString('en-IN')}   |   Paid: ₹${summaryPaid.toLocaleString('en-IN')}   |   Balance Due: ₹${summaryBal.toLocaleString('en-IN')}`;
  subCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF4B1D30' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF6EA' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 22;

  ws.getRow(3).height = 8;

  // Row 4: Table Headers
  const headerRow = ws.getRow(4);
  headerRow.height = 26;
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: h.includes('(INR)') ? 'right' : 'center',
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FF9B4B64' } },
      right: { style: 'thin', color: { argb: 'FF9B4B64' } },
    };
  });

  // Data Rows
  scopedRows.forEach((row, idx) => {
    const r = ws.getRow(5 + idx);
    r.height = 22;

    const modeDisplay =
      row.chqNo && row.chqNo !== '—'
        ? `${row.paymentMode} · ${row.chqNo}`
        : row.paymentMode || '—';
    const codeCityDisplay =
      [row.codeNo !== '—' ? row.codeNo : '', row.place !== '—' ? row.place : '']
        .filter(Boolean)
        .join(' · ') || '—';

    const dynamicValues: (string | number)[] = isCompanyFiltered
      ? [
          `${row.companySharePct}%`,
          row.companyShare,
          row.companyPaid,
          row.companyBalance,
        ]
      : activeCompanyCodes.flatMap((c) => {
          const shareCell = row.companyBreakdown?.[c];
          return [shareCell ? shareCell.due : 0, shareCell ? shareCell.balance : 0];
        });

    const values: (string | number)[] = [
      idx + 1,
      `#${row.seqNo}`,
      row.dueDate || '—',
      row.borrowerName,
      codeCityDisplay,
      modeDisplay,
      row.amountDue,
      row.paidAmount,
      row.balanceDue,
      ...dynamicValues,
      row.status,
      row.recdDate || '—',
      row.followUpDate || '—',
    ];

    const isPaid = row.isPaid;
    const isPartial = row.isPartial;
    const isBounced = isBounceStatus(row.status);
    const fillColor = isPaid
      ? 'FFECFDF5'
      : isPartial
        ? 'FFEFF6FF'
        : row.isOverdue || isBounced
          ? 'FFFFF1F2'
          : idx % 2 === 1
            ? 'FFFBF8F2'
            : 'FFFFFFFF';

    values.forEach((v, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = v;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillColor } };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2D9C8' } },
        left: { style: 'thin', color: { argb: 'FFE2D9C8' } },
        right: { style: 'thin', color: { argb: 'FFE2D9C8' } },
      };

      const hName = headers[cIdx];
      if (hName.includes('(INR)')) {
        cell.numFmt = '₹#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        const isPaidCol = hName.includes('PAID');
        const isBalCol = hName.includes('BAL');
        const numVal = Number(v) || 0;
        cell.font = {
          name: 'Calibri',
          size: 10.5,
          bold: true,
          color: {
            argb:
              isPaidCol && numVal > 0
                ? 'FF047857'
                : isBalCol
                  ? numVal > 0
                    ? 'FFBE123C'
                    : 'FF047857'
                  : 'FF0F172A',
          },
        };
      } else if (hName === 'STATUS') {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: {
            argb: isPaid
              ? 'FF065F46'
              : isPartial
                ? 'FF0369A1'
                : row.isOverdue || isBounced
                  ? 'FFBE123C'
                  : 'FF92400E',
          },
        };
      } else if (hName === 'BORROWER NAME') {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF521127' } };
      } else if (['CODE · CITY', 'MODE / CHQ NO'].includes(hName)) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF334155' } };
      }
    });
  });

  // Summary Totals Row
  const footerRowIdx = 5 + scopedRows.length;
  const footerRow = ws.getRow(footerRowIdx);
  footerRow.height = 26;
  headers.forEach((h, cIdx) => {
    const cell = footerRow.getCell(cIdx + 1);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FF701A35' } },
      left: { style: 'thin', color: { argb: 'FFC5A059' } },
      right: { style: 'thin', color: { argb: 'FFC5A059' } },
    };
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF521127' } };

    if (cIdx === 3) {
      cell.value = `TOTAL (${scopedRows.length} EMIs · ${loans.length} Facilities)`;
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (h === 'EMI DUE (INR)') {
      cell.value = totalScheduled;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (h === 'PAID (RECV) (INR)') {
      cell.value = totalPaid;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
    } else if (h === 'BALANCE DUE (INR)') {
      cell.value = totalBalance;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: true,
        color: { argb: totalBalance > 0 ? 'FFBE123C' : 'FF047857' },
      };
    } else if (isCompanyFiltered && h === `${companyCodeFilter} DUE (INR)`) {
      cell.value = totalCompDue;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (isCompanyFiltered && h === `${companyCodeFilter} PAID (INR)`) {
      cell.value = totalCompPaid;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF047857' } };
    } else if (isCompanyFiltered && h === `${companyCodeFilter} BAL DUE (INR)`) {
      cell.value = totalCompBal;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: true,
        color: { argb: totalCompBal > 0 ? 'FFBE123C' : 'FF047857' },
      };
    } else if (!isCompanyFiltered && h.endsWith(' SHARE (INR)')) {
      const code = h.replace(' SHARE (INR)', '');
      const sum = companySummaries.find((s) => s.code === code)?.due || 0;
      cell.value = sum;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
    } else if (!isCompanyFiltered && h.endsWith(' BAL DUE (INR)')) {
      const code = h.replace(' BAL DUE (INR)', '');
      const sum = companySummaries.find((s) => s.code === code)?.balance || 0;
      cell.value = sum;
      cell.numFmt = '₹#,##0';
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: true,
        color: { argb: sum > 0 ? 'FFBE123C' : 'FF047857' },
      };
    }
  });

  // Add Company-Wise Summary Table below when All Companies exported
  if (!isCompanyFiltered && companySummaries.length > 0) {
    const startSummaryRow = footerRowIdx + 2;
    ws.mergeCells(`A${startSummaryRow}:E${startSummaryRow}`);
    const sBanner = ws.getCell(`A${startSummaryRow}`);
    sBanner.value = `COMPANY-WISE COLLECTION BREAKDOWN (${dateScopeLabel.toUpperCase()})`;
    sBanner.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFEED8A1' } };
    sBanner.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF521127' } };
    sBanner.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(startSummaryRow).height = 22;

    const sHeadRow = ws.getRow(startSummaryRow + 1);
    sHeadRow.height = 21;
    const sumCols = ['COMPANY', 'SCHEDULED (INR)', 'PAID / COLLECTED (INR)', 'PENDING BALANCE (INR)'];
    sumCols.forEach((h, cIdx) => {
      const colIdx = cIdx === 0 ? 1 : cIdx + 2; // Col A.. (or map across C..F cleanly)
      void colIdx;
      const cell = sHeadRow.getCell(cIdx + 2);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF4B1D30' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
      cell.alignment = { vertical: 'middle', horizontal: cIdx === 0 ? 'left' : 'right' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFC5A059' } },
        bottom: { style: 'thin', color: { argb: 'FFC5A059' } },
        left: { style: 'thin', color: { argb: 'FFE2D9C8' } },
        right: { style: 'thin', color: { argb: 'FFE2D9C8' } },
      };
    });

    companySummaries.forEach((cs, idx) => {
      const sr = ws.getRow(startSummaryRow + 2 + idx);
      sr.height = 20;
      const vals: (string | number)[] = [cs.code, cs.due, cs.paid, cs.balance];
      vals.forEach((val, vIdx) => {
        const cell = sr.getCell(vIdx + 2);
        cell.value = val;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFFBF8F2' : 'FFFFFFFF' } };
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFE2D9C8' } },
          left: { style: 'thin', color: { argb: 'FFE2D9C8' } },
          right: { style: 'thin', color: { argb: 'FFE2D9C8' } },
        };
        if (vIdx === 0) {
          cell.alignment = { vertical: 'middle', horizontal: 'left' };
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF521127' } };
        } else {
          cell.numFmt = '₹#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.font = {
            name: 'Calibri',
            size: 10,
            bold: true,
            color: {
              argb:
                vIdx === 2
                  ? 'FF047857'
                  : vIdx === 3
                    ? cs.balance > 0
                      ? 'FFBE123C'
                      : 'FF047857'
                    : 'FF0F172A',
            },
          };
        }
      });
    });
  }

  const baseName = buildScheduleExportFilename(companyCodeFilter, dateScopeSlug, isSelectionExport);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${baseName}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return `${baseName}.xlsx`;
}

export function exportScheduleToPDF(
  opts: ScheduleExportOptions,
  dateScopeSlug: string
): string {
  const {
    loans,
    scopedRows,
    companyCodeFilter,
    companyLabel,
    dateScopeLabel,
    statusLabel,
    isSelectionExport,
  } = opts;
  const isCompanyFiltered = companyCodeFilter !== 'ALL';
  const activeCompanyCodes = !isCompanyFiltered ? getActiveCompanyCodes(scopedRows) : [];
  const companySummaries = computeCompanySummary(scopedRows, activeCompanyCodes);
  const inlineCompanyCols = !isCompanyFiltered && activeCompanyCodes.length <= 4 ? activeCompanyCodes : [];

  const totalScheduled = scopedRows.reduce((s, r) => s + r.amountDue, 0);
  const totalPaid = scopedRows.reduce((s, r) => s + r.paidAmount, 0);
  const totalBalance = scopedRows.reduce((s, r) => s + r.balanceDue, 0);
  const totalCompDue = scopedRows.reduce((s, r) => s + r.companyShare, 0);
  const totalCompPaid = scopedRows.reduce((s, r) => s + r.companyPaid, 0);
  const totalCompBal = scopedRows.reduce((s, r) => s + r.companyBalance, 0);

  const clearedCount = scopedRows.filter((r) => r.isPaid).length;
  const partialCount = scopedRows.filter((r) => r.isPartial).length;
  const pendingCount = scopedRows.length - clearedCount;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 26;
  const pdfMoney = (v: number) => `INR ${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
  const pdfNum = (v: number) => Math.round(Number(v) || 0).toLocaleString('en-IN');
  const generatedStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // Top Executive Burgundy Banner
  doc.setFillColor(92, 20, 43);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setFillColor(197, 160, 89);
  doc.rect(0, 64, pageWidth, 2.5, 'F');

  doc.setFillColor(197, 160, 89);
  doc.roundedRect(marginX, 15, 4, 34, 2, 2, 'F');

  doc.setFont('times', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(238, 216, 161);
  doc.text('ASR GROUP', marginX + 12, 30);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(255, 255, 255);
  doc.text(
    isCompanyFiltered
      ? `${companyCodeFilter} — COMPANY COLLECTION SCHEDULE`
      : 'COLLECTIONS & INSTALLMENT SCHEDULE REPORT',
    marginX + 12,
    46
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(238, 216, 161);
  doc.text(`${companyLabel}  ·  ${statusLabel}`, pageWidth - marginX, 28, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(226, 232, 240);
  doc.text(
    `Period: ${dateScopeLabel}  |  Generated ${generatedStr}`,
    pageWidth - marginX,
    44,
    { align: 'right' }
  );

  // 4 Executive KPI Cards
  const summaryY = 75;
  const summaryH = 40;
  const gap = 10;
  const cardW = (pageWidth - marginX * 2 - gap * 3) / 4;

  const kpis = [
    {
      label: isCompanyFiltered ? `${companyCodeFilter} SCHEDULED DUE` : 'TOTAL SCHEDULED DUE',
      value: pdfMoney(isCompanyFiltered ? totalCompDue : totalScheduled),
      sub: `${loans.length} ${loans.length === 1 ? 'Facility' : 'Facilities'} · ${scopedRows.length} EMIs`,
      accent: [112, 26, 53] as [number, number, number],
    },
    {
      label: 'SCHEDULED EMIs IN PERIOD',
      value: `${scopedRows.length} EMIs`,
      sub: dateScopeLabel,
      accent: [180, 125, 30] as [number, number, number],
    },
    {
      label: isCompanyFiltered ? `${companyCodeFilter} COLLECTED` : 'COLLECTED / PAID',
      value: pdfMoney(isCompanyFiltered ? totalCompPaid : totalPaid),
      sub: `${clearedCount} Full${partialCount > 0 ? ` · ${partialCount} Partial` : ''} of ${scopedRows.length}`,
      accent: [4, 120, 87] as [number, number, number],
    },
    {
      label: isCompanyFiltered ? `${companyCodeFilter} BALANCE TO COLLECT` : 'PENDING BALANCE DUE',
      value: pdfMoney(isCompanyFiltered ? totalCompBal : totalBalance),
      sub: `${pendingCount} ${pendingCount === 1 ? 'EMI' : 'EMIs'} with balance`,
      accent: [190, 18, 60] as [number, number, number],
    },
  ];

  kpis.forEach((kpi, idx) => {
    const cardX = marginX + idx * (cardW + gap);
    doc.setFillColor(251, 248, 241);
    doc.setDrawColor(219, 204, 173);
    doc.setLineWidth(0.6);
    doc.roundedRect(cardX, summaryY, cardW, summaryH, 4, 4, 'FD');

    doc.setFillColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.roundedRect(cardX, summaryY, cardW, 2.5, 1.5, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, cardX + 9, summaryY + 13);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.text(kpi.value, cardX + 9, summaryY + 26);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.sub, cardX + 9, summaryY + 35);
  });

  // Table Headers & Data Body
  const tableHeaders = isCompanyFiltered
    ? [
        '#',
        'EMI',
        'Due Date',
        'Borrower / Code',
        'Mode / Chq',
        'EMI Total',
        `${companyCodeFilter} Due`,
        `${companyCodeFilter} Paid`,
        `${companyCodeFilter} Bal Due`,
        'Status',
        'Recd / Follow-Up',
      ]
    : [
        '#',
        'EMI',
        'Due Date',
        'Borrower / Code',
        'Mode / Chq',
        'Due (INR)',
        'Paid (INR)',
        'Bal Due (INR)',
        ...inlineCompanyCols.map((c) => `${c} Share`),
        ...(inlineCompanyCols.length === 0 ? ['Companies'] : []),
        'Status',
        'Recd / Follow-Up',
      ];

  const tableBody = scopedRows.map((r, idx) => {
    const codePlace = [r.codeNo !== '—' ? r.codeNo : '', r.place !== '—' ? r.place : '']
      .filter(Boolean)
      .join(' · ');
    const borrowerCell = codePlace ? `${r.borrowerName}\n${codePlace}` : r.borrowerName;
    const modeChqCell =
      r.chqNo && r.chqNo !== '—'
        ? `${r.paymentMode} · ${r.chqNo}`
        : r.paymentMode || '—';
    const recdLine = r.recdDate && r.recdDate !== '—' ? `Recd: ${r.recdDate}` : '';
    const fuLine = r.followUpDate && r.followUpDate !== '—' ? `FU: ${r.followUpDate}` : '';
    const dateTrail = [recdLine, fuLine].filter(Boolean).join('\n') || '—';
    const stLabel = r.isPaid ? 'Cleared' : r.isPartial ? 'Partial' : r.isOverdue ? 'Overdue' : r.status || 'Pending';

    if (isCompanyFiltered) {
      return [
        String(idx + 1),
        `#${r.seqNo}`,
        r.dueDate || '—',
        borrowerCell,
        modeChqCell,
        pdfNum(r.amountDue),
        `${pdfNum(r.companyShare)}\n(${r.companySharePct}%)`,
        pdfNum(r.companyPaid),
        r.companyBalance === 0 ? '0' : pdfNum(r.companyBalance),
        stLabel,
        dateTrail,
      ];
    }

    const compCells = inlineCompanyCols.map((c) => {
      const shareCell = r.companyBreakdown?.[c];
      if (!shareCell || shareCell.due === 0) return '—';
      if (shareCell.paid === 0) return pdfNum(shareCell.due);
      if (shareCell.balance === 0) return `${pdfNum(shareCell.due)}\n(Paid)`;
      return `Due: ${pdfNum(shareCell.due)}\nBal: ${pdfNum(shareCell.balance)}`;
    });

    return [
      String(idx + 1),
      `#${r.seqNo}`,
      r.dueDate || '—',
      borrowerCell,
      modeChqCell,
      pdfNum(r.amountDue),
      pdfNum(r.paidAmount),
      r.balanceDue === 0 ? '0' : pdfNum(r.balanceDue),
      ...compCells,
      ...(inlineCompanyCols.length === 0 ? [r.companiesLabel || '—'] : []),
      stLabel,
      dateTrail,
    ];
  });

  const footerRow = isCompanyFiltered
    ? [
        '',
        '',
        '',
        `TOTAL (${scopedRows.length} EMIs · ${loans.length} Fac.)`,
        '',
        pdfNum(totalScheduled),
        pdfNum(totalCompDue),
        pdfNum(totalCompPaid),
        pdfNum(totalCompBal),
        `${clearedCount}/${scopedRows.length}`,
        '',
      ]
    : [
        '',
        '',
        '',
        `TOTAL (${scopedRows.length} EMIs · ${loans.length} Fac.)`,
        '',
        pdfNum(totalScheduled),
        pdfNum(totalPaid),
        pdfNum(totalBalance),
        ...inlineCompanyCols.map((c) => {
          const cs = companySummaries.find((s) => s.code === c);
          if (!cs) return '—';
          return cs.paid > 0
            ? `Due: ${pdfNum(cs.due)}\nBal: ${pdfNum(cs.balance)}`
            : pdfNum(cs.due);
        }),
        ...(inlineCompanyCols.length === 0 ? ['All Companies'] : []),
        `${clearedCount}/${scopedRows.length}`,
        '',
      ];

  // Dynamic Column Sizing inside 790pt A4 landscape content width
  const printableW = pageWidth - marginX * 2;
  const colStyles: Record<number, { cellWidth?: number | 'auto'; halign?: 'left' | 'center' | 'right'; fontStyle?: 'bold' | 'normal'; textColor?: [number, number, number] }> = {};

  if (isCompanyFiltered) {
    colStyles[0] = { halign: 'center', cellWidth: 22 };
    colStyles[1] = { halign: 'center', cellWidth: 30 };
    colStyles[2] = { halign: 'center', cellWidth: 56 };
    colStyles[3] = { fontStyle: 'bold', cellWidth: 126, textColor: [92, 20, 43] };
    colStyles[4] = { cellWidth: 88 };
    colStyles[5] = { halign: 'right', cellWidth: 62 };
    colStyles[6] = { halign: 'right', fontStyle: 'bold', cellWidth: 68 };
    colStyles[7] = { halign: 'right', fontStyle: 'bold', cellWidth: 64 };
    colStyles[8] = { halign: 'right', fontStyle: 'bold', cellWidth: 68 };
    colStyles[9] = { halign: 'center', fontStyle: 'bold', cellWidth: 54 };
    colStyles[10] = { halign: 'center', cellWidth: 'auto' };
  } else {
    const dynCount = inlineCompanyCols.length > 0 ? inlineCompanyCols.length : 1;
    const shareColW = inlineCompanyCols.length === 0 ? 96 : Math.max(54, Math.min(72, Math.floor(216 / dynCount)));
    const usedFixed = 22 + 28 + 54 + 114 + 76 + 60 + 58 + 62 + dynCount * shareColW + 52;
    const recdColW = Math.max(82, printableW - usedFixed);

    colStyles[0] = { halign: 'center', cellWidth: 22 };
    colStyles[1] = { halign: 'center', cellWidth: 28 };
    colStyles[2] = { halign: 'center', cellWidth: 54 };
    colStyles[3] = { fontStyle: 'bold', cellWidth: 114, textColor: [92, 20, 43] };
    colStyles[4] = { cellWidth: 76 };
    colStyles[5] = { halign: 'right', fontStyle: 'bold', cellWidth: 60 };
    colStyles[6] = { halign: 'right', fontStyle: 'bold', cellWidth: 58 };
    colStyles[7] = { halign: 'right', fontStyle: 'bold', cellWidth: 62 };
    for (let i = 0; i < dynCount; i++) {
      colStyles[8 + i] =
        inlineCompanyCols.length > 0
          ? { halign: 'right', fontStyle: 'bold', cellWidth: shareColW }
          : { halign: 'left', cellWidth: shareColW };
    }
    const statusIdx = 8 + dynCount;
    colStyles[statusIdx] = { halign: 'center', fontStyle: 'bold', cellWidth: 52 };
    colStyles[statusIdx + 1] = { halign: 'center', cellWidth: recdColW };
  }

  const paidColIdx = isCompanyFiltered ? 7 : 6;
  const balColIdx = isCompanyFiltered ? 8 : 7;
  const statusColIdx = isCompanyFiltered ? 9 : 8 + (inlineCompanyCols.length > 0 ? inlineCompanyCols.length : 1);

  autoTable(doc, {
    startY: summaryY + summaryH + 11,
    margin: { top: 40, right: marginX, bottom: 34, left: marginX },
    head: [tableHeaders],
    body: tableBody,
    foot: [footerRow],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 4.5, right: 4.5, bottom: 4.5, left: 4.5 },
      lineColor: [226, 217, 200],
      lineWidth: 0.45,
      textColor: [30, 41, 59],
      valign: 'middle',
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [92, 20, 43],
      textColor: [238, 216, 161],
      fontStyle: 'bold',
      fontSize: 7.5,
      halign: 'left',
      cellPadding: { top: 5.5, right: 4.5, bottom: 5.5, left: 4.5 },
    },
    footStyles: {
      fillColor: [245, 233, 204],
      textColor: [92, 20, 43],
      fontStyle: 'bold',
      fontSize: 7.8,
      cellPadding: { top: 5.5, right: 4.5, bottom: 5.5, left: 4.5 },
    },
    alternateRowStyles: {
      fillColor: [251, 248, 242],
    },
    columnStyles: colStyles,
    didParseCell: (hookData) => {
      const col = hookData.column.index;
      if (hookData.section === 'head') {
        const align = colStyles[col]?.halign;
        if (align) hookData.cell.styles.halign = align;
      }
      if (hookData.section === 'foot') {
        const align = colStyles[col]?.halign;
        if (align) hookData.cell.styles.halign = align;
        if (col === paidColIdx) {
          hookData.cell.styles.textColor = [4, 120, 87];
        } else if (col === balColIdx) {
          const balAmt = isCompanyFiltered ? totalCompBal : totalBalance;
          hookData.cell.styles.textColor = balAmt > 0 ? [190, 18, 60] : [4, 120, 87];
        }
      }
      if (hookData.section === 'body') {
        if (col === paidColIdx) {
          const valStr = String(hookData.cell.raw || '').replace(/[^\d]/g, '');
          hookData.cell.styles.textColor = Number(valStr) > 0 ? [4, 120, 87] : [100, 116, 139];
        }
        if (col === balColIdx) {
          const valStr = String(hookData.cell.raw || '').replace(/[^\d]/g, '');
          hookData.cell.styles.textColor = Number(valStr) > 0 ? [190, 18, 60] : [4, 120, 87];
        }
        if (col === statusColIdx) {
          const val = String(hookData.cell.raw || '').toLowerCase();
          if (val === 'cleared' || val === 'paid') {
            hookData.cell.styles.textColor = [5, 150, 105];
            hookData.cell.styles.fillColor = [236, 253, 245];
          } else if (val === 'partial') {
            hookData.cell.styles.textColor = [3, 105, 161];
            hookData.cell.styles.fillColor = [239, 246, 255];
          } else if (val === 'overdue' || isBounceStatus(val)) {
            hookData.cell.styles.textColor = [190, 18, 60];
            hookData.cell.styles.fillColor = [255, 241, 242];
          } else {
            hookData.cell.styles.textColor = [180, 83, 9];
            hookData.cell.styles.fillColor = [254, 249, 235];
          }
        }
      }
    },
    didDrawPage: (data) => {
      const totalPages = doc.getNumberOfPages();
      doc.setDrawColor(214, 195, 150);
      doc.setLineWidth(0.5);
      doc.line(marginX, pageHeight - 24, pageWidth - marginX, pageHeight - 24);

      doc.setFont('times', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(92, 20, 43);
      doc.text('ASR GROUP', marginX, pageHeight - 12);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Schedule Report (${companyLabel})`, marginX + 54, pageHeight - 12);
      doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
      doc.text(`Page ${data.pageNumber} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, {
        align: 'right',
      });
    },
  });

  // Compact Company-Wise Summary Table below main table when All Companies exported
  if (!isCompanyFiltered && companySummaries.length > 0) {
    const finalY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 240) + 14;
    const summaryWidth = 370;
    autoTable(doc, {
      startY: finalY,
      margin: { top: 40, right: pageWidth - marginX - summaryWidth, bottom: 34, left: marginX },
      head: [['Company-Wise Breakdown', 'Scheduled (INR)', 'Collected (INR)', 'Balance Due (INR)']],
      body: companySummaries.map((cs) => [
        cs.code,
        pdfNum(cs.due),
        pdfNum(cs.paid),
        pdfNum(cs.balance),
      ]),
      foot: [['TOTAL', pdfNum(totalScheduled), pdfNum(totalPaid), pdfNum(totalBalance)]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: { top: 4, right: 5, bottom: 4, left: 5 },
        lineColor: [226, 217, 200],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
      },
      headStyles: {
        fillColor: [92, 20, 43],
        textColor: [238, 216, 161],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      footStyles: {
        fillColor: [245, 233, 204],
        textColor: [92, 20, 43],
        fontStyle: 'bold',
        fontSize: 7.8,
      },
      columnStyles: {
        0: { fontStyle: 'bold', textColor: [92, 20, 43], cellWidth: 112 },
        1: { halign: 'right', fontStyle: 'bold', cellWidth: 86 },
        2: { halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87], cellWidth: 86 },
        3: { halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60], cellWidth: 86 },
      },
      didParseCell: (hookData) => {
        if ((hookData.section === 'head' || hookData.section === 'foot') && hookData.column.index >= 1) {
          hookData.cell.styles.halign = 'right';
        }
      },
    });
  }

  const baseName = buildScheduleExportFilename(companyCodeFilter, dateScopeSlug, isSelectionExport);
  doc.save(`${baseName}.pdf`);
  return `${baseName}.pdf`;
}
