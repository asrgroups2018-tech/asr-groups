import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Customer } from '@/lib/types';

export interface ParsedNewCustomerRow {
  rowNumber: number;
  name: string;
  codeNo?: string;
  place?: string;
  phoneCountryCode?: string;
  phone?: string;
  closingBalance: number;
  address?: string;
  aadhaarNumber?: string;
  panNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  ifscCode?: string;
  micrCode?: string;
  upiId?: string;
  notes?: string;
  errors: string[];
  isValid: boolean;
}

export interface EditableCustomerDraft {
  rowNumber: number;
  name: string;
  codeNo: string;
  place: string;
  phoneCountryCode: string;
  phone: string;
  closingBalance: number;
  address: string;
  aadhaarNumber: string;
  panNumber: string;
  bankAccountName: string;
  bankName: string;
  bankBranch: string;
  bankAccountNumber: string;
  ifscCode: string;
  micrCode: string;
  upiId: string;
  notes: string;
}

const SAMPLE_MARKER = '[SAMPLE EXAMPLE - AUTO SKIPPED]';
const ENTRY_START_MARKER = 'TYPE YOUR NEW CUSTOMERS BELOW';

function getDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

interface CustomerColumnMeta {
  key: string;
  header: string;
  guide: string;
  width: number;
  group: 'identity' | 'kyc' | 'bank' | 'notes';
  numFmt?: string;
}

const CUSTOMER_TEMPLATE_COLUMNS: CustomerColumnMeta[] = [
  { key: 'name', header: 'Client Name *', guide: 'Required · Full borrower or trade name', width: 28, group: 'identity' },
  { key: 'codeNo', header: 'Code No', guide: 'Optional · Register code e.g. TN-101', width: 15, group: 'identity' },
  { key: 'place', header: 'Place / City', guide: 'Optional · e.g. CHENNAI, SALEM', width: 18, group: 'identity' },
  { key: 'phoneCountryCode', header: 'Country Code', guide: 'Optional · e.g. +91', width: 13, group: 'identity' },
  { key: 'phone', header: 'Mobile Number', guide: 'Optional · 10-digit phone number', width: 17, group: 'identity' },
  { key: 'closingBalance', header: 'Opening Balance (INR)', guide: 'Optional · Amount >= 0 (default 0)', width: 18, group: 'identity', numFmt: '#,##0' },
  { key: 'address', header: 'Full Address', guide: 'Optional · Street, landmark, city, PIN', width: 32, group: 'identity' },
  { key: 'aadhaarNumber', header: 'Aadhaar Number', guide: 'Optional · 12-digit Aadhaar no', width: 18, group: 'kyc' },
  { key: 'panNumber', header: 'PAN Card', guide: 'Optional · e.g. ABCDE1234F', width: 16, group: 'kyc' },
  { key: 'bankAccountName', header: 'Account Holder', guide: 'Optional · Name on bank passbook', width: 22, group: 'bank' },
  { key: 'bankName', header: 'Bank Name', guide: 'Optional · e.g. HDFC Bank, SBI', width: 19, group: 'bank' },
  { key: 'bankBranch', header: 'Branch Name', guide: 'Optional · e.g. T. Nagar Branch', width: 20, group: 'bank' },
  { key: 'bankAccountNumber', header: 'Account Number', guide: 'Optional · Bank account digits', width: 21, group: 'bank' },
  { key: 'ifscCode', header: 'IFSC Code', guide: 'Optional · e.g. HDFC0001234', width: 16, group: 'bank' },
  { key: 'micrCode', header: 'MICR Code', guide: 'Optional · 9-digit MICR code', width: 15, group: 'bank' },
  { key: 'upiId', header: 'UPI ID', guide: 'Optional · e.g. client@okicici', width: 23, group: 'bank' },
  { key: 'notes', header: 'Notes', guide: 'Optional · Guarantor or reminders', width: 32, group: 'notes' },
];

const GROUP_HEADER_FILLS: Record<CustomerColumnMeta['group'], string> = {
  identity: 'FF701A35',
  kyc: 'FF5B3A18',
  bank: 'FF0F5132',
  notes: 'FF1E293B',
};

