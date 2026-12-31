import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { Cheque } from '@/lib/types';
import { formatDisplayDate } from '@/components/ui/DatePicker';

const AUTO_LOAN_PLACEHOLDER_RE = /^CL-\d+$/i;

/**
 * Resolves a clean borrower/loan code for display and exports, hiding auto-generated
 * internal `CL-xxxx` placeholders when no custom loan code was specified.
 */
export function getDisplayLoanCode(
  loanCodeNo?: string | null,
  customerCodeNo?: string | null
): string | null {
  const loanCode = String(loanCodeNo || '').trim();
  const custCode = String(customerCodeNo || '').trim();
  if (loanCode && !AUTO_LOAN_PLACEHOLDER_RE.test(loanCode)) {
    return loanCode;
  }
  return custCode || null;
}

function getExportDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function getChequeCompanyAmounts(cheque: Cheque): Record<string, number> {
  const explicit = cheque.companySplits || {};
  if (Object.keys(explicit).length > 0) {
    const out: Record<string, number> = {};
    Object.entries(explicit).forEach(([code, val]) => {
      const amt = Math.round(Number(val) || 0);
      if (amt > 0) out[code.trim().toUpperCase()] = amt;
    });
    if (Object.keys(out).length > 0) return out;
  }
  const out: Record<string, number> = {};
  const baseAmt = Number(cheque.emiAmount ?? cheque.amount ?? 0);
  (cheque.loanSplits || []).forEach((sp) => {
    const amt = Math.round((baseAmt * Number(sp.splitPercent || 0)) / 100);
    if (amt > 0) out[sp.companyCode.trim().toUpperCase()] = amt;
  });
  return out;
}

function groupChequesByLoan(cheques: Cheque[]) {
  const map = new Map<string, Cheque[]>();
  for (const c of cheques) {
    const key = c.loanId || c.customerId || c.id;
    const list = map.get(key) || [];
    list.push(c);
    map.set(key, list);
  }
  return Array.from(map.entries()).map(([loanKey, items]) => {
    const sorted = [...items].sort(
      (a, b) => (a.seqNo || 0) - (b.seqNo || 0) || (a.depositDate || '').localeCompare(b.depositDate || '')
    );
    const first = sorted[0];
    const totalAmt = sorted.reduce((s, c) => s + Number(c.amount || 0), 0);
    const pendingCnt = sorted.filter((c) => c.status === 'Pending').length;
    const depositedCnt = sorted.filter((c) => c.status === 'Deposited').length;
    const displayCode = getDisplayLoanCode(first.loanCodeNo, first.customerCodeNo);
    const splitSummary =
      first.loanSplits && first.loanSplits.length > 0
        ? first.loanSplits.map((sp) => `${sp.companyCode} ${sp.splitPercent}%`).join(' / ')
        : '—';

    return {
      loanKey,
      loanId: first.loanId || '—',
      displayCode,
      customerName: first.customerName,
      customerPlace: first.customerPlace || '',
      splitSummary,
      totalAmt,
      pendingCnt,
      depositedCnt,
      cheques: sorted,
    };
  });
}

