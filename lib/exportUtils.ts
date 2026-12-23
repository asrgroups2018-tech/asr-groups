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
  closingBalance: number;
  activeLoansCount: number;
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

/** Exports customers to a styled ASR GROUP Excel workbook (.xlsx). */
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

  const ws = workbook.addWorksheet('Customer Registry', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const headers = [
    'Customer ID',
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
    'Closing Balance (INR)',
    'Active Loans',
    'Notes',
  ];

  const colCount = headers.length;
  const totalBorrowed = rows.reduce((sum, r) => sum + (Number(r.totalBorrowed) || 0), 0);
  const totalClosing = rows.reduce((sum, r) => sum + (Number(r.closingBalance) || 0), 0);
  const totalLoans = rows.reduce((sum, r) => sum + (Number(r.activeLoansCount) || 0), 0);

  // Row 1: Executive Title Banner
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell('A1');
  titleCell.value = 'ASR GROUP — CUSTOMER BORROWERS REGISTRY';
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 32;

  // Row 2: Subtitle Metadata Strip
  ws.mergeCells(2, 1, 2, colCount);
  const subtitleCell = ws.getCell('A2');
  subtitleCell.value = `Exported ${new Date().toLocaleString('en-IN')}${subtitleTag ? `   •   ${subtitleTag}` : ''}   •   ${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'}   •   Total Borrowed: ₹${totalBorrowed.toLocaleString('en-IN')}`;
  subtitleCell.font = { name: 'Calibri', size: 10, italic: true, bold: true, color: { argb: 'FF701A35' } };
  subtitleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  subtitleCell.border = { bottom: { style: 'thin', color: { argb: 'FFC5A059' } } };
  ws.getRow(2).height = 22;

  // Row 3: Styled Column Headers
  const headerRow = ws.getRow(3);
  headerRow.height = 28;
  const colAligns: Array<'left' | 'center' | 'right'> = [
    'left',
    'center',
    'left',
    'left',
    'left',
    'left',
    'center',
    'center',
    'left',
    'left',
    'left',
    'left',
    'center',
    'center',
    'left',
    'right',
    'right',
    'center',
    'left',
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

  // Data Rows (4+)
  const firstDataRow = 4;
  rows.forEach((r, idx) => {
    const rowNum = firstDataRow + idx;
    const row = ws.getRow(rowNum);
    row.height = 22;
    const isEven = idx % 2 === 1;
    const baseFill = isEven ? 'FFFAF7F1' : 'FFFFFFFF';

    const values: (string | number)[] = [
      r.id,
      r.codeNo || '—',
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
      Number(r.closingBalance) || 0,
      Number(r.activeLoansCount) || 0,
      r.notes || '—',
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: colAligns[colIdx] };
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
        fontColor = 'FF475569';
      } else if (colIdx === 1) {
        fillArgb = r.codeNo ? 'FFFFFBEB' : baseFill;
        fontColor = r.codeNo ? 'FF92400E' : 'FF94A3B8';
        isBold = Boolean(r.codeNo);
      } else if (colIdx === 2) {
        fontColor = 'FF701A35';
        isBold = true;
      } else if (colIdx === 15) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        fillArgb = amt > 0 ? 'FFFFFBF2' : baseFill;
        fontColor = amt > 0 ? 'FF0F172A' : 'FF94A3B8';
        isBold = amt > 0;
      } else if (colIdx === 16) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        fillArgb = amt > 0 ? 'FFEFF6FF' : baseFill;
        fontColor = amt > 0 ? 'FF1D4ED8' : 'FF94A3B8';
        isBold = amt > 0;
      } else if (colIdx === 17) {
        const cnt = Number(val) || 0;
        fillArgb = cnt > 0 ? 'FFECFDF5' : baseFill;
        fontColor = cnt > 0 ? 'FF047857' : 'FF94A3B8';
        isBold = cnt > 0;
      } else if (val === '—') {
        fontColor = 'FF94A3B8';
      }

      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
      cell.font = { name: 'Calibri', size: 10, bold: isBold, color: { argb: fontColor } };
    });
  });

  // AutoFilter over Header + Data
  const lastDataRow = Math.max(firstDataRow, firstDataRow + rows.length - 1);
  ws.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: lastDataRow, column: colCount },
  };

  // Totals Footer Row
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
  footerRow.getCell(3).value = `${rows.length} ${rows.length === 1 ? 'Borrower' : 'Borrowers'}`;
  if (rows.length > 0) {
    footerRow.getCell(16).value = { formula: `SUM(P${firstDataRow}:P${lastDataRow})`, result: totalBorrowed };
    footerRow.getCell(17).value = { formula: `SUM(Q${firstDataRow}:Q${lastDataRow})`, result: totalClosing };
    footerRow.getCell(18).value = { formula: `SUM(R${firstDataRow}:R${lastDataRow})`, result: totalLoans };
  } else {
    footerRow.getCell(16).value = 0;
    footerRow.getCell(17).value = 0;
    footerRow.getCell(18).value = 0;
  }
  footerRow.getCell(16).numFmt = '"₹"#,##0';
  footerRow.getCell(17).numFmt = '"₹"#,##0';

  // Dynamic column widths so no ID, name, or number truncates
  const minWidths = [15, 13, 28, 16, 18, 24, 16, 14, 20, 18, 16, 20, 14, 13, 20, 20, 20, 13, 24];
  headers.forEach((h, colIdx) => {
    const maxDataLen = rows.reduce((max, r) => {
      const cells = [
        r.id,
        r.codeNo || '',
        r.name,
        r.place || 'CHENNAI',
        r.phone || '',
        r.address || '',
        r.aadhaarNumber || '',
        r.panNumber || '',
        r.bankAccountName || '',
        r.bankName || '',
        r.bankBranch || '',
        r.bankAccountNumber || '',
        r.ifscCode || '',
        r.micrCode || '',
        r.upiId || '',
        `₹${(Number(r.totalBorrowed) || 0).toLocaleString('en-IN')}`,
        `₹${(Number(r.closingBalance) || 0).toLocaleString('en-IN')}`,
        String(r.activeLoansCount || 0),
        r.notes || '',
      ];
      return Math.max(max, String(cells[colIdx] ?? '').length);
    }, h.length);
    ws.getColumn(colIdx + 1).width = Math.max(minWidths[colIdx], Math.min(48, maxDataLen + 4));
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

/** Exports selected or filtered customers to an executive A4 Landscape PDF report. */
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
  const marginX = 28;

  const pdfMoney = (v: number) => `INR ${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
  const totalBorrowed = rows.reduce((sum, r) => sum + (Number(r.totalBorrowed) || 0), 0);
  const totalClosing = rows.reduce((sum, r) => sum + (Number(r.closingBalance) || 0), 0);
  const totalLoans = rows.reduce((sum, r) => sum + (Number(r.activeLoansCount) || 0), 0);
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

  // Subtle gold left accent pill in header
  doc.setFillColor(197, 160, 89);
  doc.roundedRect(marginX, 16, 4, 34, 2, 2, 'F');

  doc.setFont('times', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(238, 216, 161);
  doc.text('ASR GROUP', marginX + 12, 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text('CUSTOMER BORROWERS REGISTRY', marginX + 12, 47);

  // Right-aligned metadata in header (single concise count, no duplication)
  const scopeText = subtitleTag
    ? `${subtitleTag} (${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'})`
    : `${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(238, 216, 161);
  doc.text(scopeText, pageWidth - marginX, 29, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(`Generated ${generatedStr}`, pageWidth - marginX, 44, { align: 'right' });

  // 4 Individual Executive KPI Summary Tiles
  const summaryY = 76;
  const summaryH = 38;
  const gap = 10;
  const totalInnerW = pageWidth - marginX * 2;
  const cardW = (totalInnerW - gap * 3) / 4;

  const kpis = [
    { label: 'CLIENTS IN REPORT', value: `${rows.length}`, accent: [112, 26, 53] as [number, number, number] },
    { label: 'TOTAL BORROWED', value: pdfMoney(totalBorrowed), accent: [180, 125, 30] as [number, number, number] },
    { label: 'CLOSING BALANCE', value: pdfMoney(totalClosing), accent: [29, 78, 216] as [number, number, number] },
    { label: 'ACTIVE LOANS', value: `${totalLoans}`, accent: [4, 120, 87] as [number, number, number] },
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
    doc.setFontSize(11);
    doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
    doc.text(kpi.value, cardX + 10, summaryY + 29);
  });

  const bodyRows = rows.map((r, idx) => {
    const kycParts = [
      r.aadhaarNumber ? `Aadhaar: ${r.aadhaarNumber}` : '',
      r.panNumber ? `PAN: ${r.panNumber}` : '',
    ].filter(Boolean);

    const bankParts = [
      r.bankAccountName ? `Holder: ${r.bankAccountName}` : '',
      [r.bankName, r.bankBranch].filter(Boolean).join(' · '),
      r.bankAccountNumber ? `A/C: ${r.bankAccountNumber}` : '',
      [r.ifscCode ? `IFSC: ${r.ifscCode}` : '', r.micrCode ? `MICR: ${r.micrCode}` : ''].filter(Boolean).join(' / '),
      r.upiId ? `UPI: ${r.upiId}` : '',
    ].filter(Boolean);

    const addressBlock = [r.place || 'CHENNAI', r.address ? r.address : ''].filter(Boolean).join('\n');

    return [
      String(idx + 1),
      r.codeNo || r.id,
      r.name,
      addressBlock,
      r.phone || '—',
      kycParts.length > 0 ? kycParts.join('\n') : '—',
      bankParts.length > 0 ? bankParts.join('\n') : '—',
      pdfMoney(r.totalBorrowed),
      pdfMoney(r.closingBalance),
      String(r.activeLoansCount || 0),
      r.notes || '—',
    ];
  });

  autoTable(doc, {
    startY: summaryY + summaryH + 12,
    margin: { left: marginX, right: marginX, bottom: 34 },
    head: [[
      '#',
      'Code',
      'Customer Name',
      'Place & Address',
      'Mobile',
      'KYC Details',
      'Bank & UPI Details',
      'Borrowed',
      'Closing Bal.',
      'Loans',
      'Notes',
    ]],
    body: bodyRows,
    foot: [[
      '',
      '',
      `TOTAL (${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'})`,
      '',
      '',
      '',
      '',
      pdfMoney(totalBorrowed),
      pdfMoney(totalClosing),
      String(totalLoans),
      '',
    ]],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.25,
      cellPadding: { top: 5.5, right: 5.5, bottom: 5.5, left: 5.5 },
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
      cellPadding: { top: 6.5, right: 5.5, bottom: 6.5, left: 5.5 },
    },
    alternateRowStyles: {
      fillColor: [251, 248, 242],
    },
    footStyles: {
      fillColor: [245, 233, 204],
      textColor: [92, 20, 43],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: { top: 6, right: 5.5, bottom: 6, left: 5.5 },
    },
    columnStyles: {
      0: { cellWidth: 22, halign: 'center' },
      1: { cellWidth: 50, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 94, fontStyle: 'bold', textColor: [92, 20, 43] },
      3: { cellWidth: 82 },
      4: { cellWidth: 68 },
      5: { cellWidth: 84 },
      6: { cellWidth: 132 },
      7: { cellWidth: 72, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 66, halign: 'right', textColor: [29, 78, 216] },
      9: { cellWidth: 34, halign: 'center', fontStyle: 'bold' },
      10: { cellWidth: 'auto' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'head') {
        if ([0, 1, 9].includes(hookData.column.index)) hookData.cell.styles.halign = 'center';
        if ([7, 8].includes(hookData.column.index)) hookData.cell.styles.halign = 'right';
      }
      if (hookData.section === 'foot') {
        if ([7, 8].includes(hookData.column.index)) hookData.cell.styles.halign = 'right';
        if (hookData.column.index === 9) hookData.cell.styles.halign = 'center';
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
      doc.text('Confidential Customer Registry', marginX + 52, pageHeight - 12);
      doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
      doc.text(`Page ${data.pageNumber} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, { align: 'right' });
    },
  });

  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(filenamePrefix);
  const finalName = hasDateSuffix ? filenamePrefix : `${filenamePrefix}-${getExportDateStamp()}`;
  doc.save(`${finalName}.pdf`);
}

export interface CompanyExportRow {
  id: string;
  shortCode: string;
  name: string;
  isOutsideParty: boolean;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  totalFunded: number;
  activeLoansCount: number;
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

/** Exports selected or filtered companies to a styled ASR GROUP Excel workbook (.xlsx). */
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

  const ws = workbook.addWorksheet('Funding Companies', {
    views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
    pageSetup: { orientation: 'landscape', fitToPage: true },
  });

  const headers = [
    'Short Code',
    'Company Name',
    'Ownership Type',
    'Opening Balance (INR)',
    'Balance Type',
    'Total Capital Funded (INR)',
    'Funded Loans',
  ];

  const colCount = headers.length;
  const totalFunded = rows.reduce((sum, r) => sum + (Number(r.totalFunded) || 0), 0);
  const totalOpening = rows.reduce((sum, r) => sum + (Number(r.openingBalance) || 0), 0);
  const totalLoans = rows.reduce((sum, r) => sum + (Number(r.activeLoansCount) || 0), 0);

  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell('A1');
  titleCell.value = 'ASR GROUP — FUNDING & PARTNER COMPANIES REGISTRY';
  titleCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 30;

  ws.mergeCells(2, 1, 2, colCount);
  const subtitleCell = ws.getCell('A2');
  subtitleCell.value = `Exported ${new Date().toLocaleString('en-IN')}${subtitleTag ? `   •   ${subtitleTag}` : ''}   •   ${rows.length} ${rows.length === 1 ? 'Company' : 'Companies'}   •   Total Funded: ₹${totalFunded.toLocaleString('en-IN')}`;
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
    'right',
    'center',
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
    row.height = 22;
    const isEven = idx % 2 === 1;
    const baseFill = isEven ? 'FFFAF7F1' : 'FFFFFFFF';

    const values: (string | number)[] = [
      r.shortCode,
      r.name,
      r.isOutsideParty ? 'Outside Party' : 'ASR GROUP Internal',
      Number(r.openingBalance) || 0,
      r.openingBalance > 0 ? (r.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr') : '—',
      Number(r.totalFunded) || 0,
      Number(r.activeLoansCount) || 0,
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.alignment = { vertical: 'middle', horizontal: colAligns[colIdx] };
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
      } else if (colIdx === 3 || colIdx === 5) {
        cell.numFmt = '"₹"#,##0';
        const amt = Number(val) || 0;
        isBold = amt > 0;
        fontColor = amt > 0 ? 'FF0F172A' : 'FF94A3B8';
      } else if (colIdx === 6) {
        isBold = Number(val) > 0;
        fontColor = Number(val) > 0 ? 'FF047857' : 'FF94A3B8';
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
  footerRow.getCell(2).value = `${rows.length} ${rows.length === 1 ? 'Entity' : 'Entities'}`;
  if (rows.length > 0) {
    footerRow.getCell(4).value = { formula: `SUM(D${firstDataRow}:D${lastDataRow})`, result: totalOpening };
    footerRow.getCell(6).value = { formula: `SUM(F${firstDataRow}:F${lastDataRow})`, result: totalFunded };
    footerRow.getCell(7).value = { formula: `SUM(G${firstDataRow}:G${lastDataRow})`, result: totalLoans };
  } else {
    footerRow.getCell(4).value = 0;
    footerRow.getCell(6).value = 0;
    footerRow.getCell(7).value = 0;
  }
  footerRow.getCell(4).numFmt = '"₹"#,##0';
  footerRow.getCell(6).numFmt = '"₹"#,##0';

  [15, 32, 22, 22, 14, 24, 15].forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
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

/** Exports selected or filtered companies to an executive A4 Landscape PDF report. */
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
  const marginX = 28;
  const pdfMoney = (v: number) => `INR ${Math.round(Number(v) || 0).toLocaleString('en-IN')}`;
  const totalFunded = rows.reduce((sum, r) => sum + (Number(r.totalFunded) || 0), 0);
  const totalOpening = rows.reduce((sum, r) => sum + (Number(r.openingBalance) || 0), 0);
  const totalLoans = rows.reduce((sum, r) => sum + (Number(r.activeLoansCount) || 0), 0);
  const asrEntities = rows.filter((r) => !r.isOutsideParty).length;
  const outsideEntities = rows.filter((r) => r.isOutsideParty).length;
  const generatedStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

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
  doc.text('FUNDING & PARTNER COMPANIES REGISTRY', marginX + 12, 47);

  const scopeText = subtitleTag
    ? `${subtitleTag} (${rows.length} ${rows.length === 1 ? 'Company' : 'Companies'})`
    : `${rows.length} ${rows.length === 1 ? 'Company' : 'Companies'}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(238, 216, 161);
  doc.text(scopeText, pageWidth - marginX, 29, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text(`Generated ${generatedStr}`, pageWidth - marginX, 44, { align: 'right' });

  const summaryY = 76;
  const summaryH = 38;
  const gap = 10;
  const cardW = (pageWidth - marginX * 2 - gap * 3) / 4;
  const kpis = [
    { label: 'COMPANIES IN REPORT', value: `${rows.length} (${asrEntities} ASR · ${outsideEntities} Out)`, accent: [112, 26, 53] as [number, number, number] },
    { label: 'TOTAL CAPITAL FUNDED', value: pdfMoney(totalFunded), accent: [180, 125, 30] as [number, number, number] },
    { label: 'OPENING BALANCES', value: pdfMoney(totalOpening), accent: [29, 78, 216] as [number, number, number] },
    { label: 'FUNDED LOAN SPLITS', value: `${totalLoans} Loans`, accent: [4, 120, 87] as [number, number, number] },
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

  const bodyRows = rows.map((r, idx) => [
    String(idx + 1),
    r.shortCode,
    r.name,
    r.isOutsideParty ? 'Outside Party' : 'ASR GROUP Internal',
    r.openingBalance > 0
      ? `${pdfMoney(r.openingBalance)} ${r.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}`
      : '—',
    pdfMoney(r.totalFunded),
    `${r.activeLoansCount || 0}`,
  ]);

  autoTable(doc, {
    startY: summaryY + summaryH + 12,
    margin: { left: marginX, right: marginX, bottom: 34 },
    head: [[
      '#',
      'Short Code',
      'Company Name',
      'Ownership',
      'Opening Balance',
      'Total Funded (INR)',
      'Funded Loans',
    ]],
    body: bodyRows,
    foot: [[
      '',
      '',
      `TOTAL (${rows.length} ${rows.length === 1 ? 'Company' : 'Companies'})`,
      '',
      pdfMoney(totalOpening),
      pdfMoney(totalFunded),
      String(totalLoans),
    ]],
    showFoot: 'lastPage',
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: { top: 6, right: 6, bottom: 6, left: 6 },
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
      cellPadding: { top: 7, right: 6, bottom: 7, left: 6 },
    },
    alternateRowStyles: {
      fillColor: [251, 248, 242],
    },
    footStyles: {
      fillColor: [245, 233, 204],
      textColor: [92, 20, 43],
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: { top: 6.5, right: 6, bottom: 6.5, left: 6 },
    },
    columnStyles: {
      0: { cellWidth: 28, halign: 'center' },
      1: { cellWidth: 78, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 'auto', fontStyle: 'bold', textColor: [92, 20, 43] },
      3: { cellWidth: 120, halign: 'center' },
      4: { cellWidth: 118, halign: 'right' },
      5: { cellWidth: 118, halign: 'right', fontStyle: 'bold' },
      6: { cellWidth: 74, halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'head') {
        if ([0, 1, 3, 6].includes(hookData.column.index)) hookData.cell.styles.halign = 'center';
        if ([4, 5].includes(hookData.column.index)) hookData.cell.styles.halign = 'right';
      }
      if (hookData.section === 'foot') {
        if ([4, 5].includes(hookData.column.index)) hookData.cell.styles.halign = 'right';
        if (hookData.column.index === 6) hookData.cell.styles.halign = 'center';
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
      doc.text('Confidential Companies Registry', marginX + 52, pageHeight - 12);
      doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
      doc.text(`Page ${data.pageNumber} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, { align: 'right' });
    },
  });

  const hasDateSuffix = /\d{4}-\d{2}-\d{2}$/.test(filenamePrefix);
  const finalName = hasDateSuffix ? filenamePrefix : `${filenamePrefix}-${getExportDateStamp()}`;
  doc.save(`${finalName}.pdf`);
}
