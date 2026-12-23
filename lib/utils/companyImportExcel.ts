import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { Company, CompanyBankAccount } from '@/lib/types';

export interface ParsedNewCompanyRow {
  rowNumber: number;
  name: string;
  shortCode: string;
  isOutsideParty: boolean;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  gstNumber?: string;
  ownerName?: string;
  phoneCountryCode?: string;
  phone?: string;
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
  extraBankAccounts: CompanyBankAccount[];
  notes?: string;
  matchedCompanyId?: string;
  errors: string[];
  isValid: boolean;
}

export interface EditableCompanyDraft {
  rowNumber: number;
  name: string;
  shortCode: string;
  isOutsideParty: boolean;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  gstNumber: string;
  ownerName: string;
  phoneCountryCode: string;
  phone: string;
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
  extraBankAccounts: CompanyBankAccount[];
  notes: string;
}

const SAMPLE_MARKER = '[SAMPLE EXAMPLE - AUTO SKIPPED]';
const ENTRY_START_MARKER = 'TYPE YOUR NEW COMPANIES BELOW';

function getDateStamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

interface CompanyColumnMeta {
  key: string;
  header: string;
  guide: string;
  width: number;
  group: 'identity' | 'kyc' | 'primaryBank' | 'extraBank' | 'notes';
  numFmt?: string;
}

const COMPANY_TEMPLATE_COLUMNS: CompanyColumnMeta[] = [
  { key: 'name', header: 'Company Name *', guide: 'Required · Full legal or trade name', width: 28, group: 'identity' },
  { key: 'shortCode', header: 'Short Code *', guide: 'Required · Unique ticker e.g. SGT', width: 15, group: 'identity' },
  { key: 'ownership', header: 'Ownership Type', guide: 'ASR GROUP or Outside Party', width: 18, group: 'identity' },
  { key: 'openingBalance', header: 'Opening Balance (INR)', guide: 'Optional amount (default 0)', width: 18, group: 'identity', numFmt: '#,##0' },
  { key: 'openingType', header: 'Opening Type', guide: 'DEBIT or CREDIT', width: 14, group: 'identity' },
  { key: 'gstNumber', header: 'GST Number (GSTIN)', guide: 'Optional · e.g. 33AABCA1234F1Z5', width: 22, group: 'kyc' },
  { key: 'ownerName', header: 'Owner / Proprietor', guide: 'Optional · Director or owner name', width: 22, group: 'kyc' },
  { key: 'phoneCountryCode', header: 'Country Code', guide: 'Optional · e.g. +91', width: 13, group: 'kyc' },
  { key: 'phone', header: 'Contact Number', guide: 'Optional · Mobile or office no', width: 17, group: 'kyc' },
  { key: 'address', header: 'Registered Address', guide: 'Optional · Full street/city/PIN', width: 32, group: 'kyc' },
  { key: 'aadhaarNumber', header: 'Owner Aadhaar', guide: 'Optional · 12-digit Aadhaar', width: 18, group: 'kyc' },
  { key: 'panNumber', header: 'PAN Card', guide: 'Optional · e.g. AABCA1234F', width: 16, group: 'kyc' },
  { key: 'bankAccountName', header: 'Account Holder', guide: 'Optional · Passbook holder name', width: 22, group: 'primaryBank' },
  { key: 'bankName', header: 'Bank Name', guide: 'Optional · e.g. HDFC Bank', width: 19, group: 'primaryBank' },
  { key: 'bankBranch', header: 'Branch Name', guide: 'Optional · e.g. T. Nagar, Chennai', width: 20, group: 'primaryBank' },
  { key: 'bankAccountNumber', header: 'Account Number', guide: 'Optional · Bank account digits', width: 21, group: 'primaryBank' },
  { key: 'ifscCode', header: 'IFSC Code', guide: 'Optional · e.g. HDFC0001234', width: 16, group: 'primaryBank' },
  { key: 'micrCode', header: 'MICR Code', guide: 'Optional · 9-digit MICR', width: 15, group: 'primaryBank' },
  { key: 'upiId', header: 'UPI ID', guide: 'Optional · e.g. company@hdfcbank', width: 23, group: 'primaryBank' },
  { key: 'extraLabel', header: 'Extra Bank Label', guide: 'Optional · e.g. Collection A/c', width: 19, group: 'extraBank' },
  { key: 'extraAccountName', header: 'Extra Bank Holder', guide: 'Optional · Second A/c holder', width: 21, group: 'extraBank' },
  { key: 'extraBankName', header: 'Extra Bank Name', guide: 'Optional · Second bank name', width: 18, group: 'extraBank' },
  { key: 'extraBranch', header: 'Extra Bank Branch', guide: 'Optional · Second branch name', width: 19, group: 'extraBank' },
  { key: 'extraAccountNumber', header: 'Extra Account Number', guide: 'Optional · Second A/c number', width: 21, group: 'extraBank' },
  { key: 'extraIfsc', header: 'Extra IFSC Code', guide: 'Optional · Second A/c IFSC', width: 16, group: 'extraBank' },
  { key: 'extraMicr', header: 'Extra MICR Code', guide: 'Optional · Second A/c MICR', width: 15, group: 'extraBank' },
  { key: 'extraUpi', header: 'Extra UPI ID', guide: 'Optional · Second UPI ID', width: 22, group: 'extraBank' },
  { key: 'notes', header: 'Notes', guide: 'Optional instructions/remarks', width: 32, group: 'notes' },
];

