import { getTursoClient } from './turso';
import { initializeSchema } from './schema';
import { AuditActor, Company, CompanyBankAccount } from '@/lib/types';
import { logAudit } from './administration';
import { getCompanyShareForPaidAmount, getInstallmentPaidAmount, isPaidStatus } from '@/lib/utils/statusMapping';

declare global {
  var __companies_cols_verified_v2: boolean | undefined;
}

const COMPANY_OPTIONAL_COLUMNS: Array<{ name: string; definition: string }> = [
  { name: 'is_active', definition: 'INTEGER NOT NULL DEFAULT 1' },
  { name: 'opening_balance', definition: 'REAL NOT NULL DEFAULT 0' },
  { name: 'opening_balance_type', definition: "TEXT NOT NULL DEFAULT 'DEBIT'" },
  { name: 'gst_number', definition: 'TEXT' },
  { name: 'owner_name', definition: 'TEXT' },
  { name: 'phone_country_code', definition: 'TEXT' },
  { name: 'phone', definition: 'TEXT' },
  { name: 'address', definition: 'TEXT' },
  { name: 'aadhaar_number', definition: 'TEXT' },
  { name: 'pan_number', definition: 'TEXT' },
  { name: 'bank_account_name', definition: 'TEXT' },
  { name: 'bank_name', definition: 'TEXT' },
  { name: 'bank_branch', definition: 'TEXT' },
  { name: 'bank_account_number', definition: 'TEXT' },
  { name: 'ifsc_code', definition: 'TEXT' },
  { name: 'micr_code', definition: 'TEXT' },
  { name: 'upi_id', definition: 'TEXT' },
  { name: 'extra_banks_json', definition: 'TEXT' },
  { name: 'notes', definition: 'TEXT' },
];

async function ensureDbInitialized(forceColumnCheck = false) {
  if (!forceColumnCheck && globalThis.__companies_cols_verified_v2) return;
  const client = getTursoClient();
  try {
    await initializeSchema(client);
    const tableInfo = await client.execute('PRAGMA table_info(companies)');
    const existingCols = new Set(tableInfo.rows.map((row) => String(row.name)));
    for (const col of COMPANY_OPTIONAL_COLUMNS) {
      if (!existingCols.has(col.name)) {
        try {
          await client.execute(`ALTER TABLE companies ADD COLUMN ${col.name} ${col.definition}`);
        } catch {
          // Column may already exist from a concurrent request
        }
      }
    }
    globalThis.__companies_cols_verified_v2 = true;
  } catch (err) {
    console.error('Turso Schema initialization warning:', err);
  }
}

function cleanOptionalText(val: unknown): string | undefined {
  if (val === null || val === undefined) return undefined;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizeExtraBankAccounts(raw: unknown): CompanyBankAccount[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx): CompanyBankAccount | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const cleaned: CompanyBankAccount = {
        id: cleanOptionalText(obj.id) || `bank-${idx + 1}`,
        label: cleanOptionalText(obj.label),
        bankAccountName: cleanOptionalText(obj.bankAccountName),
        bankName: cleanOptionalText(obj.bankName),
        bankBranch: cleanOptionalText(obj.bankBranch),
        bankAccountNumber: cleanOptionalText(obj.bankAccountNumber),
        ifscCode: cleanOptionalText(obj.ifscCode)?.toUpperCase(),
        micrCode: cleanOptionalText(obj.micrCode),
        upiId: cleanOptionalText(obj.upiId),
      };
      const hasAnyDetail = Boolean(
        cleaned.label ||
          cleaned.bankAccountName ||
          cleaned.bankName ||
          cleaned.bankBranch ||
          cleaned.bankAccountNumber ||
          cleaned.ifscCode ||
          cleaned.micrCode ||
          cleaned.upiId
      );
      return hasAnyDetail ? cleaned : null;
    })
    .filter((b): b is CompanyBankAccount => b !== null);
}