function colIndexToLetter(col1Based: number): string {
  let n = col1Based;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export async function downloadNewCustomerExcelTemplate(customers: Customer[]): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ASR GROUP';
  wb.created = new Date();

  const ws = wb.addWorksheet('New Customers Import', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  const lastColLetter = colIndexToLetter(CUSTOMER_TEMPLATE_COLUMNS.length);

  // Row 1: Executive Title Banner
  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value =
    'ASR GROUP — BORROWERS & CUSTOMERS IMPORT TEMPLATE (IDENTITY · CONTACT · KYC DOCUMENTS · BANK & UPI DETAILS)';
  titleCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF521127' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Column Headers + Widths
  const headerRow = ws.getRow(2);
  headerRow.height = 26;
  CUSTOMER_TEMPLATE_COLUMNS.forEach((col, i) => {
    const colIdx = i + 1;
    ws.getColumn(colIdx).width = col.width;
    if (col.numFmt) ws.getColumn(colIdx).numFmt = col.numFmt;

    const cell = headerRow.getCell(colIdx);
    cell.value = col.header;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GROUP_HEADER_FILLS[col.group] } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  // Row 3: Plain-English Helper Row
  const guideRow = ws.getRow(3);
  guideRow.height = 26;
  CUSTOMER_TEMPLATE_COLUMNS.forEach((col, i) => {
    const cell = guideRow.getCell(i + 1);
    cell.value = col.guide;
    cell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: 'FF4B1D30' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF6EA' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFC5A059' } },
      left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
    };
  });

  // Rows 4 & 5: Up to 2 Live Sample Examples from existing DB customers
  const sampleSources = [
    customers.find((c) => Boolean(c.phone || c.bankName || c.codeNo)) || customers[0],
    customers.find((c, idx) => idx > 0 && Boolean(c.place)) || customers[1],
  ].filter((c): c is Customer => Boolean(c));

  sampleSources.forEach((cust, idx) => {
    const row = ws.getRow(4 + idx);
    row.height = 22;
    const values = [
      cust.name,
      cust.codeNo || '',
      cust.place || '',
      cust.phoneCountryCode || '+91',
      cust.phone || '',
      Number(cust.closingBalance) || 0,
      cust.address || '',
      cust.aadhaarNumber || '',
      cust.panNumber || '',
      cust.bankAccountName || '',
      cust.bankName || '',
      cust.bankBranch || '',
      cust.bankAccountNumber || '',
      cust.ifscCode || '',
      cust.micrCode || '',
      cust.upiId || '',
      `${SAMPLE_MARKER} Existing DB borrower reference`,
    ];

    values.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });

  // Divider row right before user entry rows
  const dividerRowIdx = 4 + sampleSources.length;
  ws.mergeCells(`A${dividerRowIdx}:${lastColLetter}${dividerRowIdx}`);
  const dividerCell = ws.getCell(`A${dividerRowIdx}`);
  dividerCell.value = `▼ ${ENTRY_START_MARKER} (Sample rows above are skipped automatically on upload)`;
  dividerCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
  dividerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  dividerCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(dividerRowIdx).height = 22;

  const firstInputRow = dividerRowIdx + 1;
  for (let r = firstInputRow; r < firstInputRow + 100; r++) {
    const row = ws.getRow(r);
    row.height = 21;
    // Country code dropdown
    row.getCell(4).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"+91,+971,+1,+44,+65,+60"'],
    };
  }

  // Sheet 2: Easy Guide & Existing Registered Borrowers
  const guideWs = wb.addWorksheet('Guide & Existing Customers');
  guideWs.columns = [
    { width: 24 },
    { width: 34 },
    { width: 20 },
    { width: 22 },
  ];

  guideWs.mergeCells('A1:D1');
  const gTitle = guideWs.getCell('A1');
  gTitle.value = 'SIMPLE IMPORT INSTRUCTIONS & EXISTING REGISTERED CUSTOMERS';
  gTitle.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFEED8A1' } };
  gTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
  gTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  guideWs.getRow(1).height = 26;

  const tips = [
    ['1. Required Column', 'Only "Client Name *" is compulsory. Code No, Place, Mobile, KYC, Bank, UPI, and Notes are all optional.'],
    ['2. Avoid Duplicates', 'Use unique client names (and unique Code No if filled). Already-registered customers listed below are flagged automatically.'],
    ['3. Sample Rows', 'The gray sample rows at the top of Sheet 1 are for reference only and are automatically skipped during upload.'],
    ['4. Review Before Saving', 'After uploading, tick/untick rows, click Edit to fix mistakes inline, or Delete unwanted rows before committing to the database.'],
  ];
  tips.forEach((tip, idx) => {
    const row = guideWs.getRow(3 + idx);
    row.getCell(1).value = tip[0];
    row.getCell(1).font = { bold: true, color: { argb: 'FF701A35' } };
    guideWs.mergeCells(`B${3 + idx}:D${3 + idx}`);
    row.getCell(2).value = tip[1];
    row.getCell(2).alignment = { wrapText: true };
    row.height = 24;
  });

  const listHeaderRowIdx = 9;
  const lh = guideWs.getRow(listHeaderRowIdx);
  ['Client Name', 'Code No', 'Place / City', 'Opening Balance'].forEach((h, idx) => {
    const cell = lh.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF521127' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  lh.height = 24;

  customers.forEach((cust, idx) => {
    const r = guideWs.getRow(listHeaderRowIdx + 1 + idx);
    r.getCell(1).value = cust.name;
    r.getCell(1).font = { bold: true };
    r.getCell(2).value = cust.codeNo || '-';
    r.getCell(3).value = cust.place || '-';
    r.getCell(4).value = Number(cust.closingBalance) || 0;
    r.getCell(4).numFmt = '#,##0';
    r.height = 20;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `ASR-Customers-Import-Template-${getDateStamp()}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

function normalizeHeader(text: unknown): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[*()₹:.\-/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseCleanNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '')
    .replace(/[₹,\s]/g, '')
    .trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function cleanText(val: unknown): string {
  return String(val ?? '').trim();
}

export function revalidateImportedCustomerRow(
  draft: EditableCustomerDraft,
  existingCustomers: Customer[],
  duplicateNamesInBatch: Set<string> = new Set(),
  duplicateCodeNosInBatch: Set<string> = new Set()
): ParsedNewCustomerRow {
  const errors: string[] = [];
  const name = draft.name.trim();
  const codeNo = draft.codeNo.trim();
  const normalizedName = name.toUpperCase();
  const normalizedCode = codeNo.toUpperCase();

  if (!name) errors.push('Client Name is required.');

  const closingBalance = Number(draft.closingBalance);
  if (!Number.isFinite(closingBalance) || closingBalance < 0) {
    errors.push('Opening Balance must be zero or positive.');
  }

  if (normalizedName) {
    const matchedNameDb = existingCustomers.find(
      (c) => c.name.trim().toUpperCase() === normalizedName
    );
    if (matchedNameDb) {
      errors.push(`Client "${matchedNameDb.name}" already exists in database.`);
    } else if (duplicateNamesInBatch.has(normalizedName)) {
      errors.push(`Duplicate client "${name}" appears in an earlier row.`);
    }
  }

  if (normalizedCode) {
    const matchedCodeDb = existingCustomers.find(
      (c) => String(c.codeNo || '').trim().toUpperCase() === normalizedCode
    );
    if (matchedCodeDb) {
      errors.push(`Code No "${codeNo}" already used by ${matchedCodeDb.name}.`);
    } else if (duplicateCodeNosInBatch.has(normalizedCode)) {
      errors.push(`Duplicate Code No "${codeNo}" appears in an earlier row.`);
    }
  }

  const phone = cleanText(draft.phone);

  return {
    rowNumber: draft.rowNumber,
    name,
    codeNo: codeNo || undefined,
    place: cleanText(draft.place) || undefined,
    phoneCountryCode: phone ? cleanText(draft.phoneCountryCode) || '+91' : undefined,
    phone: phone || undefined,
    closingBalance: Math.max(0, Number.isFinite(closingBalance) ? closingBalance : 0),
    address: cleanText(draft.address) || undefined,
    aadhaarNumber: cleanText(draft.aadhaarNumber) || undefined,
    panNumber: cleanText(draft.panNumber).toUpperCase() || undefined,
    bankAccountName: cleanText(draft.bankAccountName) || undefined,
    bankName: cleanText(draft.bankName) || undefined,
    bankBranch: cleanText(draft.bankBranch) || undefined,
    bankAccountNumber: cleanText(draft.bankAccountNumber) || undefined,
    ifscCode: cleanText(draft.ifscCode).toUpperCase() || undefined,
    micrCode: cleanText(draft.micrCode) || undefined,
    upiId: cleanText(draft.upiId) || undefined,
    notes: cleanText(draft.notes) || undefined,
    errors,
    isValid: errors.length === 0,
  };
}

export async function parseNewCustomerExcelFile(
  file: File,
  existingCustomers: Customer[]
): Promise<ParsedNewCustomerRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName =
    wb.SheetNames.find(
      (s) => s.toLowerCase().includes('import') || s.toLowerCase().includes('customer')
    ) || wb.SheetNames[0];
  if (!sheetName) return [];

  const sheet = wb.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  // Locate header row cleanly
  let headerIdx = -1;
  for (let r = 0; r < Math.min(10, rawMatrix.length); r++) {
    const row = rawMatrix[r] || [];
    const normalizedCells = row.map(normalizeHeader);
    if (
      normalizedCells.some(
        (c) =>
          c === 'client name' ||
          c === 'customer name' ||
          c === 'borrower name' ||
          c === 'name'
      )
    ) {
      headerIdx = r;
      break;
    }
  }
  if (headerIdx === -1) return [];

  const headers = (rawMatrix[headerIdx] || []).map(normalizeHeader);
  const findCol = (aliases: string[]): number => {
    for (const alias of aliases) {
      const idx = headers.findIndex((h) => h === alias || h.startsWith(alias));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const colMap = {
    name: findCol(['client name', 'customer name', 'borrower name', 'name']),
    codeNo: findCol(['code no', 'client code', 'customer code', 'code']),
    place: findCol(['place city', 'place', 'city', 'region']),
    phoneCountryCode: findCol(['country code', 'phone country']),
    phone: findCol(['mobile number', 'contact number', 'phone', 'mobile']),
    closingBalance: findCol(['opening balance', 'closing balance', 'opening bal']),
    address: findCol(['full address', 'registered address', 'address']),
    aadhaarNumber: findCol(['aadhaar number', 'aadhaar']),
    panNumber: findCol(['pan card', 'pan number', 'pan']),
    bankAccountName: findCol(['account holder', 'bank account name', 'holder name']),
    bankName: findCol(['bank name', 'bank']),
    bankBranch: findCol(['branch name', 'bank branch', 'branch']),
    bankAccountNumber: findCol(['account number', 'bank account number', 'account no']),
    ifscCode: findCol(['ifsc code', 'ifsc']),
    micrCode: findCol(['micr code', 'micr']),
    upiId: findCol(['upi id', 'upi']),
    notes: findCol(['notes', 'remarks']),
  };

  const results: ParsedNewCustomerRow[] = [];
  const seenNames = new Set<string>();
  const seenCodes = new Set<string>();

  for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
    const row = rawMatrix[r] || [];
    const rowStr = row.map((c) => String(c ?? '').trim()).join(' ').trim();
    if (!rowStr) continue;

    // Skip guide row, live reference rows, or divider marker row
    if (
      rowStr.includes(SAMPLE_MARKER) ||
      rowStr.includes(ENTRY_START_MARKER) ||
      rowStr.toLowerCase().includes('required · full borrower')
    ) {
      continue;
    }

    const nonEmptyCount = row.filter((c) => String(c ?? '').trim().length > 0).length;
    if (nonEmptyCount === 0) continue;

    const read = (idx: number) => (idx >= 0 ? cleanText(row[idx]) : '');

    const rawOpening = parseCleanNumber(
      colMap.closingBalance >= 0 ? row[colMap.closingBalance] : 0
    );

    const draft: EditableCustomerDraft = {
      rowNumber: r + 1,
      name: read(colMap.name),
      codeNo: read(colMap.codeNo),
      place: read(colMap.place),
      phoneCountryCode: read(colMap.phoneCountryCode) || '+91',
      phone: read(colMap.phone),
      closingBalance: Number.isFinite(rawOpening) ? rawOpening : -1,
      address: read(colMap.address),
      aadhaarNumber: read(colMap.aadhaarNumber),
      panNumber: read(colMap.panNumber).toUpperCase(),
      bankAccountName: read(colMap.bankAccountName),
      bankName: read(colMap.bankName),
      bankBranch: read(colMap.bankBranch),
      bankAccountNumber: read(colMap.bankAccountNumber),
      ifscCode: read(colMap.ifscCode).toUpperCase(),
      micrCode: read(colMap.micrCode),
      upiId: read(colMap.upiId),
      notes: read(colMap.notes),
    };

    const validated = revalidateImportedCustomerRow(
      draft,
      existingCustomers,
      seenNames,
      seenCodes
    );

    if (validated.name) {
      seenNames.add(validated.name.toUpperCase());
    }
    if (validated.codeNo) {
      seenCodes.add(validated.codeNo.toUpperCase());
    }
    results.push(validated);
  }

  return results;
}
