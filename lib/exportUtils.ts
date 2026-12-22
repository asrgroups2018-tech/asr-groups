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

/** Exports customers to a styled ASR GROUP Excel workbook (.xlsx). */
export async function exportCustomersToExcel(
  rows: CustomerExcelExportRow[],
  filenamePrefix = 'ASR_Customer_Registry'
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
  subtitleCell.value = `Exported ${new Date().toLocaleString('en-IN')}   •   ${rows.length} ${rows.length === 1 ? 'Client' : 'Clients'}   •   Total Borrowed: ₹${totalBorrowed.toLocaleString('en-IN')}`;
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
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filenamePrefix}_${timestamp}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
