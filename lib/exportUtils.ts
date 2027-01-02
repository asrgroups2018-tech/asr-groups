export function exportToCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const csvContent = [
    headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(','),
    ...rows.map((row) =>
      row
        .map((cell) => {
          const cellStr = cell === null || cell === undefined ? '' : String(cell);
          return `"${cellStr.replace(/"/g, '""')}"`;
        })
        .join(',')
    ),
  ].join('\r\n');

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filename}_${timestamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function printTablePDF(title: string, headers: string[], rows: (string | number)[][]) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) return;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title} - ASR GROUP</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            padding: 24px;
            color: #1a1a1a;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 2px solid #831843;
            padding-bottom: 12px;
            margin-bottom: 20px;
          }
          .title {
            font-size: 20px;
            font-weight: bold;
            color: #831843;
          }
          .meta {
            font-size: 12px;
            color: #666;
            text-align: right;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 11px;
          }
          th {
            background-color: #f9f6f0;
            color: #4a0422;
            text-align: left;
            padding: 8px 10px;
            border: 1px solid #e5e0d5;
            font-weight: 600;
          }
          td {
            padding: 8px 10px;
            border: 1px solid #e5e0d5;
          }
          tr:nth-child(even) {
            background-color: #fafafa;
          }
          .footer {
            margin-top: 24px;
            font-size: 10px;
            color: #888;
            border-top: 1px solid #ddd;
            padding-top: 8px;
            display: flex;
            justify-content: space-between;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="title">ASR GROUP — ${title}</div>
          </div>
          <div class="meta">
            <div>Generated: ${new Date().toLocaleString('en-IN')}</div>
            <div>Confidential & Proprietary</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              ${headers.map((h) => `<th>${h}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                (row) => `
              <tr>
                ${row.map((c) => `<td>${c ?? ''}</td>`).join('')}
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
        <div class="footer">
          <span>ASR GROUP</span>
          <span>Page 1 of 1</span>
        </div>
        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
    </html>
  `;

  printWindow.document.write(html);
  printWindow.document.close();
}

export interface CustomerInstallmentExport {
  loanCode: string;
  seqNo: number | string;
  dueDate: string;
  amountDue: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
  recdDate: string;
  followUpDate: string;
  paymentMode: string;
  chqNo: string;
  isPaid: boolean;
  isPartial: boolean;
  isOverdue: boolean;
}

export interface CustomerSplitExport {
  code: string;
  percent: number;
  amount: number;
}

export interface CustomerLoanExport {
  loanId: string;
  codeNo: string;
  place: string;
  startDate: string;
  frequency: string;
  status: string;
  companiesLabel: string;
  splits?: CustomerSplitExport[];
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  nextDueDate: string;
  installments: CustomerInstallmentExport[];
}

export interface CustomerExcelExportRow {
  id: string;
  codeNo?: string | null;
  name: string;
  place?: string | null;
  phone?: string | null;
  address?: string | null;
  aadhaarNumber?: string | null;
  panNumber?: string | null;
  bankAccountName?: string | null;
  bankName?: string | null;
  bankBranch?: string | null;
  bankAccountNumber?: string | null;
  ifscCode?: string | null;
  micrCode?: string | null;
  upiId?: string | null;
  notes?: string | null;
  totalBorrowed: number;
  totalPaid?: number;
  totalBalanceDue?: number;
  closingBalance: number;
  activeLoansCount: number;
  totalLoansCount?: number;
  companySplitsSummary?: CustomerSplitExport[];
  loans?: CustomerLoanExport[];
}

function getExportDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function buildCustomerExportFilename(
  rows: CustomerExcelExportRow[],
  isSelectionExport: boolean
): string {
  const dateStamp = getExportDateStamp();
  if (isSelectionExport) {
    if (rows.length === 1) {
      const safeName = String(rows[0].name || 'Customer')
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24);
      return `ASR-${safeName || 'Customer'}-${dateStamp}`;
    }
    return `ASR-Selected-Customers-${dateStamp}`;
  }
  return `ASR-Customers-${dateStamp}`;
}

/** Exports customers with KYC, Banking, Loans & Full EMI Due-Date Schedule to multi-sheet Excel (.xlsx). */
export async function exportCustomersToExcel(
  rows: CustomerExcelExportRow[],
  filenamePrefix = 'ASR-Customers',
  subtitleTag?: string
) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ASR GROUP';
  workbook.lastModifiedBy = 'ASR GROUP';
  workbook.created = new Date();
  workbook.modified = new Date();

  const totalBorrowed = rows.reduce((sum, r) => sum + (Number(r.totalBorrowed) || 0), 0);
  const totalPaidAll = rows.reduce((sum, r) => sum + (Number(r.totalPaid) || 0), 0);
  const totalBalAll = rows.reduce((sum, r) => sum + (Number(r.totalBalanceDue ?? Math.max(0, (Number(r.totalBorrowed) || 0) - (Number(r.totalPaid) || 0))) || 0), 0);
  const totalClosing = rows.reduce((sum, r) => sum + (Number(r.closingBalance) || 0), 0);
  const totalLoans = rows.reduce(
    (sum, r) => sum + Number(r.totalLoansCount ?? (r.loans && r.loans.length > 0 ? r.loans.length : r.activeLoansCount) ?? 0),
    0
  );

  // ── Sheet 1: Customer Registry (Profile, KYC, Banking, Borrowed, Paid & Balance Due) ──
  const ws = workbook.addWorksheet('Customer Registry', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const headers = [
    'Code No',
    'Customer Name',
    'Place / Region',
    'Mobile Number',
    'Address',
    'Aadhaar No',
    'PAN Card',
    'Account Holder',
    'Bank Name',
    'Branch',
    'Account Number',
    'IFSC Code',
    'MICR Code',
    'UPI ID',
    'Total Borrowed (INR)',
    'Total Paid (INR)',
    'Balance Due (INR)',
    'Closing Ledger (INR)',
    'Total Loans',
    'Company Splits (% & INR)',
    'Notes',
  ];

  const colCount = headers.length;

  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell('A1');
  titleCell.value = 'ASR GROUP — CUSTOMER PROFILE, KYC, BANKING & LOAN BALANCE REGISTRY';
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  ws.mergeCells(2, 1, 2, colCount);
  const subtitleCell = ws.getCell('A2');
  subtitleCell.value = `Exported ${new Date().toLocaleString('en-IN')}${subtitleTag ? `   •   ${subtitleTag}` : ''}   •   ${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'}   •   Borrowed: ₹${totalBorrowed.toLocaleString('en-IN')}   •   Paid: ₹${totalPaidAll.toLocaleString('en-IN')}   •   Balance Due: ₹${totalBalAll.toLocaleString('en-IN')}`;
  subtitleCell.font = { name: 'Calibri', size: 10, italic: true, bold: true, color: { argb: 'FF701A35' } };
  subtitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  subtitleCell.border = { bottom: { style: 'thin', color: { argb: 'FFC5A059' } } };
  ws.getRow(2).height = 22;

  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  const colAligns: Array<'left' | 'center' | 'right'> = [
    'center', 'left', 'left', 'left', 'left', 'center', 'center',
    'left', 'left', 'left', 'left', 'center', 'center', 'left',
    'right', 'right', 'right', 'right', 'center', 'left', 'left',
  ];

  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
    cell.alignment = { vertical: 'middle', horizontal: colAligns[idx] };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FF8B3654' } },
      right: { style: 'thin', color: { argb: 'FF8B3654' } },
    };
  });

  const firstDataRow = 4;
  rows.forEach((r, idx) => {
    const rowNum = firstDataRow + idx;
    const row = ws.getRow(rowNum);
    const custSplits = r.companySplitsSummary || [];
    row.height = Math.max(24, custSplits.length * 14 + 6);
    const isEven = idx % 2 === 1;
    const baseFill = isEven ? 'FFFAF7F1' : 'FFFFFFFF';
    const paidVal = Number(r.totalPaid) || 0;
    const balVal = Number(r.totalBalanceDue ?? Math.max(0, (Number(r.totalBorrowed) || 0) - paidVal)) || 0;
    const splitCellText = custSplits.length > 0
      ? custSplits.map((sp) => `${sp.code} ${sp.percent}% (₹${Math.round(sp.amount).toLocaleString('en-IN')})`).join('\n')
      : '—';

    const values: (string | number)[] = [
      r.codeNo || r.id,
      r.name,
      r.place || 'CHENNAI',
      r.phone || '—',
      r.address || '—',
      r.aadhaarNumber || '—',
      r.panNumber || '—',
      r.bankAccountName || '—',
      r.bankName || '—',
      r.bankBranch || '—',
      r.bankAccountNumber || '—',
      r.ifscCode || '—',
      r.micrCode || '—',
      r.upiId || '—',
      Number(r.totalBorrowed) || 0,
      paidVal,
      balVal,
      Number(r.closingBalance) || 0,
      Number(r.totalLoansCount ?? (r.loans && r.loans.length > 0 ? r.loans.length : r.activeLoansCount) ?? 0),
      splitCellText,
      r.notes || '—',
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: colAligns[colIdx], wrapText: colIdx === 19 || colIdx === 20 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        left: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        right: { style: 'thin', color: { argb: 'FFE5DDD0' } },
      };

      let fillArgb = baseFill;
      let fontColor = 'FF1E293B';
      let isBold = false;

      if (colIdx === 0) {
        fillArgb = r.codeNo ? 'FFFFFBEB' : baseFill;
        fontColor = r.codeNo ? 'FF92400E' : 'FF475569';
        isBold = Boolean(r.codeNo);
      } else if (colIdx === 1) {
        fontColor = 'FF701A35';
        isBold = true;
      } else if (colIdx === 14 || colIdx === 15 || colIdx === 16 || colIdx === 17) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        isBold = amt > 0 || colIdx === 16;
        if (colIdx === 15) fontColor = amt > 0 ? 'FF047857' : 'FF94A3B8';
        else if (colIdx === 16) fontColor = amt > 0 ? 'FFBE123C' : 'FF047857';
        else if (colIdx === 17) fontColor = amt > 0 ? 'FF1D4ED8' : 'FF94A3B8';
        else fontColor = amt > 0 ? 'FF0F172A' : 'FF94A3B8';
      } else if (colIdx === 18) {
        const cnt = Number(val) || 0;
        fontColor = cnt > 0 ? 'FF047857' : 'FF94A3B8';
        isBold = cnt > 0;
      } else if (colIdx === 19 && val !== '—') {
        fontColor = 'FF701A35';
        isBold = true;
      } else if (val === '—') {
        fontColor = 'FF94A3B8';
      }

      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
      cell.font = { name: 'Calibri', size: 10, bold: isBold, color: { argb: fontColor } };
    });
  });

  const lastDataRow = Math.max(firstDataRow, firstDataRow + rows.length - 1);
  ws.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: lastDataRow, column: colCount },
  };

  const footerRowNum = firstDataRow + rows.length;
  const footerRow = ws.getRow(footerRowNum);
  footerRow.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = footerRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: colAligns[c - 1] };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF701A35' } },
      bottom: { style: 'medium', color: { argb: 'FF701A35' } },
      left: { style: 'thin', color: { argb: 'FFD6C396' } },
      right: { style: 'thin', color: { argb: 'FFD6C396' } },
    };
  }
  footerRow.getCell(1).value = `TOTAL (${rows.length})`;
  footerRow.getCell(2).value = `${rows.length} ${rows.length === 1 ? 'Borrower' : 'Borrowers'}`;
  if (rows.length > 0) {
    footerRow.getCell(15).value = { formula: `SUM(O${firstDataRow}:O${lastDataRow})`, result: totalBorrowed };
    footerRow.getCell(16).value = { formula: `SUM(P${firstDataRow}:P${lastDataRow})`, result: totalPaidAll };
    footerRow.getCell(17).value = { formula: `SUM(Q${firstDataRow}:Q${lastDataRow})`, result: totalBalAll };
    footerRow.getCell(18).value = { formula: `SUM(R${firstDataRow}:R${lastDataRow})`, result: totalClosing };
    footerRow.getCell(19).value = { formula: `SUM(S${firstDataRow}:S${lastDataRow})`, result: totalLoans };
  }
  [15, 16, 17, 18].forEach((c) => {
    footerRow.getCell(c).numFmt = '"₹"#,##0';
  });

  [14, 26, 16, 17, 26, 16, 14, 20, 18, 16, 20, 14, 13, 20, 19, 18, 19, 19, 13, 30, 24].forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // ── Sheet 2: Loan Contracts Summary ──
  const wsLoans = workbook.addWorksheet('Loan Contracts', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });
  const flatLoans = rows.flatMap((c) => (c.loans || []).map((l) => ({ c, l })));
  const loanHeaders = [
    'Client Code', 'Customer Name', 'Loan Code', 'Place / City', 'Start Date',
    'Frequency', 'EMIs (Paid/Total)', 'Funding Companies (% & ₹)', 'Total Loan (INR)', 'Paid (INR)',
    'Balance Due (INR)', 'Next Due Date', 'Status',
  ];
  wsLoans.mergeCells(1, 1, 1, loanHeaders.length);
  wsLoans.getCell('A1').value = 'ASR GROUP — BORROWER LOAN CONTRACTS & SUMMARY';
  wsLoans.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  wsLoans.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  wsLoans.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsLoans.getRow(1).height = 28;

  wsLoans.mergeCells(2, 1, 2, loanHeaders.length);
  wsLoans.getCell('A2').value = `${flatLoans.length} Loan Contracts across ${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'}`;
  wsLoans.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
  wsLoans.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
  wsLoans.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsLoans.getRow(2).height = 22;

  const loanHeaderRow = wsLoans.getRow(3);
  loanHeaderRow.height = 26;
  const loanAligns: Array<'left' | 'center' | 'right'> = [
    'center', 'left', 'center', 'left', 'center', 'center', 'center', 'left', 'right', 'right', 'right', 'center', 'center',
  ];
  loanHeaders.forEach((h, idx) => {
    const cell = loanHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: loanAligns[idx] };
    cell.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
  });

  flatLoans.forEach(({ c, l }, idx) => {
    const r = wsLoans.getRow(4 + idx);
    const loanSplits = l.splits || [];
    r.height = Math.max(22, loanSplits.length * 14 + 6);
    const paidEmiCnt = l.installments.filter((e) => e.isPaid).length;
    const excelSplitsLabel = loanSplits.length > 0
      ? loanSplits.map((sp) => `${sp.code} ${sp.percent}% (₹${Math.round(sp.amount).toLocaleString('en-IN')})`).join('\n')
      : l.companiesLabel || '—';
    const vals: (string | number)[] = [
      c.codeNo || c.id, c.name, l.codeNo || l.loanId, l.place || '—',
      l.startDate || '—', l.frequency, `${paidEmiCnt} / ${l.installments.length}`, excelSplitsLabel,
      l.totalAmount, l.paidAmount, l.balanceDue, l.nextDueDate || '—', l.status,
    ];
    vals.forEach((val, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: loanAligns[cIdx], wrapText: cIdx === 7 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFFAF7F1' : 'FFFFFFFF' } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } }, left: { style: 'thin', color: { argb: 'FFE5DDD0' } }, right: { style: 'thin', color: { argb: 'FFE5DDD0' } } };
      if (cIdx === 8 || cIdx === 9 || cIdx === 10) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        cell.font = {
          name: 'Calibri', size: 10, bold: true,
          color: { argb: cIdx === 9 && amt > 0 ? 'FF047857' : cIdx === 10 ? (amt > 0 ? 'FFBE123C' : 'FF047857') : 'FF0F172A' },
        };
      } else {
        cell.font = { name: 'Calibri', size: 10, bold: cIdx === 1 || cIdx === 2 || cIdx === 7, color: { argb: cIdx === 1 || cIdx === 7 ? 'FF701A35' : 'FF334155' } };
      }
    });
  });

  const loanFoot = wsLoans.getRow(4 + flatLoans.length);
  loanFoot.height = 25;
  for (let i = 1; i <= loanHeaders.length; i++) {
    const cell = loanFoot.getCell(i);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: loanAligns[i - 1] };
    cell.border = { top: { style: 'medium', color: { argb: 'FF701A35' } }, bottom: { style: 'medium', color: { argb: 'FF701A35' } } };
  }
  loanFoot.getCell(1).value = 'TOTAL';
  loanFoot.getCell(2).value = `${flatLoans.length} Contracts`;
  if (flatLoans.length > 0) {
    const endL = 3 + flatLoans.length;
    loanFoot.getCell(9).value = { formula: `SUM(I4:I${endL})`, result: flatLoans.reduce((s, x) => s + x.l.totalAmount, 0) };
    loanFoot.getCell(10).value = { formula: `SUM(J4:J${endL})`, result: flatLoans.reduce((s, x) => s + x.l.paidAmount, 0) };
    loanFoot.getCell(11).value = { formula: `SUM(K4:K${endL})`, result: flatLoans.reduce((s, x) => s + x.l.balanceDue, 0) };
  }
  [9, 10, 11].forEach((c) => { loanFoot.getCell(c).numFmt = '"₹"#,##0'; });
  [14, 26, 13, 14, 13, 12, 16, 32, 18, 17, 18, 14, 12].forEach((w, i) => { wsLoans.getColumn(i + 1).width = w; });

  // ── Sheet 3: EMI Due-Date Schedule ──
  const wsEmis = workbook.addWorksheet('EMI Schedule & Due Dates', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });
  const flatEmis = rows.flatMap((c) =>
    (c.loans || []).flatMap((l) => l.installments.map((inst) => ({ c, l, inst })))
  );
  const emiHeaders = [
    'Client Code', 'Customer Name', 'Loan Code', 'EMI #', 'Due Date',
    'EMI Amount (INR)', 'Paid (INR)', 'Balance Due (INR)', 'Status',
    'Recd Date', 'Follow-Up Date', 'Mode / Chq No',
  ];
  wsEmis.mergeCells(1, 1, 1, emiHeaders.length);
  wsEmis.getCell('A1').value = 'ASR GROUP — CUSTOMER INSTALLMENT SCHEDULE & DUE DATES';
  wsEmis.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  wsEmis.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  wsEmis.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsEmis.getRow(1).height = 28;

  wsEmis.mergeCells(2, 1, 2, emiHeaders.length);
  wsEmis.getCell('A2').value = `${flatEmis.length} Scheduled EMIs across ${flatLoans.length} Contracts`;
  wsEmis.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
  wsEmis.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
  wsEmis.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsEmis.getRow(2).height = 22;

  const emiHeaderRow = wsEmis.getRow(3);
  emiHeaderRow.height = 26;
  const emiAligns: Array<'left' | 'center' | 'right'> = [
    'center', 'left', 'center', 'center', 'center', 'right', 'right', 'right', 'center', 'center', 'center', 'left',
  ];
  emiHeaders.forEach((h, idx) => {
    const cell = emiHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: emiAligns[idx] };
    cell.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
  });

  flatEmis.forEach(({ c, l, inst }, idx) => {
    const r = wsEmis.getRow(4 + idx);
    r.height = 21;
    const modeStr = inst.chqNo && inst.chqNo !== '—' ? `${inst.paymentMode} · ${inst.chqNo}` : inst.paymentMode || '—';
    const vals: (string | number)[] = [
      c.codeNo || c.id, c.name, l.codeNo || l.loanId, `#${inst.seqNo}`, inst.dueDate || '—',
      inst.amountDue, inst.paidAmount, inst.balanceDue, inst.status,
      inst.recdDate || '—', inst.followUpDate || '—', modeStr,
    ];
    vals.forEach((val, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: emiAligns[cIdx] };
      const rowFill = inst.isPaid ? 'FFECFDF5' : inst.isPartial ? 'FFEFF6FF' : inst.isOverdue ? 'FFFFF1F2' : (idx % 2 === 1 ? 'FFFAF7F1' : 'FFFFFFFF');
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } }, left: { style: 'thin', color: { argb: 'FFE5DDD0' } }, right: { style: 'thin', color: { argb: 'FFE5DDD0' } } };
      if (cIdx === 5 || cIdx === 6 || cIdx === 7) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        cell.font = {
          name: 'Calibri', size: 10, bold: true,
          color: { argb: cIdx === 6 && amt > 0 ? 'FF047857' : cIdx === 7 ? (amt > 0 ? 'FFBE123C' : 'FF047857') : 'FF0F172A' },
        };
      } else {
        cell.font = { name: 'Calibri', size: 10, bold: cIdx === 1 || cIdx === 8, color: { argb: cIdx === 1 ? 'FF701A35' : 'FF334155' } };
      }
    });
  });

  const emiFoot = wsEmis.getRow(4 + flatEmis.length);
  emiFoot.height = 25;
  for (let i = 1; i <= emiHeaders.length; i++) {
    const cell = emiFoot.getCell(i);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: emiAligns[i - 1] };
    cell.border = { top: { style: 'medium', color: { argb: 'FF701A35' } }, bottom: { style: 'medium', color: { argb: 'FF701A35' } } };
  }
  emiFoot.getCell(1).value = 'TOTAL';
  emiFoot.getCell(2).value = `${flatEmis.length} EMIs`;
  if (flatEmis.length > 0) {
    const endE = 3 + flatEmis.length;
    emiFoot.getCell(6).value = { formula: `SUM(F4:F${endE})`, result: flatEmis.reduce((s, x) => s + x.inst.amountDue, 0) };
    emiFoot.getCell(7).value = { formula: `SUM(G4:G${endE})`, result: flatEmis.reduce((s, x) => s + x.inst.paidAmount, 0) };
    emiFoot.getCell(8).value = { formula: `SUM(H4:H${endE})`, result: flatEmis.reduce((s, x) => s + x.inst.balanceDue, 0) };
  }
  [6, 7, 8].forEach((c) => { emiFoot.getCell(c).numFmt = '"₹"#,##0'; });
  [14, 26, 13, 8, 13, 18, 16, 18, 12, 13, 15, 22].forEach((w, i) => { wsEmis.getColumn(i + 1).width = w; });

  const buffer = await workbook.xlsx.writeBuffer();
  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(filenamePrefix);
  const finalName = hasDateSuffix ? filenamePrefix : `${filenamePrefix}-${getExportDateStamp()}`;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${finalName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Exports selected or filtered customers with complete Profile, KYC, Banking, Loans & EMI Due Dates to PDF. */
export async function exportCustomersToPDF(
  rows: CustomerExcelExportRow[],
  filenamePrefix = 'ASR-Customers',
  subtitleTag?: string
) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new JsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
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

  const drawBanner = (title: string, rightTop: string, rightSub: string) => {
    doc.setFillColor(92, 20, 43);
    doc.rect(0, 0, pageWidth, 62, 'F');
    doc.setFillColor(197, 160, 89);
    doc.rect(0, 62, pageWidth, 2.5, 'F');

    doc.setFillColor(197, 160, 89);
    doc.roundedRect(marginX, 15, 4, 32, 2, 2, 'F');

    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(238, 216, 161);
    doc.text('ASR GROUP', marginX + 12, 29);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text(title, marginX + 12, 45);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(238, 216, 161);
    doc.text(rightTop, pageWidth - marginX, 27, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(226, 232, 240);
    doc.text(rightSub, pageWidth - marginX, 43, { align: 'right' });
  };

  const drawFooter = (pageNum: number) => {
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
    doc.text('Confidential Customer & Repayment Schedule Dossier', marginX + 54, pageHeight - 12);
    doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, { align: 'right' });
  };

  const drawKpiRow = (
    y: number,
    kpis: { label: string; value: string; sub?: string; accent: [number, number, number] }[]
  ) => {
    const h = 40;
    const gap = 10;
    const cardW = (pageWidth - marginX * 2 - gap * 3) / 4;
    kpis.forEach((kpi, idx) => {
      const cardX = marginX + idx * (cardW + gap);
      doc.setFillColor(251, 248, 241);
      doc.setDrawColor(219, 204, 173);
      doc.setLineWidth(0.6);
      doc.roundedRect(cardX, y, cardW, h, 4, 4, 'FD');

      doc.setFillColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
      doc.roundedRect(cardX, y, cardW, 2.5, 1.5, 1.5, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(kpi.label, cardX + 9, y + 13);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.2);
      doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
      doc.text(kpi.value, cardX + 9, y + 26);

      if (kpi.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(100, 116, 139);
        doc.text(kpi.sub, cardX + 9, y + 35);
      }
    });
    return y + h;
  };

  const renderCustomerDossier = (c: CustomerExcelExportRow, addPageFirst: boolean) => {
    if (addPageFirst) doc.addPage();
    const custPaid = Number(c.totalPaid) || 0;
    const custBal = Number(c.totalBalanceDue ?? Math.max(0, (Number(c.totalBorrowed) || 0) - custPaid)) || 0;
    const custLoans = c.loans || [];
    const allCustEmis = custLoans.flatMap((l) => l.installments);

    drawBanner(
      `${c.name.toUpperCase()} (${c.codeNo || c.id}) — DETAILED CUSTOMER STATEMENT`,
      c.place || 'CHENNAI',
      `Generated ${generatedStr}`
    );

    let cursorY = drawKpiRow(73, [
      {
        label: 'TOTAL BORROWED',
        value: pdfMoney(c.totalBorrowed),
        sub: `${custLoans.length} ${(custLoans.length === 1) ? 'Loan' : 'Loans'} (${c.activeLoansCount} Active)`,
        accent: [112, 26, 53],
      },
      {
        label: 'TOTAL PAID / COLLECTED',
        value: pdfMoney(custPaid),
        sub: c.totalBorrowed > 0 ? `${Math.round((custPaid / c.totalBorrowed) * 100)}% repaid` : 'No payments yet',
        accent: [4, 120, 87],
      },
      {
        label: 'PENDING BALANCE DUE',
        value: pdfMoney(custBal),
        sub: custBal === 0 ? 'All dues settled' : `${allCustEmis.filter((e) => !e.isPaid).length} EMIs remaining`,
        accent: custBal > 0 ? [190, 18, 60] : [4, 120, 87],
      },
      {
        label: 'LEDGER CLOSING BAL',
        value: pdfMoney(c.closingBalance),
        sub: c.phone ? `Phone: ${c.phone}` : 'Borrower Profile',
        accent: [29, 78, 216],
      },
    ]);

    // Section 1: Customer Profile & KYC Details Table
    cursorY += 10;
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 70, bottom: 34 },
      head: [[{ content: 'CUSTOMER PROFILE, CONTACT & KYC DETAILS', colSpan: 4 }]],
      body: [
        ['Customer Name', c.name || '—', 'Code / ID', c.codeNo || c.id],
        ['Place / Region', c.place || 'CHENNAI', 'Mobile Number', c.phone || '—'],
        ['Aadhaar Number', c.aadhaarNumber || '—', 'PAN Card Number', c.panNumber || '—'],
        ['Registered Address', c.address || '—', 'Notes / Remarks', c.notes || '—'],
      ],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.4, cellPadding: { top: 4, right: 5, bottom: 4, left: 5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
      headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.6 },
      columnStyles: {
        0: { cellWidth: 108, fontStyle: 'bold', fillColor: [248, 243, 233], textColor: [92, 20, 43] },
        1: { cellWidth: 287, fontStyle: 'bold' },
        2: { cellWidth: 108, fontStyle: 'bold', fillColor: [248, 243, 233], textColor: [92, 20, 43] },
        3: { cellWidth: 287, fontStyle: 'bold' },
      },
      didDrawPage: (d) => drawFooter(d.pageNumber),
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 80) + 8;

    // Section 2: Bank Account & UPI Details
    const bankBranch = [c.bankName, c.bankBranch].filter(Boolean).join(' · ') || '—';
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 70, bottom: 34 },
      head: [[{ content: 'BANK ACCOUNT & UPI DETAILS', colSpan: 6 }], ['Account Holder', 'Bank & Branch', 'Account Number', 'IFSC Code', 'MICR Code', 'UPI ID']],
      body: [[
        c.bankAccountName || '—',
        bankBranch,
        c.bankAccountNumber || '—',
        c.ifscCode || '—',
        c.micrCode || '—',
        c.upiId || '—',
      ]],
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.4, cellPadding: { top: 4, right: 5, bottom: 4, left: 5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
      headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.4 },
      columnStyles: {
        0: { cellWidth: 138, fontStyle: 'bold' },
        1: { cellWidth: 162 },
        2: { cellWidth: 132, fontStyle: 'bold' },
        3: { cellWidth: 102, fontStyle: 'bold' },
        4: { cellWidth: 94 },
        5: { cellWidth: 'auto' },
      },
      didDrawPage: (d) => drawFooter(d.pageNumber),
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 50) + 8;

    // Section 3: Loan Contracts Summary
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 70, bottom: 34 },
      head: [[{ content: `LOAN FACILITIES SUMMARY (${custLoans.length} ${custLoans.length === 1 ? 'Loan Bought' : 'Loans Bought'})`, colSpan: 11 }], [
        '#', 'Loan Code', 'Start Date', 'Freq', 'EMIs', 'Funding Companies (% & INR)', 'Facility Total', 'Paid', 'Balance Due', 'Next Due Date', 'Status',
      ]],
      body: custLoans.length > 0
        ? custLoans.map((l, idx) => {
            const paidEmiCnt = l.installments.filter((e) => e.isPaid).length;
            const splitLines = l.splits && l.splits.length > 0
              ? l.splits.map((sp) => `${sp.code} ${sp.percent}% (INR ${Math.round(sp.amount).toLocaleString('en-IN')})`).join('\n')
              : l.companiesLabel || '—';
            return [
              String(idx + 1),
              l.codeNo || l.loanId,
              l.startDate || '—',
              l.frequency,
              `${paidEmiCnt}/${l.installments.length}`,
              splitLines,
              pdfNum(l.totalAmount),
              pdfNum(l.paidAmount),
              l.balanceDue === 0 ? '0' : pdfNum(l.balanceDue),
              l.nextDueDate || '—',
              l.status,
            ];
          })
        : [[{ content: 'No loan contracts linked to this customer.', colSpan: 11, styles: { halign: 'center', fontStyle: 'italic' } }]],
      foot: custLoans.length > 0
        ? [[
            '', '', `TOTAL (${custLoans.length} Loans)`, '', `${allCustEmis.filter((e) => e.isPaid).length}/${allCustEmis.length}`, '',
            pdfNum(custLoans.reduce((s, l) => s + l.totalAmount, 0)),
            pdfNum(custLoans.reduce((s, l) => s + l.paidAmount, 0)),
            pdfNum(custLoans.reduce((s, l) => s + l.balanceDue, 0)),
            '', '',
          ]]
        : undefined,
      showFoot: 'lastPage',
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.3, cellPadding: { top: 4, right: 4, bottom: 4, left: 4 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
      headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.3 },
      footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.5 },
      alternateRowStyles: { fillColor: [251, 248, 242] },
      columnStyles: {
        0: { cellWidth: 20, halign: 'center' },
        1: { cellWidth: 56, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 58, halign: 'center' },
        3: { cellWidth: 48, halign: 'center' },
        4: { cellWidth: 38, halign: 'center', fontStyle: 'bold' },
        5: { cellWidth: 168 },
        6: { cellWidth: 74, halign: 'right', fontStyle: 'bold' },
        7: { cellWidth: 72, halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] },
        8: { cellWidth: 78, halign: 'right', fontStyle: 'bold' },
        9: { cellWidth: 64, halign: 'center' },
        10: { cellWidth: 'auto', halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        const col = hookData.column.index;
        if ((hookData.section === 'head' && hookData.row.index === 1) || hookData.section === 'foot') {
          if ([0, 1, 2, 3, 4, 9, 10].includes(col)) hookData.cell.styles.halign = 'center';
          if ([6, 7, 8].includes(col)) hookData.cell.styles.halign = 'right';
        }
        if (hookData.section === 'body' && custLoans.length > 0 && col === 8) {
          const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
          hookData.cell.styles.textColor = v > 0 ? [190, 18, 60] : [4, 120, 87];
        }
      },
      didDrawPage: (d) => drawFooter(d.pageNumber),
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 60) + 10;

    // Section 4: Dedicated Repayment Schedule & Due Dates Table per Loan Bought
    custLoans.forEach((loan, lIdx) => {
      const lInsts = loan.installments || [];
      const paidCnt = lInsts.filter((e) => e.isPaid).length;
      const loanBanner = `LOAN ${lIdx + 1} OF ${custLoans.length} · ${loan.codeNo || loan.loanId}   |   COMPANIES: ${loan.companiesLabel || '—'}   |   TOTAL: ${pdfMoney(loan.totalAmount)}   |   PAID: ${pdfMoney(loan.paidAmount)}   |   BALANCE: ${pdfMoney(loan.balanceDue)}   |   STATUS: ${loan.status.toUpperCase()}`;

      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 70, bottom: 34 },
        head: [
          [{ content: loanBanner, colSpan: 9 }],
          ['EMI #', 'Due Date', 'EMI Amount (INR)', 'Paid (INR)', 'Balance Due (INR)', 'Status', 'Recd Date', 'Follow-Up Date', 'Mode / Chq No'],
        ],
        body: lInsts.length > 0
          ? lInsts.map((e) => [
              `#${e.seqNo}`,
              e.dueDate || '—',
              pdfNum(e.amountDue),
              pdfNum(e.paidAmount),
              e.balanceDue === 0 ? '0' : pdfNum(e.balanceDue),
              e.status,
              e.recdDate || '—',
              e.followUpDate || '—',
              e.chqNo && e.chqNo !== '—' ? `${e.paymentMode} · ${e.chqNo}` : e.paymentMode || '—',
            ])
          : [[{ content: `Facility ${loan.codeNo || loan.loanId} — Start Date: ${loan.startDate || '—'} (No scheduled installments recorded).`, colSpan: 9, styles: { halign: 'center', fontStyle: 'italic' } }]],
        foot: lInsts.length > 0
          ? [[
              `${loan.codeNo || loan.loanId} TOTAL`,
              `${lInsts.length} EMIs`,
              pdfNum(lInsts.reduce((s, e) => s + e.amountDue, 0)),
              pdfNum(lInsts.reduce((s, e) => s + e.paidAmount, 0)),
              pdfNum(lInsts.reduce((s, e) => s + e.balanceDue, 0)),
              `${paidCnt}/${lInsts.length} Paid`,
              '', '', '',
            ]]
          : undefined,
        showFoot: 'lastPage',
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.3, cellPadding: { top: 3.8, right: 4.5, bottom: 3.8, left: 4.5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
        headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.2 },
        footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.5 },
        alternateRowStyles: { fillColor: [251, 248, 242] },
        columnStyles: {
          0: { cellWidth: 64, halign: 'center', fontStyle: 'bold' },
          1: { cellWidth: 74, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 88, halign: 'right', fontStyle: 'bold' },
          3: { cellWidth: 84, halign: 'right', fontStyle: 'bold' },
          4: { cellWidth: 88, halign: 'right', fontStyle: 'bold' },
          5: { cellWidth: 64, halign: 'center', fontStyle: 'bold' },
          6: { cellWidth: 74, halign: 'center' },
          7: { cellWidth: 78, halign: 'center' },
          8: { cellWidth: 'auto', halign: 'left' },
        },
        didParseCell: (hookData) => {
          const col = hookData.column.index;
          if ((hookData.section === 'head' && hookData.row.index === 1) || hookData.section === 'foot') {
            if ([0, 1, 5, 6, 7].includes(col)) hookData.cell.styles.halign = 'center';
            if ([2, 3, 4].includes(col)) hookData.cell.styles.halign = 'right';
          }
          if (hookData.section === 'body' && lInsts.length > 0) {
            if (col === 3) {
              const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
              hookData.cell.styles.textColor = v > 0 ? [4, 120, 87] : [100, 116, 139];
            }
            if (col === 4) {
              const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
              hookData.cell.styles.textColor = v > 0 ? [190, 18, 60] : [4, 120, 87];
            }
            if (col === 5) {
              const st = String(hookData.cell.raw || '').toLowerCase();
              if (st === 'cleared' || st === 'paid') {
                hookData.cell.styles.textColor = [5, 150, 105];
                hookData.cell.styles.fillColor = [236, 253, 245];
              } else if (st === 'partial') {
                hookData.cell.styles.textColor = [3, 105, 161];
                hookData.cell.styles.fillColor = [239, 246, 255];
              } else if (st === 'overdue') {
                hookData.cell.styles.textColor = [190, 18, 60];
                hookData.cell.styles.fillColor = [255, 241, 242];
              } else {
                hookData.cell.styles.textColor = [180, 83, 9];
                hookData.cell.styles.fillColor = [254, 249, 235];
              }
            }
          }
        },
        didDrawPage: (d) => drawFooter(d.pageNumber),
      });

      cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 40) + 10;
    });
  };

  if (rows.length === 1) {
    renderCustomerDossier(rows[0], false);
  } else {
    const totalBorrowed = rows.reduce((sum, r) => sum + (Number(r.totalBorrowed) || 0), 0);
    const totalPaidAll = rows.reduce((sum, r) => sum + (Number(r.totalPaid) || 0), 0);
    const totalBalAll = rows.reduce((sum, r) => sum + (Number(r.totalBalanceDue ?? Math.max(0, (Number(r.totalBorrowed) || 0) - (Number(r.totalPaid) || 0))) || 0), 0);
    const totalLoans = rows.reduce(
      (sum, r) => sum + Number(r.totalLoansCount ?? (r.loans && r.loans.length > 0 ? r.loans.length : r.activeLoansCount) ?? 0),
      0
    );

    const scopeText = subtitleTag
      ? `${subtitleTag} (${rows.length} Clients)`
      : `${rows.length} Clients`;
    drawBanner(
      'CUSTOMER BORROWERS — MASTER REGISTRY & DETAILED STATEMENTS',
      scopeText,
      `Generated ${generatedStr}`
    );

    const kpiEndY = drawKpiRow(73, [
      { label: 'CLIENTS IN REPORT', value: `${rows.length}`, sub: 'Detailed Statements Included', accent: [112, 26, 53] },
      { label: 'TOTAL BORROWED', value: pdfMoney(totalBorrowed), sub: `${totalLoans} Total Contracts`, accent: [180, 125, 30] },
      { label: 'TOTAL PAID / COLLECTED', value: pdfMoney(totalPaidAll), sub: totalBorrowed > 0 ? `${Math.round((totalPaidAll / totalBorrowed) * 100)}% collected` : '—', accent: [4, 120, 87] },
      { label: 'PENDING BALANCE DUE', value: pdfMoney(totalBalAll), sub: 'Outstanding across loans', accent: totalBalAll > 0 ? [190, 18, 60] : [4, 120, 87] },
    ]);

    const bodyRows = rows.map((r, idx) => {
      const custPaid = Number(r.totalPaid) || 0;
      const custBal = Number(r.totalBalanceDue ?? Math.max(0, (Number(r.totalBorrowed) || 0) - custPaid)) || 0;
      const custLoanCnt = Number(r.totalLoansCount ?? (r.loans && r.loans.length > 0 ? r.loans.length : r.activeLoansCount) ?? 0);
      const kycStr = [r.aadhaarNumber ? `Aadhaar: ${r.aadhaarNumber}` : '', r.panNumber ? `PAN: ${r.panNumber}` : ''].filter(Boolean).join('\n') || '—';
      const bankStr = [
        r.bankAccountName ? `Holder: ${r.bankAccountName}` : '',
        [r.bankName, r.bankBranch].filter(Boolean).join(' · '),
        r.bankAccountNumber ? `A/C: ${r.bankAccountNumber}` : '',
        r.ifscCode ? `IFSC: ${r.ifscCode}` : '',
        r.upiId ? `UPI: ${r.upiId}` : '',
      ].filter(Boolean).join('\n') || '—';
      const placePhone = [r.place || 'CHENNAI', r.phone || '', r.address || ''].filter(Boolean).join('\n');
      const custSplitLines = r.companySplitsSummary && r.companySplitsSummary.length > 0
        ? r.companySplitsSummary.map((sp) => `${sp.code} ${sp.percent}% (INR ${Math.round(sp.amount).toLocaleString('en-IN')})`).join('\n')
        : '—';

      return [
        String(idx + 1),
        r.codeNo || r.id,
        r.name,
        placePhone,
        kycStr,
        bankStr,
        custSplitLines,
        pdfNum(r.totalBorrowed),
        pdfNum(custPaid),
        custBal === 0 ? '0' : pdfNum(custBal),
        String(custLoanCnt),
      ];
    });

    autoTable(doc, {
      startY: kpiEndY + 12,
      margin: { left: marginX, right: marginX, top: 70, bottom: 34 },
      head: [[
        '#', 'Code', 'Customer Name', 'City · Mobile · Address', 'KYC Details',
        'Bank & UPI Details', 'Company Splits (% & INR)', 'Borrowed', 'Paid', 'Balance Due', 'Loans',
      ]],
      body: bodyRows,
      foot: [[
        '', '', `TOTAL (${rows.length} Clients)`, '', '', '', '',
        pdfNum(totalBorrowed), pdfNum(totalPaidAll), pdfNum(totalBalAll), String(totalLoans),
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: { font: 'helvetica', fontSize: 7.4, cellPadding: { top: 4.5, right: 4.5, bottom: 4.5, left: 4.5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle', overflow: 'linebreak' },
      headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.4 },
      alternateRowStyles: { fillColor: [251, 248, 242] },
      footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.8 },
      columnStyles: {
        0: { cellWidth: 20, halign: 'center' },
        1: { cellWidth: 54, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 90, fontStyle: 'bold', textColor: [92, 20, 43] },
        3: { cellWidth: 88 },
        4: { cellWidth: 78 },
        5: { cellWidth: 118 },
        6: { cellWidth: 112 },
        7: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 62, halign: 'right', fontStyle: 'bold' },
        9: { cellWidth: 66, halign: 'right', fontStyle: 'bold' },
        10: { cellWidth: 38, halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        const col = hookData.column.index;
        if (hookData.section === 'head' || hookData.section === 'foot') {
          if ([0, 1, 10].includes(col)) hookData.cell.styles.halign = 'center';
          if ([7, 8, 9].includes(col)) hookData.cell.styles.halign = 'right';
        }
        if (hookData.section === 'foot') {
          if (col === 8) hookData.cell.styles.textColor = [4, 120, 87];
          if (col === 9) hookData.cell.styles.textColor = totalBalAll > 0 ? [190, 18, 60] : [4, 120, 87];
        }
        if (hookData.section === 'body') {
          if (col === 8) {
            const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = v > 0 ? [4, 120, 87] : [100, 116, 139];
          }
          if (col === 9) {
            const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = v > 0 ? [190, 18, 60] : [4, 120, 87];
          }
        }
      },
      didDrawPage: (d) => drawFooter(d.pageNumber),
    });

    // Detailed Dossier Page per Customer (with full Loan & EMI Due Date schedules)
    rows.forEach((cust) => renderCustomerDossier(cust, true));
  }

  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(filenamePrefix);
  const finalName = hasDateSuffix ? filenamePrefix : `${filenamePrefix}-${getExportDateStamp()}`;
  doc.save(`${finalName}.pdf`);
}

export interface CompanyFundedLoanExport {
  loanId: string;
  codeNo: string;
  customerName: string;
  place: string;
  startDate: string;
  status: string;
  loanTotalAmount: number;
  splitPercent: number;
  companyFundedAmount: number;
  companyPrincipalAmount: number;
  companyInterestAmount: number;
  companyCollectedAmount: number;
  companyBalanceAmount: number;
}

export interface CompanyBankExport {
  label: string;
  bankAccountName: string;
  bankName: string;
  bankBranch: string;
  bankAccountNumber: string;
  ifscCode: string;
  micrCode: string;
  upiId: string;
}

export interface CompanyExportRow {
  id: string;
  shortCode: string;
  name: string;
  isOutsideParty: boolean;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  totalFunded: number;
  totalPrincipal: number;
  totalInterest: number;
  totalCollected: number;
  totalBalanceDue: number;
  activeLoansCount: number;
  ownerName?: string;
  phone?: string;
  address?: string;
  gstNumber?: string;
  panNumber?: string;
  aadhaarNumber?: string;
  notes?: string;
  banks?: CompanyBankExport[];
  fundedLoans?: CompanyFundedLoanExport[];
}

export function buildCompanyExportFilename(
  rows: CompanyExportRow[],
  isSelectionExport: boolean
): string {
  const dateStamp = getExportDateStamp();
  if (isSelectionExport) {
    if (rows.length === 1) {
      const safeCode = String(rows[0].shortCode || rows[0].name || 'Company')
        .trim()
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 24);
      return `ASR-Company-${safeCode || 'Entity'}-${dateStamp}`;
    }
    return `ASR-Selected-Companies-${dateStamp}`;
  }
  return `ASR-Companies-${dateStamp}`;
}