const GROUP_HEADER_FILLS: Record<CompanyColumnMeta['group'], string> = {
  identity: 'FF701A35',
  kyc: 'FF5B3A18',
  primaryBank: 'FF0F5132',
  extraBank: 'FF1E3A8A',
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

export async function downloadNewCompanyExcelTemplate(companies: Company[]): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ASR GROUP';
  wb.created = new Date();

  const ws = wb.addWorksheet('New Companies Import', {
    views: [{ state: 'frozen', ySplit: 3 }],
  });

  const lastColLetter = colIndexToLetter(COMPANY_TEMPLATE_COLUMNS.length);

  // Row 1: Executive Title Banner
  ws.mergeCells(`A1:${lastColLetter}1`);
  const titleCell = ws.getCell('A1');
  titleCell.value =
    'ASR GROUP — FUNDING COMPANIES IMPORT TEMPLATE (BASIC DETAILS · OWNER KYC · PRIMARY BANK · EXTRA BANK)';
  titleCell.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFEED8A1' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF521127' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Column Headers + Widths
  const headerRow = ws.getRow(2);
  headerRow.height = 26;
  COMPANY_TEMPLATE_COLUMNS.forEach((col, i) => {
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

  // Row 3: Simple Non-Technical Guidance Row
  const guideRow = ws.getRow(3);
  guideRow.height = 26;
  COMPANY_TEMPLATE_COLUMNS.forEach((col, i) => {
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

  // Rows 4 & 5: Up to 2 Live Reference Examples from Existing DB Companies
  const sampleSources = [
    companies.find((c) => !c.isOutsideParty) || companies[0],
    companies.find((c) => c.isOutsideParty) || companies[1],
  ].filter((c): c is Company => Boolean(c));

  sampleSources.forEach((comp, idx) => {
    const extra0 = comp.extraBankAccounts?.[0];
    const row = ws.getRow(4 + idx);
    row.height = 22;
    const values = [
      comp.name,
      comp.shortCode,
      comp.isOutsideParty ? 'Outside Party' : 'ASR GROUP',
      Number(comp.openingBalance) || 0,
      comp.openingBalanceType || 'DEBIT',
      comp.gstNumber || '',
      comp.ownerName || '',
      comp.phoneCountryCode || '+91',
      comp.phone || '',
      comp.address || '',
      comp.aadhaarNumber || '',
      comp.panNumber || '',
      comp.bankAccountName || '',
      comp.bankName || '',
      comp.bankBranch || '',
      comp.bankAccountNumber || '',
      comp.ifscCode || '',
      comp.micrCode || '',
      comp.upiId || '',
      extra0?.label || '',
      extra0?.bankAccountName || '',
      extra0?.bankName || '',
      extra0?.bankBranch || '',
      extra0?.bankAccountNumber || '',
      extra0?.ifscCode || '',
      extra0?.micrCode || '',
      extra0?.upiId || '',
      `${SAMPLE_MARKER} Existing DB company reference`,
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
  for (let r = firstInputRow; r < firstInputRow + 60; r++) {
    const row = ws.getRow(r);
    row.height = 21;
    // Ownership dropdown
    row.getCell(3).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"ASR GROUP,Outside Party"'],
    };
    // Opening type dropdown
    row.getCell(5).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"DEBIT,CREDIT"'],
    };
    // Country code dropdown
    row.getCell(8).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"+91,+971,+1,+44,+65,+60"'],
    };
  }

  // Sheet 2: Easy Guide & Live Registered Companies Reference
  const guideWs = wb.addWorksheet('Guide & Existing Companies');
  guideWs.columns = [
    { width: 22 },
    { width: 34 },
    { width: 22 },
    { width: 24 },
  ];

  guideWs.mergeCells('A1:D1');
  const gTitle = guideWs.getCell('A1');
  gTitle.value = 'SIMPLE IMPORT INSTRUCTIONS & EXISTING REGISTERED COMPANIES';
  gTitle.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFEED8A1' } };
  gTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
  gTitle.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  guideWs.getRow(1).height = 26;

  const tips = [
    ['1. Required Columns', 'Only "Company Name *" and "Short Code *" are compulsory. Every other field (GST, Owner, PAN, Bank, Extra Bank) is optional.'],
    ['2. Short Code Rule', 'Use a unique short code that is not already listed below (e.g. SGT, VKC).'],
    ['3. Sample Rows', 'The gray sample rows at the top of Sheet 1 are for reference only and are automatically skipped during upload.'],
    ['4. Review Before Saving', 'After uploading, you can tick/untick rows, click Edit to fix mistakes, or Delete any unwanted row before committing to the database.'],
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
  ['Existing Short Code', 'Company Name', 'Ownership Type', 'Company ID'].forEach((h, idx) => {
    const cell = lh.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF521127' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  lh.height = 24;

  companies.forEach((comp, idx) => {
    const r = guideWs.getRow(listHeaderRowIdx + 1 + idx);
    r.getCell(1).value = comp.shortCode;
    r.getCell(1).font = { bold: true };
    r.getCell(2).value = comp.name;
    r.getCell(3).value = comp.isOutsideParty ? 'Outside Party' : 'ASR GROUP Internal';
    r.getCell(4).value = comp.id;
    r.height = 20;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `ASR-Companies-Import-Template-${getDateStamp()}.xlsx`;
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

function parseOutsidePartyFlag(raw: string): boolean {
  const up = raw.trim().toUpperCase();
  return (
    up.includes('OUTSIDE') ||
    up === 'EXTERNAL' ||
    up === 'SYNDICATE' ||
    up === 'PARTNER' ||
    up === 'YES' ||
    up === 'TRUE'
  );
}

export function revalidateImportedCompanyRow(
  draft: EditableCompanyDraft,
  existingCompanies: Company[],
  duplicateShortCodesInBatch: Set<string> = new Set()
): ParsedNewCompanyRow {
  const errors: string[] = [];
  const name = draft.name.trim();
  const shortCode = draft.shortCode.trim().toUpperCase();

  if (!name) errors.push('Company Name is required.');
  if (!shortCode) errors.push('Short Code is required.');

  const openingBalance = Number(draft.openingBalance);
  if (!Number.isFinite(openingBalance) || openingBalance < 0) {
    errors.push('Opening Balance must be zero or positive.');
  }

  const matchedDb = shortCode
    ? existingCompanies.find((c) => c.shortCode.trim().toUpperCase() === shortCode)
    : undefined;
  if (matchedDb) {
    errors.push(`Short Code "${shortCode}" already exists (${matchedDb.name}).`);
  } else if (shortCode && duplicateShortCodesInBatch.has(shortCode)) {
    errors.push(`Duplicate Short Code "${shortCode}" appears in an earlier row.`);
  }

  const extraBanks = (draft.extraBankAccounts || [])
    .map((b, idx): CompanyBankAccount | null => {
      const cleaned: CompanyBankAccount = {
        id: b.id || `bank-${idx + 1}`,
        label: cleanText(b.label) || undefined,
        bankAccountName: cleanText(b.bankAccountName) || undefined,
        bankName: cleanText(b.bankName) || undefined,
        bankBranch: cleanText(b.bankBranch) || undefined,
        bankAccountNumber: cleanText(b.bankAccountNumber) || undefined,
        ifscCode: cleanText(b.ifscCode).toUpperCase() || undefined,
        micrCode: cleanText(b.micrCode) || undefined,
        upiId: cleanText(b.upiId) || undefined,
      };
      const hasAny = Boolean(
        cleaned.label ||
          cleaned.bankAccountName ||
          cleaned.bankName ||
          cleaned.bankBranch ||
          cleaned.bankAccountNumber ||
          cleaned.ifscCode ||
          cleaned.micrCode ||
          cleaned.upiId
      );
      return hasAny ? cleaned : null;
    })
    .filter((b): b is CompanyBankAccount => b !== null);

  const phone = cleanText(draft.phone);

  return {
    rowNumber: draft.rowNumber,
    name,
    shortCode,
    isOutsideParty: Boolean(draft.isOutsideParty),
    openingBalance: Math.max(0, Number.isFinite(openingBalance) ? openingBalance : 0),
    openingBalanceType: draft.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT',
    gstNumber: cleanText(draft.gstNumber).toUpperCase() || undefined,
    ownerName: cleanText(draft.ownerName) || undefined,
    phoneCountryCode: phone ? cleanText(draft.phoneCountryCode) || '+91' : undefined,
    phone: phone || undefined,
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
    extraBankAccounts: extraBanks,
    notes: cleanText(draft.notes) || undefined,
    matchedCompanyId: matchedDb?.id,
    errors,
    isValid: errors.length === 0,
  };
}

export async function parseNewCompanyExcelFile(
  file: File,
  existingCompanies: Company[]
): Promise<ParsedNewCompanyRow[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', cellDates: false });
  const sheetName =
    wb.SheetNames.find((s) => s.toLowerCase().includes('import') || s.toLowerCase().includes('compan')) ||
    wb.SheetNames[0];
  if (!sheetName) return [];

  const sheet = wb.Sheets[sheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });

  // Locate header row cleanly
  let headerIdx = -1;
  for (let r = 0; r < Math.min(10, rawMatrix.length); r++) {
    const row = rawMatrix[r] || [];
    const normalizedCells = row.map(normalizeHeader);
    if (
      normalizedCells.some((c) => c === 'company name' || c === 'entity name' || c === 'name') &&
      normalizedCells.some((c) => c === 'short code' || c === 'code' || c === 'short_code')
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
    name: findCol(['company name', 'entity name', 'name']),
    shortCode: findCol(['short code', 'company code', 'code']),
    ownership: findCol(['ownership type', 'ownership', 'party type', 'is outside']),
    openingBalance: findCol(['opening balance', 'opening bal']),
    openingType: findCol(['opening type', 'balance type', 'dr cr']),
    gstNumber: findCol(['gst number', 'gstin', 'gst']),
    ownerName: findCol(['owner proprietor', 'owner name', 'proprietor', 'director', 'owner']),
    phoneCountryCode: findCol(['country code', 'phone country']),
    phone: findCol(['contact number', 'mobile number', 'phone', 'mobile']),
    address: findCol(['registered address', 'office address', 'address']),
    aadhaarNumber: findCol(['owner aadhaar', 'aadhaar number', 'aadhaar']),
    panNumber: findCol(['pan card', 'pan number', 'pan']),
    bankAccountName: findCol(['account holder', 'bank account name', 'holder name']),
    bankName: findCol(['bank name', 'bank']),
    bankBranch: findCol(['branch name', 'bank branch', 'branch']),
    bankAccountNumber: findCol(['account number', 'bank account number', 'account no']),
    ifscCode: findCol(['ifsc code', 'ifsc']),
    micrCode: findCol(['micr code', 'micr']),
    upiId: findCol(['upi id', 'upi']),
    extraLabel: findCol(['extra bank label', 'second bank label']),
    extraAccountName: findCol(['extra bank holder', 'extra holder']),
    extraBankName: findCol(['extra bank name']),
    extraBranch: findCol(['extra bank branch', 'extra branch']),
    extraAccountNumber: findCol(['extra account number', 'extra account no']),
    extraIfsc: findCol(['extra ifsc code', 'extra ifsc']),
    extraMicr: findCol(['extra micr code', 'extra micr']),
    extraUpi: findCol(['extra upi id', 'extra upi']),
    notes: findCol(['notes', 'remarks']),
  };

  const results: ParsedNewCompanyRow[] = [];
  const seenCodes = new Set<string>();

  for (let r = headerIdx + 1; r < rawMatrix.length; r++) {
    const row = rawMatrix[r] || [];
    const rowStr = row.map((c) => String(c ?? '').trim()).join(' ').trim();
    if (!rowStr) continue;

    // Skip template guide row, live example rows, or visual divider row
    if (
      rowStr.includes(SAMPLE_MARKER) ||
      rowStr.includes(ENTRY_START_MARKER) ||
      rowStr.toLowerCase().includes('required · full legal')
    ) {
      continue;
    }

    const read = (idx: number) => (idx >= 0 ? cleanText(row[idx]) : '');

    const rawName = read(colMap.name);
    const rawCode = read(colMap.shortCode);
    const rawNotes = read(colMap.notes);

    // Skip untouched template rows if both core fields empty and everything else empty
    const nonEmptyCount = row.filter((c) => String(c ?? '').trim().length > 0).length;
    if (nonEmptyCount === 0) continue;

    const rawOpening = parseCleanNumber(colMap.openingBalance >= 0 ? row[colMap.openingBalance] : 0);
    const openingTypeRaw = read(colMap.openingType).toUpperCase();
    const openingBalanceType: 'DEBIT' | 'CREDIT' = openingTypeRaw.includes('CR') ? 'CREDIT' : 'DEBIT';

    const extraBank: CompanyBankAccount = {
      id: `bank-${r + 1}`,
      label: read(colMap.extraLabel) || undefined,
      bankAccountName: read(colMap.extraAccountName) || undefined,
      bankName: read(colMap.extraBankName) || undefined,
      bankBranch: read(colMap.extraBranch) || undefined,
      bankAccountNumber: read(colMap.extraAccountNumber) || undefined,
      ifscCode: read(colMap.extraIfsc).toUpperCase() || undefined,
      micrCode: read(colMap.extraMicr) || undefined,
      upiId: read(colMap.extraUpi) || undefined,
    };
    const hasExtraBank = Boolean(
      extraBank.label ||
        extraBank.bankAccountName ||
        extraBank.bankName ||
        extraBank.bankBranch ||
        extraBank.bankAccountNumber ||
        extraBank.ifscCode ||
        extraBank.micrCode ||
        extraBank.upiId
    );

    const draft: EditableCompanyDraft = {
      rowNumber: r + 1,
      name: rawName,
      shortCode: rawCode.toUpperCase(),
      isOutsideParty: parseOutsidePartyFlag(read(colMap.ownership)),
      openingBalance: Number.isFinite(rawOpening) ? rawOpening : -1,
      openingBalanceType,
      gstNumber: read(colMap.gstNumber).toUpperCase(),
      ownerName: read(colMap.ownerName),
      phoneCountryCode: read(colMap.phoneCountryCode) || '+91',
      phone: read(colMap.phone),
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
      extraBankAccounts: hasExtraBank ? [extraBank] : [],
      notes: rawNotes,
    };

    const validated = revalidateImportedCompanyRow(draft, existingCompanies, seenCodes);
    if (validated.shortCode) {
      seenCodes.add(validated.shortCode);
    }
    results.push(validated);
  }

  return results;
}
