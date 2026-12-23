import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Loan } from '@/lib/types';
import { isBounceStatus, isPaidStatus } from '@/lib/utils/statusMapping';

export interface FlattenedLoanExportRow {
  loanId: string;
  seqNo: number | string;
  clientName: string;
  codeNo: string;
  place: string;
  dueDate: string;
  amountDue: number;
  status: string;
  recdDate: string;
  depName: string;
  chqNo: string;
  companyValues: Record<string, number>;
  remarks: string;
}

export function flattenLoansForExport(loans: Loan[]): FlattenedLoanExportRow[] {
  const rows: FlattenedLoanExportRow[] = [];

  const normalizeSplits = (splits: Record<string, number>) => Object.entries(splits).reduce<Record<string, number>>((result, [code, amount]) => {
    const numericAmount = Number(amount) || 0;
    if (numericAmount > 0) result[code.trim().toUpperCase()] = numericAmount;
    return result;
  }, {});

  loans.forEach((loan) => {
    const installments = loan.installments || [];

    if (installments.length === 0) {
      // Loan with no specific installments yet - output loan facility row
      const splits = loan.splits || [];
      const splitMap: Record<string, number> = {};
      splits.forEach((s) => {
        splitMap[s.companyCode] = s.splitAmount;
      });

      rows.push({
        loanId: loan.id,
        seqNo: 1,
        clientName: loan.customerName,
        codeNo: loan.codeNo || '',
        place: loan.place || '',
        dueDate: loan.startDate || '',
        amountDue: loan.totalAmount || 0,
        status: loan.status || 'Active',
        recdDate: '',
        depName: '',
        chqNo: '',
        companyValues: normalizeSplits(splitMap),
        remarks: (loan as any).remarks || '',
      });
      return;
    }

    installments.forEach((inst, idx) => {
      const splits = inst.companySplits || {};

      rows.push({
        loanId: loan.id,
        seqNo: inst.seqNo || idx + 1,
        clientName: loan.customerName,
        codeNo: loan.codeNo || '',
        place: inst.place || loan.place || '',
        dueDate: inst.dueDate || loan.startDate || '',
        amountDue: Number(inst.amountDue) || 0,
        status: inst.status || 'PENDING',
        recdDate: inst.recdDate || '',
        depName: inst.depName || '',
        chqNo: inst.chqNo || '',
        companyValues: normalizeSplits(splits),
        remarks: inst.remarks || '',
      });
    });
  });

  return rows;
}

import ExcelJS from 'exceljs';

function getExportDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function buildLoanExportFilename(
  loans: Loan[],
  isSelectionExport: boolean
): string {
  const dateStamp = getExportDateStamp();
  if (isSelectionExport) {
    if (loans.length === 1) {
      const codeOrName = String(loans[0].codeNo || loans[0].customerName || loans[0].id || 'Loan')
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24);
      return `ASR-Loan-${codeOrName || 'Record'}-${dateStamp}`;
    }
    return `ASR-Loans-Selected-${dateStamp}`;
  }
  return `ASR-Loans-${dateStamp}`;
}