/** Exports selected or filtered companies (with Profile, KYC, Banking & Borrower Loan Portfolio) to Excel (.xlsx). */
export async function exportCompaniesToExcel(
  rows: CompanyExportRow[],
  filenamePrefix = 'ASR-Companies',
  subtitleTag?: string
) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ASR GROUP';
  workbook.lastModifiedBy = 'ASR GROUP';
  workbook.created = new Date();
  workbook.modified = new Date();

  const ws = workbook.addWorksheet('Companies & KYC', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const headers = [
    'Short Code',
    'Company Name',
    'Ownership',
    'Owner / Contact',
    'GST / PAN / Aadhaar',
    'Address',
    'Primary Bank & UPI',
    'Opening Bal (INR)',
    'Bal Type',
    'Total Funded (INR)',
    'Principal Given (INR)',
    'Interest Earned (INR)',
    'Collected (INR)',
    'Balance Due (INR)',
    'Funded Loans',
  ];

  const colCount = headers.length;
  const totalFunded = rows.reduce((sum, r) => sum + (Number(r.totalFunded) || 0), 0);
  const totalPrincipal = rows.reduce((sum, r) => sum + (Number(r.totalPrincipal) || 0), 0);
  const totalInterest = rows.reduce((sum, r) => sum + (Number(r.totalInterest) || 0), 0);
  const asrInterest = rows
    .filter((r) => !r.isOutsideParty)
    .reduce((sum, r) => sum + (Number(r.totalInterest) || 0), 0);
  const outsideInterest = rows
    .filter((r) => r.isOutsideParty)
    .reduce((sum, r) => sum + (Number(r.totalInterest) || 0), 0);
  const totalCollected = rows.reduce((sum, r) => sum + (Number(r.totalCollected) || 0), 0);
  const totalBalance = rows.reduce((sum, r) => sum + (Number(r.totalBalanceDue) || 0), 0);
  const totalOpening = rows.reduce((sum, r) => sum + (Number(r.openingBalance) || 0), 0);
  const totalLoans = rows.reduce((sum, r) => sum + (Number(r.activeLoansCount) || 0), 0);

  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell('A1');
  titleCell.value = 'ASR GROUP — FUNDING COMPANIES PROFILE, KYC, BANKING & BALANCE REPORT';
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  ws.mergeCells(2, 1, 2, colCount);
  const subtitleCell = ws.getCell('A2');
  subtitleCell.value = `Exported ${new Date().toLocaleString('en-IN')}${subtitleTag ? `   •   ${subtitleTag}` : ''}   •   ${rows.length} ${rows.length === 1 ? 'Company' : 'Companies'}   •   Funded: ₹${totalFunded.toLocaleString('en-IN')}   •   Principal: ₹${totalPrincipal.toLocaleString('en-IN')}   •   Interest: ₹${totalInterest.toLocaleString('en-IN')} (ASR ₹${asrInterest.toLocaleString('en-IN')} | Out ₹${outsideInterest.toLocaleString('en-IN')})   •   Collected: ₹${totalCollected.toLocaleString('en-IN')}   •   Balance Due: ₹${totalBalance.toLocaleString('en-IN')}`;
  subtitleCell.font = { name: 'Calibri', size: 10, italic: true, bold: true, color: { argb: 'FF701A35' } };
  subtitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  subtitleCell.border = { bottom: { style: 'thin', color: { argb: 'FFC5A059' } } };
  ws.getRow(2).height = 22;

  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  const colAligns: Array<'left' | 'center' | 'right'> = [
    'center',
    'left',
    'center',
    'left',
    'left',
    'left',
    'left',
    'right',
    'center',
    'right',
    'right',
    'right',
    'right',
    'right',
    'center',
  ];

  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: colAligns[idx] };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FF8B3654' } },
      right: { style: 'thin', color: { argb: 'FF8B3654' } },
    };
  });

  const firstDataRow = 4;
  rows.forEach((r, idx) => {
    const rowNum = firstDataRow + idx;
    const row = ws.getRow(rowNum);
    row.height = 30;
    const isEven = idx % 2 === 1;
    const baseFill = isEven ? 'FFFAF7F1' : 'FFFFFFFF';

    const ownerContact = [r.ownerName, r.phone].filter(Boolean).join(' · ') || '—';
    const kycStr = [
      r.gstNumber ? `GST: ${r.gstNumber}` : '',
      r.panNumber ? `PAN: ${r.panNumber}` : '',
      r.aadhaarNumber ? `Aadhaar: ${r.aadhaarNumber}` : '',
    ].filter(Boolean).join(' | ') || '—';
    const primaryBank = r.banks?.[0];
    const bankSummary = primaryBank
      ? [
          [primaryBank.bankName, primaryBank.bankBranch].filter(Boolean).join(' '),
          primaryBank.bankAccountNumber ? `A/c: ${primaryBank.bankAccountNumber}` : '',
          primaryBank.ifscCode ? `IFSC: ${primaryBank.ifscCode}` : '',
          primaryBank.upiId ? `UPI: ${primaryBank.upiId}` : '',
          (r.banks?.length || 0) > 1 ? `(+${(r.banks?.length || 1) - 1} extra bank)` : '',
        ].filter(Boolean).join(' · ') || '—'
      : '—';

    const values: (string | number)[] = [
      r.shortCode,
      r.name,
      r.isOutsideParty ? 'Outside Party' : 'ASR GROUP Internal',
      ownerContact,
      kycStr,
      r.address || '—',
      bankSummary,
      Number(r.openingBalance) || 0,
      r.openingBalance > 0 ? (r.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr') : '—',
      Number(r.totalFunded) || 0,
      Number(r.totalPrincipal) || 0,
      Number(r.totalInterest) || 0,
      Number(r.totalCollected) || 0,
      Number(r.totalBalanceDue) || 0,
      Number(r.activeLoansCount) || 0,
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: colAligns[colIdx], wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        left: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        right: { style: 'thin', color: { argb: 'FFE5DDD0' } },
      };

      let fillArgb = baseFill;
      let fontColor = 'FF1E293B';
      let isBold = false;

      if (colIdx === 0) {
        fillArgb = 'FFFFFBEB';
        fontColor = 'FF701A35';
        isBold = true;
      } else if (colIdx === 1) {
        fontColor = 'FF701A35';
        isBold = true;
      } else if (colIdx === 2) {
        fillArgb = r.isOutsideParty ? 'FFF5F3FF' : 'FFECFDF5';
        fontColor = r.isOutsideParty ? 'FF6D28D9' : 'FF047857';
        isBold = true;
      } else if (colIdx === 7 || colIdx === 9 || colIdx === 10 || colIdx === 11 || colIdx === 12 || colIdx === 13) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        isBold = amt > 0 || colIdx === 13;
        if (colIdx === 11) {
          fillArgb = amt > 0 ? (r.isOutsideParty ? 'FFF5F3FF' : 'FFECFDF5') : baseFill;
          fontColor = amt > 0 ? (r.isOutsideParty ? 'FF6D28D9' : 'FF047857') : 'FF94A3B8';
        } else if (colIdx === 12) fontColor = amt > 0 ? 'FF047857' : 'FF94A3B8';
        else if (colIdx === 13) fontColor = amt > 0 ? 'FFBE123C' : 'FF047857';
        else fontColor = amt > 0 ? 'FF0F172A' : 'FF94A3B8';
      } else if (colIdx === 14) {
        isBold = Number(val) > 0;
        fontColor = Number(val) > 0 ? 'FF047857' : 'FF94A3B8';
      }

      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
      cell.font = { name: 'Calibri', size: 9.5, bold: isBold, color: { argb: fontColor } };
    });
  });

  const lastDataRow = Math.max(firstDataRow, firstDataRow + rows.length - 1);
  ws.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: lastDataRow, column: colCount },
  };

  const footerRowNum = firstDataRow + rows.length;
  const footerRow = ws.getRow(footerRowNum);
  footerRow.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = footerRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: colAligns[c - 1] };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF701A35' } },
      bottom: { style: 'medium', color: { argb: 'FF701A35' } },
      left: { style: 'thin', color: { argb: 'FFD6C396' } },
      right: { style: 'thin', color: { argb: 'FFD6C396' } },
    };
  }

  footerRow.getCell(1).value = `TOTAL (${rows.length})`;
  footerRow.getCell(2).value = `${rows.length} ${rows.length === 1 ? 'Entity' : 'Entities'}`;
  if (rows.length > 0) {
    footerRow.getCell(8).value = { formula: `SUM(H${firstDataRow}:H${lastDataRow})`, result: totalOpening };
    footerRow.getCell(10).value = { formula: `SUM(J${firstDataRow}:J${lastDataRow})`, result: totalFunded };
    footerRow.getCell(11).value = { formula: `SUM(K${firstDataRow}:K${lastDataRow})`, result: totalPrincipal };
    footerRow.getCell(12).value = { formula: `SUM(L${firstDataRow}:L${lastDataRow})`, result: totalInterest };
    footerRow.getCell(13).value = { formula: `SUM(M${firstDataRow}:M${lastDataRow})`, result: totalCollected };
    footerRow.getCell(14).value = { formula: `SUM(N${firstDataRow}:N${lastDataRow})`, result: totalBalance };
    footerRow.getCell(15).value = { formula: `SUM(O${firstDataRow}:O${lastDataRow})`, result: totalLoans };
  }
  [8, 10, 11, 12, 13, 14].forEach((c) => {
    footerRow.getCell(c).numFmt = '"₹"#,##0';
  });

  [12, 26, 19, 24, 28, 28, 36, 18, 10, 18, 19, 19, 18, 18, 13].forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Sheet 2: Detailed Borrower Loan Portfolio (To whom each company gave, principal, interest, collected, & balance)
  const wsLoans = workbook.addWorksheet('Funded Loans Ledger', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const loanHeaders = [
    'Company Code',
    'Company Name',
    'Ownership',
    'Loan Code',
    'Borrower Name',
    'Place / City',
    'Start Date',
    'Facility Total (INR)',
    'Share %',
    'Company Funded (INR)',
    'Company Principal (INR)',
    'Company Interest (INR)',
    'Collected (INR)',
    'Balance Due (INR)',
    'Status',
  ];

  const flattenedLoans = rows.flatMap((comp) =>
    (comp.fundedLoans || []).map((fl) => ({ comp, fl }))
  );

  wsLoans.mergeCells(1, 1, 1, loanHeaders.length);
  const lTitle = wsLoans.getCell('A1');
  lTitle.value = 'ASR GROUP — COMPANY-WISE FUNDED BORROWER LOANS, INTEREST SPLITS & BALANCES';
  lTitle.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  lTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  lTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsLoans.getRow(1).height = 28;

  wsLoans.mergeCells(2, 1, 2, loanHeaders.length);
  const lSub = wsLoans.getCell('A2');
  lSub.value = `Borrower allocations across ${rows.length} ${rows.length === 1 ? 'company' : 'companies'}   •   Total Funded: ₹${totalFunded.toLocaleString('en-IN')}   •   Principal: ₹${totalPrincipal.toLocaleString('en-IN')}   •   Interest: ₹${totalInterest.toLocaleString('en-IN')} (ASR ₹${asrInterest.toLocaleString('en-IN')} | Outside ₹${outsideInterest.toLocaleString('en-IN')})   •   Collected: ₹${totalCollected.toLocaleString('en-IN')}   •   Balance Due: ₹${totalBalance.toLocaleString('en-IN')}`;
  lSub.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
  lSub.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
  lSub.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsLoans.getRow(2).height = 22;

  const lHeaderRow = wsLoans.getRow(3);
  lHeaderRow.height = 26;
  const loanAligns: Array<'left' | 'center' | 'right'> = [
    'center', 'left', 'center', 'center', 'left', 'left', 'center', 'right', 'center', 'right', 'right', 'right', 'right', 'right', 'center',
  ];
  loanHeaders.forEach((h, idx) => {
    const cell = lHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: loanAligns[idx] };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFC5A059' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FF8B3654' } },
      right: { style: 'thin', color: { argb: 'FF8B3654' } },
    };
  });

  flattenedLoans.forEach(({ comp, fl }, idx) => {
    const r = wsLoans.getRow(4 + idx);
    r.height = 22;
    const isEven = idx % 2 === 1;
    const rowVals: (string | number)[] = [
      comp.shortCode,
      comp.name,
      comp.isOutsideParty ? 'Outside Party' : 'ASR GROUP',
      fl.codeNo || '—',
      fl.customerName,
      fl.place || '—',
      fl.startDate || '—',
      fl.loanTotalAmount,
      `${fl.splitPercent}%`,
      fl.companyFundedAmount,
      fl.companyPrincipalAmount,
      fl.companyInterestAmount,
      fl.companyCollectedAmount,
      fl.companyBalanceAmount,
      fl.status,
    ];
    rowVals.forEach((val, cIdx) => {
      const cell = r.getCell(cIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: loanAligns[cIdx] };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isEven ? 'FFFAF7F1' : 'FFFFFFFF' } };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        left: { style: 'thin', color: { argb: 'FFE5DDD0' } },
        right: { style: 'thin', color: { argb: 'FFE5DDD0' } },
      };
      if (cIdx === 7 || cIdx === 9 || cIdx === 10 || cIdx === 11 || cIdx === 12 || cIdx === 13) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: {
            argb:
              cIdx === 11
                ? amt > 0
                  ? comp.isOutsideParty
                    ? 'FF6D28D9'
                    : 'FF047857'
                  : 'FF94A3B8'
                : cIdx === 12 && amt > 0
                  ? 'FF047857'
                  : cIdx === 13
                    ? amt > 0
                      ? 'FFBE123C'
                      : 'FF047857'
                    : 'FF0F172A',
          },
        };
      } else {
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: cIdx === 0 || cIdx === 4,
          color: { argb: cIdx === 0 || cIdx === 4 ? 'FF701A35' : 'FF334155' },
        };
      }
    });
  });

  const lFootRow = wsLoans.getRow(4 + flattenedLoans.length);
  lFootRow.height = 25;
  for (let c = 1; c <= loanHeaders.length; c++) {
    const cell = lFootRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: loanAligns[c - 1] };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF701A35' } },
      bottom: { style: 'medium', color: { argb: 'FF701A35' } },
      left: { style: 'thin', color: { argb: 'FFD6C396' } },
      right: { style: 'thin', color: { argb: 'FFD6C396' } },
    };
  }
  lFootRow.getCell(1).value = `TOTAL`;
  lFootRow.getCell(5).value = `${flattenedLoans.length} Borrower Allocations`;
  if (flattenedLoans.length > 0) {
    const endLoanRow = 3 + flattenedLoans.length;
    lFootRow.getCell(8).value = { formula: `SUM(H4:H${endLoanRow})`, result: flattenedLoans.reduce((s, x) => s + x.fl.loanTotalAmount, 0) };
    lFootRow.getCell(10).value = { formula: `SUM(J4:J${endLoanRow})`, result: flattenedLoans.reduce((s, x) => s + x.fl.companyFundedAmount, 0) };
    lFootRow.getCell(11).value = { formula: `SUM(K4:K${endLoanRow})`, result: flattenedLoans.reduce((s, x) => s + x.fl.companyPrincipalAmount, 0) };
    lFootRow.getCell(12).value = { formula: `SUM(L4:L${endLoanRow})`, result: flattenedLoans.reduce((s, x) => s + x.fl.companyInterestAmount, 0) };
    lFootRow.getCell(13).value = { formula: `SUM(M4:M${endLoanRow})`, result: flattenedLoans.reduce((s, x) => s + x.fl.companyCollectedAmount, 0) };
    lFootRow.getCell(14).value = { formula: `SUM(N4:N${endLoanRow})`, result: flattenedLoans.reduce((s, x) => s + x.fl.companyBalanceAmount, 0) };
  }
  [8, 10, 11, 12, 13, 14].forEach((c) => {
    lFootRow.getCell(c).numFmt = '"₹"#,##0';
  });
  [14, 24, 15, 13, 28, 15, 13, 18, 10, 20, 20, 20, 18, 18, 13].forEach((w, idx) => {
    wsLoans.getColumn(idx + 1).width = w;
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(filenamePrefix);
  const finalName = hasDateSuffix ? filenamePrefix : `${filenamePrefix}-${getExportDateStamp()}`;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${finalName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Exports selected or filtered companies with complete Profile, KYC, Banking & Borrower Loan Portfolio & Balance tables to PDF. */
export async function exportCompaniesToPDF(
  rows: CompanyExportRow[],
  filenamePrefix = 'ASR-Companies',
  subtitleTag?: string
) {
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new JsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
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

  const drawHeaderBanner = (title: string, rightTop: string, rightSub: string) => {
    doc.setFillColor(92, 20, 43);
    doc.rect(0, 0, pageWidth, 62, 'F');
    doc.setFillColor(197, 160, 89);
    doc.rect(0, 62, pageWidth, 2.5, 'F');

    doc.setFillColor(197, 160, 89);
    doc.roundedRect(marginX, 15, 4, 32, 2, 2, 'F');

    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(238, 216, 161);
    doc.text('ASR GROUP', marginX + 12, 29);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(255, 255, 255);
    doc.text(title, marginX + 12, 45);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(238, 216, 161);
    doc.text(rightTop, pageWidth - marginX, 27, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(226, 232, 240);
    doc.text(rightSub, pageWidth - marginX, 43, { align: 'right' });
  };

  const drawFooter = (pageNum: number) => {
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
    doc.text('Confidential Companies & Funded Loans Dossier', marginX + 54, pageHeight - 12);
    doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
    doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, { align: 'right' });
  };

  const drawKpiCards = (
    y: number,
    kpis: { label: string; value: string; sub?: string; accent: [number, number, number] }[]
  ) => {
    const h = 40;
    const gap = 10;
    const cardW = (pageWidth - marginX * 2 - gap * 3) / 4;
    kpis.forEach((kpi, idx) => {
      const cardX = marginX + idx * (cardW + gap);
      doc.setFillColor(251, 248, 241);
      doc.setDrawColor(219, 204, 173);
      doc.setLineWidth(0.6);
      doc.roundedRect(cardX, y, cardW, h, 4, 4, 'FD');

      doc.setFillColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
      doc.roundedRect(cardX, y, cardW, 2.5, 1.5, 1.5, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(kpi.label, cardX + 9, y + 13);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.2);
      doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
      doc.text(kpi.value, cardX + 9, y + 26);

      if (kpi.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.4);
        doc.setTextColor(100, 116, 139);
        doc.text(kpi.sub, cardX + 9, y + 35);
      }
    });
    return y + h;
  };

  const renderCompanyDossier = (comp: CompanyExportRow, addPageFirst: boolean) => {
    if (addPageFirst) doc.addPage();
    const ownershipLabel = comp.isOutsideParty ? 'Outside Party' : 'ASR GROUP Internal';
    drawHeaderBanner(
      `${comp.name.toUpperCase()} (${comp.shortCode}) — DETAILED COMPANY REPORT`,
      ownershipLabel,
      `Generated ${generatedStr}`
    );

    const openStr =
      comp.openingBalance > 0
        ? `${pdfMoney(comp.openingBalance)} ${comp.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}`
        : 'INR 0';
    const yieldPct =
      comp.totalFunded > 0 ? ((comp.totalInterest / comp.totalFunded) * 100).toFixed(1) : '0.0';

    let cursorY = drawKpiCards(73, [
      {
        label: `${comp.shortCode} CAPITAL FUNDED`,
        value: pdfMoney(comp.totalFunded),
        sub: `Prin: ${pdfMoney(comp.totalPrincipal)} · ${comp.activeLoansCount || 0} ${(comp.activeLoansCount || 0) === 1 ? 'Loan' : 'Loans'}`,
        accent: [112, 26, 53],
      },
      {
        label: 'UPFRONT INTEREST EARNED',
        value: pdfMoney(comp.totalInterest),
        sub: `${yieldPct}% yield · ${comp.isOutsideParty ? 'Outside Share' : 'ASR Profit'}`,
        accent: comp.isOutsideParty ? [109, 40, 217] : [180, 125, 30],
      },
      {
        label: 'COLLECTED / RECEIVED',
        value: pdfMoney(comp.totalCollected),
        sub: comp.totalFunded > 0 ? `${Math.round((comp.totalCollected / comp.totalFunded) * 100)}% recovered` : 'No splits yet',
        accent: [4, 120, 87],
      },
      {
        label: 'BALANCE DUE & OPENING',
        value: pdfMoney(comp.totalBalanceDue),
        sub: `Open: ${openStr} · ${comp.totalBalanceDue === 0 ? 'Settled' : 'Pending'}`,
        accent: comp.totalBalanceDue > 0 ? [190, 18, 60] : [4, 120, 87],
      },
    ]);

    // Section 1: Company Profile & KYC Table
    cursorY += 10;
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 34 },
      head: [[
        { content: 'COMPANY PROFILE, OWNERSHIP & KYC DETAILS', colSpan: 4 },
      ]],
      body: [
        ['Company Name', comp.name || '—', 'Short Code', comp.shortCode || '—'],
        ['Ownership', ownershipLabel, 'Owner / Proprietor', comp.ownerName || '—'],
        ['Contact Number', comp.phone || '—', 'GST Number (GSTIN)', comp.gstNumber || '—'],
        ['PAN Number', comp.panNumber || '—', 'Aadhaar Number', comp.aadhaarNumber || '—'],
        ['Registered Address', comp.address || '—', 'Notes / Remarks', comp.notes || '—'],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: { top: 4, right: 5, bottom: 4, left: 5 },
        lineColor: [226, 217, 200],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [92, 20, 43],
        textColor: [238, 216, 161],
        fontStyle: 'bold',
        fontSize: 7.8,
        halign: 'left',
      },
      columnStyles: {
        0: { cellWidth: 108, fontStyle: 'bold', fillColor: [248, 243, 233], textColor: [92, 20, 43] },
        1: { cellWidth: 287, fontStyle: 'bold' },
        2: { cellWidth: 108, fontStyle: 'bold', fillColor: [248, 243, 233], textColor: [92, 20, 43] },
        3: { cellWidth: 287, fontStyle: 'bold' },
      },
      didDrawPage: (data) => drawFooter(data.pageNumber),
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 90) + 8;

    // Section 2: Banking & UPI Accounts Table
    const banks = comp.banks && comp.banks.length > 0 ? comp.banks : [];
    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, bottom: 34 },
      head: [[
        { content: 'BANKING & UPI DETAILS', colSpan: 7 },
      ], [
        'Account Label',
        'Account Holder',
        'Bank & Branch',
        'Account Number',
        'IFSC Code',
        'MICR Code',
        'UPI ID',
      ]],
      body: banks.length > 0
        ? banks.map((b, i) => [
            b.label || (i === 0 ? 'Primary Bank A/c' : `Additional A/c #${i}`),
            b.bankAccountName || '—',
            [b.bankName, b.bankBranch].filter(Boolean).join(' · ') || '—',
            b.bankAccountNumber || '—',
            b.ifscCode || '—',
            b.micrCode || '—',
            b.upiId || '—',
          ])
        : [['Primary Bank A/c', 'No bank account or UPI details saved yet.', '—', '—', '—', '—', '—']],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: { top: 4, right: 5, bottom: 4, left: 5 },
        lineColor: [226, 217, 200],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [92, 20, 43],
        textColor: [238, 216, 161],
        fontStyle: 'bold',
        fontSize: 7.5,
      },
      alternateRowStyles: { fillColor: [251, 248, 242] },
      columnStyles: {
        0: { cellWidth: 105, fontStyle: 'bold', textColor: [92, 20, 43] },
        1: { cellWidth: 125 },
        2: { cellWidth: 140 },
        3: { cellWidth: 118, fontStyle: 'bold' },
        4: { cellWidth: 92, fontStyle: 'bold' },
        5: { cellWidth: 78 },
        6: { cellWidth: 'auto' },
      },
      didDrawPage: (data) => drawFooter(data.pageNumber),
    });

    cursorY = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY + 70) + 10;

    // Section 3: Funded Loans Portfolio — To whom they gave, principal, interest, collected & balance
    const flRows = comp.fundedLoans || [];
    const sumFacility = flRows.reduce((s, f) => s + f.loanTotalAmount, 0);
    const sumFunded = flRows.reduce((s, f) => s + f.companyFundedAmount, 0);
    const sumPrincipal = flRows.reduce((s, f) => s + f.companyPrincipalAmount, 0);
    const sumInterest = flRows.reduce((s, f) => s + f.companyInterestAmount, 0);
    const sumCollected = flRows.reduce((s, f) => s + f.companyCollectedAmount, 0);
    const sumBalance = flRows.reduce((s, f) => s + f.companyBalanceAmount, 0);

    autoTable(doc, {
      startY: cursorY,
      margin: { left: marginX, right: marginX, top: 72, bottom: 34 },
      head: [[
        { content: `FUNDED LOANS PORTFOLIO — BORROWERS, PRINCIPAL, INTEREST & BALANCES (${flRows.length} ${flRows.length === 1 ? 'Loan' : 'Loans'})`, colSpan: 13 },
      ], [
        '#',
        'Code',
        'Borrower Name',
        'City',
        'Start Date',
        'Facility Total',
        'Share %',
        `${comp.shortCode} Funded`,
        'Principal',
        'Interest',
        'Collected',
        'Balance Due',
        'Status',
      ]],
      body: flRows.length > 0
        ? flRows.map((fl, idx) => [
            String(idx + 1),
            fl.codeNo || '—',
            fl.customerName,
            fl.place || '—',
            fl.startDate || '—',
            pdfNum(fl.loanTotalAmount),
            `${fl.splitPercent}%`,
            pdfNum(fl.companyFundedAmount),
            pdfNum(fl.companyPrincipalAmount),
            pdfNum(fl.companyInterestAmount),
            pdfNum(fl.companyCollectedAmount),
            fl.companyBalanceAmount === 0 ? '0' : pdfNum(fl.companyBalanceAmount),
            fl.status || 'Active',
          ])
        : [[{ content: 'No funded loans recorded for this company.', colSpan: 13, styles: { halign: 'center', fontStyle: 'italic' } }]],
      foot: flRows.length > 0
        ? [[
            '',
            '',
            `TOTAL (${flRows.length} Loans)`,
            '',
            '',
            pdfNum(sumFacility),
            '',
            pdfNum(sumFunded),
            pdfNum(sumPrincipal),
            pdfNum(sumInterest),
            pdfNum(sumCollected),
            pdfNum(sumBalance),
            '',
          ]]
        : undefined,
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.1,
        cellPadding: { top: 3.8, right: 4, bottom: 3.8, left: 4 },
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
        fontSize: 7.1,
      },
      footStyles: {
        fillColor: [245, 233, 204],
        textColor: [92, 20, 43],
        fontStyle: 'bold',
        fontSize: 7.4,
      },
      alternateRowStyles: { fillColor: [251, 248, 242] },
      columnStyles: {
        0: { cellWidth: 20, halign: 'center' },
        1: { cellWidth: 46, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 112, fontStyle: 'bold', textColor: [92, 20, 43] },
        3: { cellWidth: 56 },
        4: { cellWidth: 54, halign: 'center' },
        5: { cellWidth: 68, halign: 'right' },
        6: { cellWidth: 40, halign: 'center' },
        7: { cellWidth: 68, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 66, halign: 'right' },
        9: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
        10: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
        11: { cellWidth: 68, halign: 'right', fontStyle: 'bold' },
        12: { cellWidth: 'auto', halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        const col = hookData.column.index;
        if ((hookData.section === 'head' && hookData.row.index === 1) || hookData.section === 'foot') {
          if ([0, 1, 4, 6, 12].includes(col)) hookData.cell.styles.halign = 'center';
          if ([5, 7, 8, 9, 10, 11].includes(col)) hookData.cell.styles.halign = 'right';
        }
        if (hookData.section === 'foot') {
          if (col === 9) hookData.cell.styles.textColor = comp.isOutsideParty ? [109, 40, 217] : [4, 120, 87];
          if (col === 10) hookData.cell.styles.textColor = [4, 120, 87];
          if (col === 11) hookData.cell.styles.textColor = sumBalance > 0 ? [190, 18, 60] : [4, 120, 87];
        }
        if (hookData.section === 'body' && flRows.length > 0) {
          if (col === 9) {
            const val = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = val > 0 ? (comp.isOutsideParty ? [109, 40, 217] : [4, 120, 87]) : [100, 116, 139];
          }
          if (col === 10) {
            const val = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = val > 0 ? [4, 120, 87] : [100, 116, 139];
          }
          if (col === 11) {
            const val = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = val > 0 ? [190, 18, 60] : [4, 120, 87];
          }
          if (col === 12) {
            const st = String(hookData.cell.raw || '').toLowerCase();
            if (st === 'closed' || st === 'paid' || st === 'cleared') {
              hookData.cell.styles.textColor = [5, 150, 105];
              hookData.cell.styles.fillColor = [236, 253, 245];
            } else if (st === 'overdue') {
              hookData.cell.styles.textColor = [190, 18, 60];
              hookData.cell.styles.fillColor = [255, 241, 242];
            } else {
              hookData.cell.styles.textColor = [180, 83, 9];
              hookData.cell.styles.fillColor = [254, 249, 235];
            }
          }
        }
      },
      didDrawPage: (data) => drawFooter(data.pageNumber),
    });
  };

  if (rows.length === 1) {
    renderCompanyDossier(rows[0], false);
  } else {
    const totalFunded = rows.reduce((sum, r) => sum + (Number(r.totalFunded) || 0), 0);
    const totalPrincipal = rows.reduce((sum, r) => sum + (Number(r.totalPrincipal) || 0), 0);
    const totalInterest = rows.reduce((sum, r) => sum + (Number(r.totalInterest) || 0), 0);
    const asrInterest = rows
      .filter((r) => !r.isOutsideParty)
      .reduce((sum, r) => sum + (Number(r.totalInterest) || 0), 0);
    const outsideInterest = rows
      .filter((r) => r.isOutsideParty)
      .reduce((sum, r) => sum + (Number(r.totalInterest) || 0), 0);
    const totalCollected = rows.reduce((sum, r) => sum + (Number(r.totalCollected) || 0), 0);
    const totalBalance = rows.reduce((sum, r) => sum + (Number(r.totalBalanceDue) || 0), 0);
    const totalLoans = rows.reduce((sum, r) => sum + (Number(r.activeLoansCount) || 0), 0);
    const asrEntities = rows.filter((r) => !r.isOutsideParty).length;
    const outsideEntities = rows.filter((r) => r.isOutsideParty).length;

    const scopeText = subtitleTag
      ? `${subtitleTag} (${rows.length} Companies)`
      : `${rows.length} Companies`;
    drawHeaderBanner(
      'FUNDING COMPANIES — MASTER REGISTRY & INTEREST STATEMENTS',
      scopeText,
      `Generated ${generatedStr}`
    );

    const kpiEndY = drawKpiCards(73, [
      { label: 'COMPANIES IN REPORT', value: `${rows.length} (${asrEntities} ASR · ${outsideEntities} Out)`, sub: `${totalLoans} Funded Loans · Full Dossiers Follow`, accent: [112, 26, 53] },
      { label: 'TOTAL FUNDED & PRINCIPAL', value: pdfMoney(totalFunded), sub: `Principal Given: ${pdfMoney(totalPrincipal)}`, accent: [29, 78, 216] },
      { label: 'UPFRONT INTEREST EARNED', value: pdfMoney(totalInterest), sub: `ASR: ${pdfNum(asrInterest)} · Outside: ${pdfNum(outsideInterest)}`, accent: [180, 125, 30] },
      { label: 'COLLECTED & BALANCE DUE', value: pdfMoney(totalCollected), sub: `Pending Due: ${pdfMoney(totalBalance)}`, accent: totalBalance > 0 ? [190, 18, 60] : [4, 120, 87] },
    ]);

    autoTable(doc, {
      startY: kpiEndY + 12,
      margin: { left: marginX, right: marginX, bottom: 34 },
      head: [[
        '#',
        'Code',
        'Company Name',
        'Ownership',
        'Owner / Contact',
        'Opening Bal',
        'Funded (INR)',
        'Principal (INR)',
        'Interest (INR)',
        'Collected (INR)',
        'Balance Due',
        'Loans',
      ]],
      body: rows.map((r, idx) => [
        String(idx + 1),
        r.shortCode,
        r.name,
        r.isOutsideParty ? 'Outside Party' : 'ASR GROUP',
        [r.ownerName, r.phone].filter(Boolean).join('\n') || '—',
        r.openingBalance > 0
          ? `${pdfNum(r.openingBalance)} ${r.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}`
          : '—',
        pdfNum(r.totalFunded),
        pdfNum(r.totalPrincipal),
        pdfNum(r.totalInterest),
        pdfNum(r.totalCollected),
        r.totalBalanceDue === 0 ? '0' : pdfNum(r.totalBalanceDue),
        String(r.activeLoansCount || 0),
      ]),
      foot: [[
        '',
        '',
        `TOTAL (${rows.length} Companies)`,
        '',
        '',
        '',
        pdfNum(totalFunded),
        pdfNum(totalPrincipal),
        pdfNum(totalInterest),
        pdfNum(totalCollected),
        pdfNum(totalBalance),
        String(totalLoans),
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: { top: 4.2, right: 4, bottom: 4.2, left: 4 },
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
        fontSize: 7.2,
      },
      footStyles: {
        fillColor: [245, 233, 204],
        textColor: [92, 20, 43],
        fontStyle: 'bold',
        fontSize: 7.6,
      },
      alternateRowStyles: { fillColor: [251, 248, 242] },
      columnStyles: {
        0: { cellWidth: 20, halign: 'center' },
        1: { cellWidth: 42, halign: 'center', fontStyle: 'bold' },
        2: { cellWidth: 112, fontStyle: 'bold', textColor: [92, 20, 43] },
        3: { cellWidth: 64, halign: 'center' },
        4: { cellWidth: 96 },
        5: { cellWidth: 64, halign: 'right' },
        6: { cellWidth: 68, halign: 'right', fontStyle: 'bold' },
        7: { cellWidth: 68, halign: 'right' },
        8: { cellWidth: 64, halign: 'right', fontStyle: 'bold' },
        9: { cellWidth: 66, halign: 'right', fontStyle: 'bold' },
        10: { cellWidth: 68, halign: 'right', fontStyle: 'bold' },
        11: { cellWidth: 'auto', halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (hookData) => {
        const col = hookData.column.index;
        if (hookData.section === 'head' || hookData.section === 'foot') {
          if ([0, 1, 3, 11].includes(col)) hookData.cell.styles.halign = 'center';
          if ([5, 6, 7, 8, 9, 10].includes(col)) hookData.cell.styles.halign = 'right';
        }
        if (hookData.section === 'foot') {
          if (col === 8) hookData.cell.styles.textColor = [180, 83, 9];
          if (col === 9) hookData.cell.styles.textColor = [4, 120, 87];
          if (col === 10) hookData.cell.styles.textColor = totalBalance > 0 ? [190, 18, 60] : [4, 120, 87];
        }
        if (hookData.section === 'body') {
          const rowItem = rows[hookData.row.index];
          if (col === 8) {
            const val = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor =
              val > 0 ? (rowItem?.isOutsideParty ? [109, 40, 217] : [4, 120, 87]) : [100, 116, 139];
          }
          if (col === 9) {
            const val = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = val > 0 ? [4, 120, 87] : [100, 116, 139];
          }
          if (col === 10) {
            const val = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = val > 0 ? [190, 18, 60] : [4, 120, 87];
          }
        }
      },
      didDrawPage: (data) => drawFooter(data.pageNumber),
    });

    // Detailed Dossier Page for Each Company
    rows.forEach((comp) => renderCompanyDossier(comp, true));
  }

  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(filenamePrefix);
  const finalName = hasDateSuffix ? filenamePrefix : `${filenamePrefix}-${getExportDateStamp()}`;
  doc.save(`${finalName}.pdf`);
}