function parseExtraBankAccountsJson(raw: unknown): CompanyBankAccount[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    return sanitizeExtraBankAccounts(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function getCompanies(): Promise<Company[]> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const [compRes, splitsRes, instSplitsRes] = await client.batch([
    {
      sql: 'SELECT * FROM companies WHERE (is_active IS NULL OR is_active != 0) ORDER BY is_outside_party ASC, short_code ASC',
      args: [],
    },
    { sql: 'SELECT company_id, loan_id, split_amount FROM loan_company_splits', args: [] },
    {
      sql: `
        SELECT ics.company_id, ics.amount, i.status, i.amount_due, i.paid_amount, i.loan_id
        FROM installment_company_splits ics
        JOIN installments i ON i.id = ics.installment_id
      `,
      args: [],
    },
  ], 'read');

  const fundedMap = new Map<string, number>();
  const loanSetMap = new Map<string, Set<string>>();

  splitsRes.rows.forEach((s) => {
    const cid = String(s.company_id);
    const lid = String(s.loan_id);
    fundedMap.set(cid, (fundedMap.get(cid) || 0) + Number(s.split_amount || 0));

    if (!loanSetMap.has(cid)) {
      loanSetMap.set(cid, new Set());
    }
    if (lid) {
      loanSetMap.get(cid)!.add(lid);
    }
  });

  const collectedMap = new Map<string, number>();
  instSplitsRes.rows.forEach((is) => {
    const cid = String(is.company_id);
    const lid = String(is.loan_id);
    const instPaid = getInstallmentPaidAmount({
      status: String(is.status || ''),
      amountDue: Number(is.amount_due || 0),
      paidAmount: Number(is.paid_amount || 0),
    });
    const shareCollected = getCompanyShareForPaidAmount(
      Number(is.amount || 0),
      Number(is.amount_due || 0),
      instPaid
    );
    if (shareCollected > 0) {
      collectedMap.set(cid, (collectedMap.get(cid) || 0) + shareCollected);
    }
    if (!loanSetMap.has(cid)) {
      loanSetMap.set(cid, new Set());
    }
    if (lid) {
      loanSetMap.get(cid)!.add(lid);
    }
  });

  const COMPANY_ORDER: Record<string, number> = {
    'PASS ENTERPRISES': 1,
    'KARS ENTERPRISES': 2,
    'INFIN GROUP': 3,
    'MARS SOLUTION': 4,
    'TRIVENI GROUP': 5,
    'GLOBAL SOLITAIRE': 6,
    'ALAGESH': 7,
    'MM ASSOCIATES': 8,
    'FINCUBE VENTURES': 9,
    'CS ASSOCIATES': 10,
    'M CHINNIAH': 11,
    'TATVA ENTERPRISES': 12,
    'BHAVANA CORP': 13,
    'THIRUCHENDURAON ASSOCIATE': 14,
    'INFINITY ENTERPRISES': 15,
    'INNOVATIVE SOLUTIONS': 16,
  };

  return compRes.rows
    .map((r) => {
      const cid = String(r.id);
      const totalFunded = fundedMap.get(cid) || 0;
      const totalCollected = collectedMap.get(cid) || 0;
      const outstanding = Math.max(0, totalFunded - totalCollected);
      const activeLoansCount = loanSetMap.get(cid)?.size || 0;

      return {
        id: cid,
        name: String(r.name),
        shortCode: String(r.short_code),
        isOutsideParty: Boolean(r.is_outside_party),
        isActive: r.is_active !== undefined ? Boolean(r.is_active) : true,
        openingBalance: Math.max(0, Number(r.opening_balance || 0)),
        openingBalanceType: (String(r.opening_balance_type || 'DEBIT').toUpperCase() === 'CREDIT' ? 'CREDIT' : 'DEBIT') as 'DEBIT' | 'CREDIT',
        gstNumber: cleanOptionalText(r.gst_number),
        ownerName: cleanOptionalText(r.owner_name),
        phoneCountryCode: cleanOptionalText(r.phone_country_code),
        phone: cleanOptionalText(r.phone),
        address: cleanOptionalText(r.address),
        aadhaarNumber: cleanOptionalText(r.aadhaar_number),
        panNumber: cleanOptionalText(r.pan_number),
        bankAccountName: cleanOptionalText(r.bank_account_name),
        bankName: cleanOptionalText(r.bank_name),
        bankBranch: cleanOptionalText(r.bank_branch),
        bankAccountNumber: cleanOptionalText(r.bank_account_number),
        ifscCode: cleanOptionalText(r.ifsc_code),
        micrCode: cleanOptionalText(r.micr_code),
        upiId: cleanOptionalText(r.upi_id),
        extraBankAccounts: parseExtraBankAccountsJson(r.extra_banks_json),
        notes: cleanOptionalText(r.notes),
        totalFunded,
        totalCollected,
        outstandingAmount: outstanding,
        activeLoansCount,
        createdAt: String(r.created_at || new Date().toISOString().slice(0, 10)),
      };
    })
    .sort((a, b) => {
      const orderA = COMPANY_ORDER[a.name.toUpperCase()] ?? (a.isOutsideParty ? 99 : 50);
      const orderB = COMPANY_ORDER[b.name.toUpperCase()] ?? (b.isOutsideParty ? 99 : 50);
      return orderA - orderB;
    });
}

export async function getCompanyById(id: string): Promise<Company | null> {
  const list = await getCompanies();
  const cleanId = String(id || '').trim().toLowerCase();
  return (
    list.find(
      (c) =>
        c.id.toLowerCase() === cleanId ||
        c.shortCode.toLowerCase() === cleanId ||
        c.name.toLowerCase() === cleanId
    ) || null
  );
}

export function resolveCompany(key: string, companies: Company[]): Company | null {
  if (!key) return null;
  const clean = key.trim().toUpperCase();

  // 1. Direct ID match
  const byId = companies.find((c) => c.id.toUpperCase() === clean);
  if (byId) return byId;

  // 2. Direct shortCode match
  const byCode = companies.find((c) => c.shortCode.toUpperCase() === clean);
  if (byCode) return byCode;

  // 3. Direct name match
  const byName = companies.find((c) => c.name.toUpperCase() === clean);
  if (byName) return byName;

  // 4. Aliases / common alternative codes
  if (clean === 'BHAVNA' || clean === 'BHAVANA' || clean.includes('BHAVAN')) {
    return companies.find((c) => c.id === 'COMP-BHAVNA' || c.shortCode === 'BHAVANA' || c.name.includes('BHAVANA')) || null;
  }
  if (clean === 'TA' || clean === 'TA(SS)' || clean === 'TA (SS)' || clean.includes('THIRUCHENDUR')) {
    return companies.find((c) => c.id === 'COMP-TASS' || c.shortCode === 'TA (SS)' || c.name.includes('THIRUCHENDUR')) || null;
  }
  if (clean === 'IG' || clean === 'INFIN' || clean.includes('INFIN GROUP')) {
    return companies.find((c) => c.id === 'COMP-IG' || c.shortCode === 'IG' || c.name.includes('INFIN')) || null;
  }
  if (clean === 'INE' || clean.includes('INFINITY')) {
    return companies.find((c) => c.id === 'COMP-INE' || c.shortCode === 'INE' || c.name.includes('INFINITY')) || null;
  }
  if (clean === 'INS' || clean.includes('INNOVAT')) {
    return companies.find((c) => c.id === 'COMP-INS' || c.shortCode === 'INS' || c.name.includes('INNOVAT')) || null;
  }
  if (clean === 'PASS' || clean.includes('PASS')) {
    return companies.find((c) => c.id === 'COMP-PASS' || c.shortCode === 'PASS') || null;
  }
  if (clean === 'KARS' || clean.includes('KARS')) {
    return companies.find((c) => c.id === 'COMP-KARS' || c.shortCode === 'KARS') || null;
  }
  if (clean === 'MARS' || clean.includes('MARS')) {
    return companies.find((c) => c.id === 'COMP-MARS' || c.shortCode === 'MARS') || null;
  }
  if (clean === 'MM' || clean.includes('MM')) {
    return companies.find((c) => c.id === 'COMP-MM' || c.shortCode === 'MM') || null;
  }
  if (clean === 'TG' || clean.includes('TRIVENI') || clean.includes('TREVINI')) {
    return companies.find((c) => c.id === 'COMP-TG' || c.shortCode === 'TG') || null;
  }
  if (clean === 'GS' || clean.includes('SOLITAIRE') || clean.includes('SOLITARE')) {
    return companies.find((c) => c.id === 'COMP-GS' || c.shortCode === 'GS') || null;
  }
  if (clean === 'ALA' || clean.includes('ALAGESH')) {
    return companies.find((c) => c.id === 'COMP-ALA' || c.shortCode === 'ALA') || null;
  }
  if (clean === 'FIN' || clean.includes('FINCUBE')) {
    return companies.find((c) => c.id === 'COMP-FIN' || c.shortCode === 'FIN') || null;
  }
  if (clean === 'CS' || clean.includes('CS ASSOC')) {
    return companies.find((c) => c.id === 'COMP-CS' || c.shortCode === 'CS') || null;
  }
  if (clean === 'MC' || clean.includes('CHINNIAH')) {
    return companies.find((c) => c.id === 'COMP-MC' || c.shortCode === 'MC') || null;
  }
  if (clean === 'TATVA' || clean.includes('TATVA')) {
    return companies.find((c) => c.id === 'COMP-TATVA' || c.shortCode === 'TATVA') || null;
  }

  return null;
}

export async function createCompany(data: {
  name: string;
  shortCode: string;
  isOutsideParty?: boolean;
  openingBalance?: number;
  openingBalanceType?: 'DEBIT' | 'CREDIT';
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
  extraBankAccounts?: CompanyBankAccount[];
  notes?: string;
}, actor?: AuditActor): Promise<Company> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const code = data.shortCode.trim().toUpperCase();
  const baseSlug = code.replace(/[^A-Z0-9]/g, '') || `${Date.now()}`;
  const id = `COMP-${baseSlug}`;
  const now = new Date().toISOString().slice(0, 10);
  const openingBalance = Math.max(0, Number(data.openingBalance || 0));
  const openingBalanceType = data.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT';
  const extraBanks = sanitizeExtraBankAccounts(data.extraBankAccounts);

  const newCompany: Company = {
    id,
    name: data.name.trim(),
    shortCode: code,
    isOutsideParty: !!data.isOutsideParty,
    openingBalance,
    openingBalanceType,
    gstNumber: cleanOptionalText(data.gstNumber)?.toUpperCase(),
    ownerName: cleanOptionalText(data.ownerName),
    phoneCountryCode: cleanOptionalText(data.phoneCountryCode),
    phone: cleanOptionalText(data.phone),
    address: cleanOptionalText(data.address),
    aadhaarNumber: cleanOptionalText(data.aadhaarNumber),
    panNumber: cleanOptionalText(data.panNumber)?.toUpperCase(),
    bankAccountName: cleanOptionalText(data.bankAccountName),
    bankName: cleanOptionalText(data.bankName),
    bankBranch: cleanOptionalText(data.bankBranch),
    bankAccountNumber: cleanOptionalText(data.bankAccountNumber),
    ifscCode: cleanOptionalText(data.ifscCode)?.toUpperCase(),
    micrCode: cleanOptionalText(data.micrCode),
    upiId: cleanOptionalText(data.upiId),
    extraBankAccounts: extraBanks,
    notes: cleanOptionalText(data.notes),
    totalFunded: 0,
    totalCollected: 0,
    outstandingAmount: 0,
    createdAt: now,
  };

  await client.execute({
    sql: `INSERT OR REPLACE INTO companies (
      id, name, short_code, is_outside_party, is_active, opening_balance, opening_balance_type,
      gst_number, owner_name, phone_country_code, phone, address, aadhaar_number, pan_number,
      bank_account_name, bank_name, bank_branch, bank_account_number, ifsc_code, micr_code, upi_id,
      extra_banks_json, notes, created_at
    ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args: [
      newCompany.id,
      newCompany.name,
      newCompany.shortCode,
      newCompany.isOutsideParty ? 1 : 0,
      openingBalance,
      openingBalanceType,
      newCompany.gstNumber || null,
      newCompany.ownerName || null,
      newCompany.phoneCountryCode || null,
      newCompany.phone || null,
      newCompany.address || null,
      newCompany.aadhaarNumber || null,
      newCompany.panNumber || null,
      newCompany.bankAccountName || null,
      newCompany.bankName || null,
      newCompany.bankBranch || null,
      newCompany.bankAccountNumber || null,
      newCompany.ifscCode || null,
      newCompany.micrCode || null,
      newCompany.upiId || null,
      extraBanks.length > 0 ? JSON.stringify(extraBanks) : null,
      newCompany.notes || null,
      now,
    ],
  });

  await logAudit({
    actorId: actor?.id || 'SYSTEM',
    actorName: actor?.name || 'System',
    actorRoleId: actor?.primaryRoleId ?? 0,
    action: 'Updated Company',
    target: `Company: ${newCompany.name} (${newCompany.id})`,
    beforeVal: '-',
    afterVal: JSON.stringify(newCompany),
    isSensitive: false,
  });

  return newCompany;
}

export async function deleteCompany(id: string, actor?: AuditActor): Promise<boolean> {
  await ensureDbInitialized();
  const client = getTursoClient();
  // Soft-delete company from active directory so loan splits and history are never broken
  await client.execute({
    sql: 'UPDATE companies SET is_active = 0 WHERE id = ?',
    args: [id],
  });
  await logAudit({
    actorId: actor?.id || 'SYSTEM',
    actorName: actor?.name || 'System',
    actorRoleId: actor?.primaryRoleId ?? 0,
    action: 'Updated Company',
    target: `Company: ${id}`,
    beforeVal: 'Active',
    afterVal: 'Deactivated',
    isSensitive: false,
  });
  return true;
}

export async function updateCompany(
  id: string,
  updates: Partial<Company>,
  actor?: AuditActor,
): Promise<Company | null> {
  await ensureDbInitialized();
  const current = await getCompanyById(id);
  if (!current) return null;

  const hasField = (key: keyof Company) => Object.prototype.hasOwnProperty.call(updates, key);

  const nextName = hasField('name')
    ? String(updates.name || '').trim() || current.name
    : current.name;
  const nextShortCode = hasField('shortCode')
    ? String(updates.shortCode || '').trim().toUpperCase() || current.shortCode
    : current.shortCode;
  const nextIsOutside = hasField('isOutsideParty')
    ? Boolean(updates.isOutsideParty)
    : current.isOutsideParty;
  const nextOpeningBalance = hasField('openingBalance')
    ? Math.max(0, Number(updates.openingBalance || 0))
    : Math.max(0, Number(current.openingBalance || 0));
  const nextOpeningBalanceType: 'DEBIT' | 'CREDIT' = hasField('openingBalanceType')
    ? updates.openingBalanceType === 'CREDIT'
      ? 'CREDIT'
      : 'DEBIT'
    : current.openingBalanceType === 'CREDIT'
      ? 'CREDIT'
      : 'DEBIT';

  const nextExtraBanks = hasField('extraBankAccounts')
    ? sanitizeExtraBankAccounts(updates.extraBankAccounts)
    : current.extraBankAccounts || [];

  const merged: Company = {
    ...current,
    name: nextName,
    shortCode: nextShortCode,
    isOutsideParty: nextIsOutside,
    openingBalance: nextOpeningBalance,
    openingBalanceType: nextOpeningBalanceType,
    gstNumber: hasField('gstNumber') ? cleanOptionalText(updates.gstNumber)?.toUpperCase() : current.gstNumber,
    ownerName: hasField('ownerName') ? cleanOptionalText(updates.ownerName) : current.ownerName,
    phoneCountryCode: hasField('phoneCountryCode') ? cleanOptionalText(updates.phoneCountryCode) : current.phoneCountryCode,
    phone: hasField('phone') ? cleanOptionalText(updates.phone) : current.phone,
    address: hasField('address') ? cleanOptionalText(updates.address) : current.address,
    aadhaarNumber: hasField('aadhaarNumber') ? cleanOptionalText(updates.aadhaarNumber) : current.aadhaarNumber,
    panNumber: hasField('panNumber') ? cleanOptionalText(updates.panNumber)?.toUpperCase() : current.panNumber,
    bankAccountName: hasField('bankAccountName') ? cleanOptionalText(updates.bankAccountName) : current.bankAccountName,
    bankName: hasField('bankName') ? cleanOptionalText(updates.bankName) : current.bankName,
    bankBranch: hasField('bankBranch') ? cleanOptionalText(updates.bankBranch) : current.bankBranch,
    bankAccountNumber: hasField('bankAccountNumber') ? cleanOptionalText(updates.bankAccountNumber) : current.bankAccountNumber,
    ifscCode: hasField('ifscCode') ? cleanOptionalText(updates.ifscCode)?.toUpperCase() : current.ifscCode,
    micrCode: hasField('micrCode') ? cleanOptionalText(updates.micrCode) : current.micrCode,
    upiId: hasField('upiId') ? cleanOptionalText(updates.upiId) : current.upiId,
    extraBankAccounts: nextExtraBanks,
    notes: hasField('notes') ? cleanOptionalText(updates.notes) : current.notes,
  };

  const client = getTursoClient();
  const statement = {
    sql: `UPDATE companies SET
      name = ?,
      short_code = ?,
      is_outside_party = ?,
      opening_balance = ?,
      opening_balance_type = ?,
      gst_number = ?,
      owner_name = ?,
      phone_country_code = ?,
      phone = ?,
      address = ?,
      aadhaar_number = ?,
      pan_number = ?,
      bank_account_name = ?,
      bank_name = ?,
      bank_branch = ?,
      bank_account_number = ?,
      ifsc_code = ?,
      micr_code = ?,
      upi_id = ?,
      extra_banks_json = ?,
      notes = ?
      WHERE id = ?`,
    args: [
      merged.name,
      merged.shortCode,
      merged.isOutsideParty ? 1 : 0,
      merged.openingBalance || 0,
      merged.openingBalanceType || 'DEBIT',
      merged.gstNumber || null,
      merged.ownerName || null,
      merged.phoneCountryCode || null,
      merged.phone || null,
      merged.address || null,
      merged.aadhaarNumber || null,
      merged.panNumber || null,
      merged.bankAccountName || null,
      merged.bankName || null,
      merged.bankBranch || null,
      merged.bankAccountNumber || null,
      merged.ifscCode || null,
      merged.micrCode || null,
      merged.upiId || null,
      nextExtraBanks.length > 0 ? JSON.stringify(nextExtraBanks) : null,
      merged.notes || null,
      current.id,
    ],
  };

  try {
    await client.execute(statement);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/no such column/i.test(message)) {
      await ensureDbInitialized(true);
      await client.execute(statement);
    } else {
      throw err;
    }
  }

  const saved = await getCompanyById(current.id);
  await logAudit({
    actorId: actor?.id || 'SYSTEM',
    actorName: actor?.name || 'System',
    actorRoleId: actor?.primaryRoleId ?? 0,
    action: 'Updated Company',
    target: `Company: ${merged.name} (${current.id})`,
    beforeVal: JSON.stringify(current),
    afterVal: JSON.stringify(saved || merged),
    isSensitive: true,
  });

  return saved || merged;
}

export async function updateCompanyOpeningBalance(
  id: string,
  openingBalance: number,
  openingBalanceType: 'DEBIT' | 'CREDIT',
  actor?: AuditActor,
): Promise<Company | null> {
  await ensureDbInitialized();
  const current = await getCompanyById(id);
  if (!current) return null;
  const amount = Math.max(0, Number(openingBalance) || 0);
  const balanceType = openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT';
  await getTursoClient().execute({
    sql: 'UPDATE companies SET opening_balance = ?, opening_balance_type = ? WHERE id = ?',
    args: [amount, balanceType, current.id],
  });
  const updated = await getCompanyById(current.id);
  await logAudit({
    actorId: actor?.id || 'SYSTEM',
    actorName: actor?.name || 'System',
    actorRoleId: actor?.primaryRoleId ?? 0,
    action: 'Updated Company',
    target: `Company: ${current.name} (${current.id}) opening balance`,
    beforeVal: JSON.stringify({ openingBalance: current.openingBalance || 0, openingBalanceType: current.openingBalanceType || 'DEBIT' }),
    afterVal: JSON.stringify({ openingBalance: amount, openingBalanceType: balanceType }),
    isSensitive: false,
  });
  return updated;
}