export async function exportChequesToExcel(
  cheques: Cheque[],
  dateRangeLabel?: string,
  isSelectionExport?: boolean
): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ASR GROUP';
  workbook.lastModifiedBy = 'ASR GROUP';
  workbook.created = new Date();
  workbook.modified = new Date();

  const ws = workbook.addWorksheet('CHEQUES REGISTER', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 4, activeCell: 'A5' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const sortedForExport = groupChequesByLoan(cheques).flatMap((g) => g.cheques);
  const enriched = sortedForExport.map((c) => ({
    cheque: c,
    splits: getChequeCompanyAmounts(c),
  }));

  const companyCodes = Array.from(
    new Set(enriched.flatMap((row) => Object.keys(row.splits)))
  );

  const totalCount = enriched.length;
  const totalAmount = enriched.reduce((s, r) => s + Number(r.cheque.amount || 0), 0);
  const pendingRows = enriched.filter((r) => r.cheque.status === 'Pending');
  const depositedRows = enriched.filter((r) => r.cheque.status === 'Deposited');
  const pendingAmt = pendingRows.reduce((s, r) => s + Number(r.cheque.amount || 0), 0);
  const depositedAmt = depositedRows.reduce((s, r) => s + Number(r.cheque.amount || 0), 0);

  const baseHeaders = [
    { header: 'S.NO', key: 'sno', width: 7, align: 'center' as const },
    { header: 'CHEQUE NO.', key: 'chequeNumber', width: 15, align: 'center' as const },
    { header: 'BORROWER NAME', key: 'customerName', width: 26, align: 'left' as const },
    { header: 'LOAN ID', key: 'loanId', width: 15, align: 'center' as const },
    { header: 'CODE', key: 'codeNo', width: 11, align: 'center' as const },
    { header: 'PLACE', key: 'place', width: 13, align: 'left' as const },
    { header: 'EMI', key: 'seqNo', width: 9, align: 'center' as const },
    { header: 'AMOUNT (INR)', key: 'amount', width: 17, align: 'right' as const },
    { header: 'DEPOSIT DATE', key: 'depositDate', width: 14, align: 'center' as const },
    { header: 'STATUS', key: 'status', width: 12, align: 'center' as const },
    { header: 'CLEARED DATE', key: 'depositedAt', width: 14, align: 'center' as const },
    ...companyCodes.map((code) => ({
      header: `${code} (INR)`,
      key: `co:${code}`,
      width: Math.max(14, code.length + 8),
      align: 'right' as const,
    })),
    { header: 'CONFIRMED BY', key: 'confirmedBy', width: 20, align: 'left' as const },
  ];

  const colCount = baseHeaders.length;
  baseHeaders.forEach((col, i) => {
    ws.getColumn(i + 1).width = col.width;
  });

  // Row 1: Executive Title Banner
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = 'ASR GROUP — CHEQUES DEPOSIT REGISTER';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  titleCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Subtitle & Summary KPI strip
  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  const scope = isSelectionExport ? 'Selected Export' : 'Filtered Export';
  subCell.value = `${scope}  |  Range: ${dateRangeLabel || 'All Dates'}  |  Total: ${totalCount} (₹${totalAmount.toLocaleString('en-IN')})  |  Pending: ${pendingRows.length} (₹${pendingAmt.toLocaleString('en-IN')})  |  Deposited: ${depositedRows.length} (₹${depositedAmt.toLocaleString('en-IN')})`;
  subCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF4B1D30' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF8F1' } };
  subCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 6;

  // Row 4: Table Headers
  const headerRow = ws.getRow(4);
  headerRow.height = 24;
  baseHeaders.forEach((col, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = { horizontal: col.align, vertical: 'middle' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FF8C2F4C' } },
      right: { style: 'thin', color: { argb: 'FF8C2F4C' } },
    };
  });

  // Data rows
  const startDataRow = 5;
  enriched.forEach(({ cheque, splits }, idx) => {
    const rowIdx = startDataRow + idx;
    const row = ws.getRow(rowIdx);
    row.height = 20;
    const displayCode = getDisplayLoanCode(cheque.loanCodeNo, cheque.customerCodeNo) || '—';
    const values: (string | number)[] = [
      idx + 1,
      cheque.chequeNumber ? `#${cheque.chequeNumber}` : 'Missing',
      cheque.customerName,
      cheque.loanId || '—',
      displayCode,
      cheque.customerPlace || '—',
      cheque.seqNo ? `EMI #${cheque.seqNo}` : '—',
      Math.round(Number(cheque.amount || 0)),
      cheque.depositDate ? formatDisplayDate(cheque.depositDate) : '—',
      cheque.status,
      cheque.depositedAt ? formatDisplayDate(cheque.depositedAt) : '—',
      ...companyCodes.map((code) => Math.round(splits[code] || 0)),
      cheque.depositedBy?.name || '—',
    ];

    const isEven = idx % 2 === 1;
    const isDeposited = cheque.status === 'Deposited';

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      const colDef = baseHeaders[colIdx];
      cell.value = val;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isEven ? 'FFFBF9F5' : 'FFFFFFFF' },
      };
      cell.alignment = { horizontal: colDef.align, vertical: 'middle' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };

      if (colDef.key === 'amount' || colDef.key.startsWith('co:')) {
        cell.numFmt = '₹#,##,##0';
        cell.font = { name: 'Calibri', size: 10, bold: colDef.key === 'amount', color: { argb: 'FF0F172A' } };
      }

      if (colDef.key === 'status') {
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: isDeposited ? 'FF047857' : 'FFB45309' },
        };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: isDeposited ? 'FFECFDF5' : 'FFFEF3C7' },
        };
      }

      if (colDef.key === 'chequeNumber' && !cheque.chequeNumber) {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
      }
    });
  });

  // Totals Footer Row
  const totalRowIdx = startDataRow + enriched.length;
  const endDataRow = Math.max(startDataRow, totalRowIdx - 1);
  const totalRow = ws.getRow(totalRowIdx);
  totalRow.height = 24;
  baseHeaders.forEach((col, i) => {
    const cell = totalRow.getCell(i + 1);
    const colLetter = ws.getColumn(i + 1).letter;
    if (i === 0) {
      cell.value = 'TOTAL';
    } else if (i === 2) {
      cell.value = `${totalCount} ${totalCount === 1 ? 'Cheque' : 'Cheques'}`;
    } else if (col.key === 'amount' || col.key.startsWith('co:')) {
      cell.value =
        enriched.length > 0
          ? { formula: `SUM(${colLetter}${startDataRow}:${colLetter}${endDataRow})` }
          : 0;
      cell.numFmt = '₹#,##,##0';
    } else {
      cell.value = '';
    }
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF701A35' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3ECE0' } };
    cell.alignment = { horizontal: col.align, vertical: 'middle' };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FF701A35' } },
      left: { style: 'thin', color: { argb: 'FFD8C7AA' } },
      right: { style: 'thin', color: { argb: 'FFD8C7AA' } },
    };
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ASR-Cheques-Register-${getExportDateStamp()}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportChequesToPDF(
  cheques: Cheque[],
  dateRangeLabel?: string,
  subtitleTag?: string
): void {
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

  const loanGroups = groupChequesByLoan(cheques);
  const totalCount = cheques.length;
  const totalAmt = cheques.reduce((s, c) => s + Number(c.amount || 0), 0);
  const pending = cheques.filter((c) => c.status === 'Pending');
  const deposited = cheques.filter((c) => c.status === 'Deposited');
  const pendingAmt = pending.reduce((s, c) => s + Number(c.amount || 0), 0);
  const depositedAmt = deposited.reduce((s, c) => s + Number(c.amount || 0), 0);

  // Top Executive Burgundy & Gold Banner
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
  doc.text('CHEQUES DEPOSIT & PRESENTATION REGISTER', marginX + 12, 47);

  const scopeLabel = subtitleTag
    ? `${subtitleTag} (${loanGroups.length} ${loanGroups.length === 1 ? 'Loan' : 'Loans'} · ${totalCount} ${totalCount === 1 ? 'Cheque' : 'Cheques'})`
    : `${loanGroups.length} ${loanGroups.length === 1 ? 'Loan' : 'Loans'} · ${totalCount} ${totalCount === 1 ? 'Cheque' : 'Cheques'}`;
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
    { label: 'LOAN FACILITIES & CHEQUES', value: `${loanGroups.length} ${loanGroups.length === 1 ? 'Loan' : 'Loans'} (${totalCount} Cheques)`, accent: [112, 26, 53] as [number, number, number] },
    { label: 'PENDING DEPOSITS', value: `${pending.length} (${pdfMoney(pendingAmt)})`, accent: [180, 125, 30] as [number, number, number] },
    { label: 'DEPOSITED IN BANK', value: `${deposited.length} (${pdfMoney(depositedAmt)})`, accent: [4, 120, 87] as [number, number, number] },
    { label: 'MISSING CHEQUE NOS.', value: `${pending.filter((c) => !c.chequeNumber?.trim()).length} Pending Entry`, accent: [126, 34, 206] as [number, number, number] },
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
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(kpi.label, cardX + 9, summaryY + 14);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(kpi.value, cardX + 9, summaryY + 29);
  });

  // Build loan-grouped table rows so every cheque clearly shows which customer & loan it belongs to
  const bodyRows: RowInput[] = [];
  let runningSno = 0;

  loanGroups.forEach((group, gIdx) => {
    const borrowerHeading = [
      `${gIdx + 1}. ${group.customerName}`,
      group.displayCode ? `[${group.displayCode}]` : '',
      group.customerPlace || '',
    ]
      .filter(Boolean)
      .join(' ');
    const loanTag = `Loan: ${group.loanId}  ·  ${group.cheques.length} ${group.cheques.length === 1 ? 'Cheque' : 'Cheques'}  ·  Total: ${pdfMoney(group.totalAmt)}  ·  Split: ${group.splitSummary}`;

    bodyRows.push([
      {
        content: `${borrowerHeading}     |     ${loanTag}`,
        colSpan: 9,
        styles: {
          fillColor: [244, 237, 224],
          textColor: [92, 20, 43],
          fontStyle: 'bold',
          fontSize: 8,
          halign: 'left',
          cellPadding: { top: 5.5, right: 7, bottom: 5.5, left: 7 },
        },
      },
    ]);

    group.cheques.forEach((c) => {
      runningSno++;
      const splitsMap = getChequeCompanyAmounts(c);
      const splitSummary =
        Object.keys(splitsMap).length > 0
          ? Object.entries(splitsMap)
              .map(([co, amt]) => `${co}: INR ${amt.toLocaleString('en-IN')}`)
              .join(' | ')
          : '—';

      bodyRows.push([
        runningSno,
        c.loanId || '—',
        c.chequeNumber ? `#${c.chequeNumber}` : 'Missing Chq #',
        c.seqNo ? `EMI #${c.seqNo}` : '—',
        c.dueDate ? formatDisplayDate(c.dueDate) : '—',
        c.depositDate ? formatDisplayDate(c.depositDate) : '—',
        pdfMoney(c.amount),
        splitSummary,
        `${c.status}${c.depositedAt ? ` (${formatDisplayDate(c.depositedAt)})` : ''}`,
      ]);
    });
  });

  autoTable(doc, {
    startY: summaryY + summaryH + 12,
    margin: { left: marginX, right: marginX, bottom: 28 },
    head: [[
      '#',
      'Loan ID',
      'Cheque No.',
      'EMI',
      'Due Date',
      'Deposit Date',
      'Amount',
      'Company Splits',
      'Status / Cleared',
    ]],
    body: bodyRows,
    foot: [[
      '',
      'TOTAL',
      `${loanGroups.length} Loans`,
      `${totalCount} Chqs`,
      '',
      '',
      pdfMoney(totalAmt),
      `Pending: ${pdfMoney(pendingAmt)}  |  Cleared: ${pdfMoney(depositedAmt)}`,
      '',
    ]],
    showFoot: 'lastPage',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 4.5, right: 5, bottom: 4.5, left: 5 },
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.4,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [112, 26, 53],
      textColor: [238, 216, 161],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    footStyles: {
      fillColor: [243, 236, 224],
      textColor: [112, 26, 53],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    alternateRowStyles: {
      fillColor: [252, 250, 247],
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 74, halign: 'center' },
      2: { cellWidth: 68, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 44, halign: 'center' },
      4: { cellWidth: 64, halign: 'center' },
      5: { cellWidth: 66, halign: 'center' },
      6: { cellWidth: 74, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 92, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.raw && !Array.isArray(data.row.raw)) return;
      if (data.section === 'body' && data.column.index === 8) {
        const val = String(data.cell.raw || '');
        if (val.startsWith('Deposited')) {
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fillColor = [236, 253, 245];
        } else if (val.startsWith('Pending')) {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fillColor = [254, 243, 199];
        }
      }
      if (data.section === 'body' && data.column.index === 2 && String(data.cell.raw).startsWith('Missing')) {
        data.cell.styles.textColor = [180, 83, 9];
      }
    },
    didDrawPage: (data) => {
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'ASR GROUP · Cheques Presentation & Deposit Ledger',
        marginX,
        pageHeight - 12
      );
      doc.text(
        `Page ${data.pageNumber} of ${doc.getNumberOfPages()}`,
        pageWidth - marginX,
        pageHeight - 12,
        { align: 'right' }
      );
    },
  });

  doc.save(`ASR-Cheques-Register-${getExportDateStamp()}.pdf`);
}