export async function exportLoansToExcel(
  loans: Loan[],
  dateRangeLabel?: string,
  customFilenamePrefix?: string
) {
  const rows = flattenLoansForExport(loans);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ASR GROUP';
  workbook.lastModifiedBy = 'ASR GROUP';
  workbook.created = new Date();
  workbook.modified = new Date();

  const ws = workbook.addWorksheet('LOANS DATA', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 1, activeCell: 'A2' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const companyColumns = Array.from(new Set(rows.flatMap((row) => Object.keys(row.companyValues)))).map((code) => ({
    header: code,
    key: `company:${code}`,
    companyCode: code,
    width: Math.max(14, Math.min(28, code.length + 4)),
    align: 'right',
    type: 'company',
  }));

  // Base columns plus only the companies present in the selected loans.
  const columnsDef = [
    { header: 'LOAN ID', key: 'loanId', width: 15, align: 'center', type: 'base' },
    { header: 'S.NO', key: 'seqNo', width: 8, align: 'center', type: 'base' },
    { header: 'CLIENT NAME', key: 'clientName', width: 34, align: 'left', type: 'base' },
    { header: 'CODE NO', key: 'codeNo', width: 12, align: 'center', type: 'base' },
    { header: 'PLACE', key: 'place', width: 15, align: 'left', type: 'base' },
    { header: 'DUE DATE', key: 'dueDate', width: 14, align: 'center', type: 'base' },
    { header: 'AMOUNT', key: 'amountDue', width: 18, align: 'right', type: 'amount' },
    { header: 'STATUS', key: 'status', width: 13, align: 'center', type: 'base' },
    { header: 'RECD DATE', key: 'recdDate', width: 14, align: 'center', type: 'base' },
    { header: 'DEP NAME', key: 'depName', width: 15, align: 'center', type: 'base' },
    { header: 'CHQ NO', key: 'chqNo', width: 14, align: 'center', type: 'base' },
    ...companyColumns,
    // Remarks
    { header: 'REMARKS', key: 'remarks', width: 28, align: 'left', type: 'base' },
  ];

  // Map Data Rows into 2D Array for Table
  const tableDataRows = rows.map((r, rowIdx) => [
    r.loanId,
    r.seqNo || rowIdx + 1,
    r.clientName,
    r.codeNo || '',
    r.place || '',
    r.dueDate || '',
    r.amountDue || 0,
    r.status || 'PENDING',
    r.recdDate || '',
    r.depName || '',
    r.chqNo || '',
    ...companyColumns.map((column) => r.companyValues[column.companyCode] || 0),
    r.remarks || '',
  ]);

  // Add True Native Excel Table with Built-In Filter Buttons & Totals
  ws.addTable({
    name: 'LoansLedgerTable',
    ref: 'A1',
    headerRow: true,
    totalsRow: true,
    style: {
      theme: 'TableStyleMedium16',
      showRowStripes: true,
    },
    columns: columnsDef.map((c) => ({
      name: c.header,
      filterButton: true,
      totalsRowLabel: c.key === 'loanId' ? 'TOTAL' : undefined,
      totalsRowFunction: (c.type === 'amount' || c.type === 'asr' || c.type === 'outside' || c.type === 'company') ? 'sum' : undefined,
    })),
    rows: tableDataRows,
  });

  // Set friendly column widths
  columnsDef.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = col.width;
  });

  // Style Header Row (Row 1) with Application Brand Colors
  const headerRow = ws.getRow(1);
  headerRow.height = 32;

  columnsDef.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);

    let fillArgb = 'FF701A35'; // Deep Maroon (Application Brand)
    let fontColor = 'FFFFFFFF'; // White

    if (col.type === 'asr' || col.type === 'company') {
      fillArgb = 'FF831843'; // ASR Internal Wine
      fontColor = 'FFEED8A1'; // Gold text
    } else if (col.type === 'outside') {
      fillArgb = 'FF451A03'; // Outside Party Bronze
      fontColor = 'FFFCD34D'; // Amber text
    }

    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: fillArgb },
    };

    cell.font = {
      name: 'Segoe UI',
      size: 10,
      bold: true,
      color: { argb: fontColor },
    };

    cell.alignment = {
      vertical: 'middle',
      horizontal: (col.align as any) || 'center',
      wrapText: true,
    };

    cell.border = {
      top: { style: 'thin', color: { argb: 'FF3D0E1C' } },
      left: { style: 'thin', color: { argb: 'FF3D0E1C' } },
      bottom: { style: 'medium', color: { argb: 'FF240710' } },
      right: { style: 'thin', color: { argb: 'FF3D0E1C' } },
    };
  });

  // Style Data Rows
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const rowNumber = rIdx + 2;
    const row = ws.getRow(rowNumber);
    row.height = 20;

    const isEven = rIdx % 2 === 1;

    columnsDef.forEach((col, colIdx) => {
      const cell = row.getCell(colIdx + 1);

      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isEven ? 'FFFAF8F5' : 'FFFFFFFF' },
      };

      cell.font = {
        name: 'Segoe UI',
        size: 9.5,
        color: { argb: 'FF1E293B' },
      };

      cell.alignment = {
        vertical: 'middle',
        horizontal: (col.align as any) || 'left',
      };

      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE6E1D6' } },
        left: { style: 'thin', color: { argb: 'FFE6E1D6' } },
        bottom: { style: 'thin', color: { argb: 'FFE6E1D6' } },
        right: { style: 'thin', color: { argb: 'FFE6E1D6' } },
      };

      // Numeric columns formatting
      if (col.type === 'amount' || col.type === 'asr' || col.type === 'outside' || col.type === 'company') {
        cell.numFmt = '#,##,##0';
        if (typeof cell.value === 'number') {
          cell.font = {
            name: 'Segoe UI',
            size: 9.5,
            bold: col.type === 'amount',
            color: { argb: col.type === 'amount' ? 'FF111827' : 'FF334155' },
          };
        }
      }

      // Status pill color coding
      if (col.key === 'status') {
        const st = String(cell.value || '').toUpperCase();
        if (isPaidStatus(st)) {
          cell.font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FF047857' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
        } else if (isBounceStatus(st)) {
          cell.font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FFB91C1C' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF2F2' } };
        } else if (st === 'PENDING') {
          cell.font = { name: 'Segoe UI', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
        }
      }
    });
  }

  // Style the Totals Row (Row N + 2)
  const totalRowNumber = rows.length + 2;
  const totalRow = ws.getRow(totalRowNumber);
  totalRow.height = 26;

  columnsDef.forEach((col, colIdx) => {
    const cell = totalRow.getCell(colIdx + 1);

    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFF2EBE1' },
    };

    cell.font = {
      name: 'Segoe UI',
      size: 10,
      bold: true,
      color: { argb: 'FF701A35' },
    };

    cell.alignment = {
      vertical: 'middle',
      horizontal: (col.align as any) || 'left',
    };

    cell.border = {
      top: { style: 'thin', color: { argb: 'FF701A35' } },
      bottom: { style: 'double', color: { argb: 'FF701A35' } },
      left: { style: 'thin', color: { argb: 'FFD4C8B8' } },
      right: { style: 'thin', color: { argb: 'FFD4C8B8' } },
    };

    if (col.type === 'amount' || col.type === 'asr' || col.type === 'outside' || col.type === 'company') {
      cell.numFmt = '#,##,##0';
    }
  });

  // Generate Excel Buffer and trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const fallbackName = `ASR-Loans-${getExportDateStamp()}`;
  const baseName = customFilenamePrefix || fallbackName;
  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(baseName);
  a.download = `${hasDateSuffix ? baseName : `${baseName}-${getExportDateStamp()}`}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportLoansToPDF(
  loans: Loan[],
  dateRangeLabel?: string,
  customFilenamePrefix?: string,
  subtitleTag?: string
) {
  const rows = flattenLoansForExport(loans);
  const totalAmount = rows.reduce((s, r) => s + r.amountDue, 0);
  const outstandingAmount = loans.reduce((sum, loan) => {
    const opening = Number(loan.openingBalance || 0) * (loan.openingBalanceType === 'CREDIT' ? -1 : 1);
    const scheduled = loan.isOpeningBalanceOnly ? 0 : Number(loan.totalAmount || 0);
    return sum + Math.max(0, opening + scheduled - Number(loan.totalCollected || 0));
  }, 0);
  const collectedAmount = loans.reduce((sum, l) => sum + Number(l.totalCollected || 0), 0);

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 26;
  const pdfMoney = (v: number) => `INR ${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
  const generatedStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  // Top Executive Burgundy & Gold Header Banner
  doc.setFillColor(92, 20, 43);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setFillColor(197, 160, 89);
  doc.rect(0, 64, pageWidth, 2.5, 'F');

  doc.setFillColor(197, 160, 89);
  doc.roundedRect(marginX, 16, 4, 34, 2, 2, 'F');

  doc.setFont('times', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(238, 216, 161);
  doc.text('ASR GROUP', marginX + 12, 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('LOANS & PAYMENT SCHEDULES LEDGER', marginX + 12, 47);

  const scopeLabel = subtitleTag
    ? `${subtitleTag} (${loans.length} ${loans.length === 1 ? 'Loan' : 'Loans'} · ${rows.length} Entries)`
    : `${loans.length} ${loans.length === 1 ? 'Loan' : 'Loans'} · ${rows.length} Entries`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(238, 216, 161);
  doc.text(scopeLabel, pageWidth - marginX, 29, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(`${dateRangeLabel || 'All Dates'}  |  Generated ${generatedStr}`, pageWidth - marginX, 44, { align: 'right' });

  // 4 Executive KPI Cards
  const summaryY = 76;
  const summaryH = 38;
  const gap = 10;
  const cardW = (pageWidth - marginX * 2 - gap * 3) / 4;

  const kpis = [
    { label: 'LOAN FACILITIES', value: `${loans.length} (${rows.length} EMIs)`, accent: [112, 26, 53] as [number, number, number] },
    { label: 'TOTAL PORTFOLIO VOLUME', value: pdfMoney(totalAmount), accent: [180, 125, 30] as [number, number, number] },
    { label: 'RECOVERED / SETTLED', value: pdfMoney(collectedAmount), accent: [4, 120, 87] as [number, number, number] },
    { label: 'OUTSTANDING BALANCE', value: pdfMoney(outstandingAmount), accent: [190, 18, 60] as [number, number, number] },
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
    doc.text(kpi.label, cardX + 10, summaryY + 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.text(kpi.value, cardX + 10, summaryY + 29);
  });

  const tableHeaders = [
    '#',
    'Client / Borrower',
    'Code',
    'Place',
    'Due Date',
    'Amount (INR)',
    'Status',
    'Recd Date',
    'Cheque / Ref',
    'Funding Splits',
  ];

  const tableBody = rows.map((r) => {
    const activeSplits = Object.entries(r.companyValues).filter(([, amount]) => amount > 0);
    const splitText = activeSplits.length > 0
      ? activeSplits.map(([name, amt]) => `${name} (${amt.toLocaleString('en-IN')})`).join(' · ')
      : (r.depName ? `${r.depName} (${r.amountDue.toLocaleString('en-IN')})` : '—');

    return [
      String(r.seqNo),
      r.clientName,
      r.codeNo || '—',
      r.place || '—',
      r.dueDate || '—',
      r.amountDue.toLocaleString('en-IN'),
      r.status || 'PENDING',
      r.recdDate || '—',
      r.chqNo || '—',
      splitText,
    ];
  });

  autoTable(doc, {
    startY: summaryY + summaryH + 12,
    margin: { top: 40, right: marginX, bottom: 34, left: marginX },
    head: [tableHeaders],
    body: tableBody,
    foot: [[
      '',
      `TOTAL (${loans.length} ${loans.length === 1 ? 'Loan' : 'Loans'} · ${rows.length} entries)`,
      '',
      '',
      '',
      pdfMoney(totalAmount),
      '',
      '',
      '',
      `${new Set(rows.flatMap((row) => Object.keys(row.companyValues))).size} Linked Companies`,
    ]],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: { top: 5, right: 5, bottom: 5, left: 5 },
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
      fontSize: 8,
      halign: 'left',
      cellPadding: { top: 6, right: 5, bottom: 6, left: 5 },
    },
    footStyles: {
      fillColor: [245, 233, 204],
      textColor: [92, 20, 43],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: { top: 6, right: 5, bottom: 6, left: 5 },
    },
    alternateRowStyles: {
      fillColor: [251, 248, 242],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 22 },
      1: { fontStyle: 'bold', cellWidth: 132, textColor: [92, 20, 43] },
      2: { cellWidth: 46, halign: 'center' },
      3: { cellWidth: 56 },
      4: { cellWidth: 56 },
      5: { halign: 'right', fontStyle: 'bold', cellWidth: 68 },
      6: { halign: 'center', cellWidth: 50 },
      7: { cellWidth: 56 },
      8: { cellWidth: 54 },
      9: { cellWidth: 'auto' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'head') {
        if ([0, 2, 6].includes(hookData.column.index)) hookData.cell.styles.halign = 'center';
        if (hookData.column.index === 5) hookData.cell.styles.halign = 'right';
      }
      if (hookData.section === 'foot' && hookData.column.index === 5) {
        hookData.cell.styles.halign = 'right';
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
      doc.text('Confidential Loans Ledger', marginX + 52, pageHeight - 12);
      doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
      doc.text(`Page ${data.pageNumber} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, { align: 'right' });
    },
  });

  const fallbackName = `ASR-Loans-${getExportDateStamp()}`;
  const baseName = customFilenamePrefix || fallbackName;
  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(baseName);
  doc.save(`${hasDateSuffix ? baseName : `${baseName}-${getExportDateStamp()}`}.pdf`);
}
