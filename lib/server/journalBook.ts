import { randomUUID } from 'node:crypto';
import type { User } from '@/lib/types';
import type { JournalBookPeriod, JournalBookResult, JournalCompanySplit, JournalLedgerType, JournalLine, JournalVoucher, JournalVoucherInput, JournalVoucherType } from '@/lib/journalBook';
import { getTursoClient } from './turso';
import { initializeSchema } from './schema';
import { logAudit } from './administration';
import { getCompanies } from './companies';

let schemaInitialized = false;
const JOURNAL_TYPES: JournalVoucherType[] = ['Opening Balance', 'Capital', 'Loan Disbursement', 'Receipt', 'Payment', 'Journal'];
const LEDGER_TYPES: JournalLedgerType[] = ['ASSET', 'LIABILITY', 'CAPITAL', 'INCOME', 'EXPENSE', 'CUSTOMER', 'CASH'];

async function ensureDbInitialized() {
  if (!schemaInitialized) {
    await initializeSchema(getTursoClient());
    schemaInitialized = true;
  }
  // Keep this idempotent so a hot-reloaded process or an older database cannot
  // fail just because it was initialized before the Journal Book migration.
  const client = getTursoClient();
  await client.execute(`CREATE TABLE IF NOT EXISTS journal_vouchers (
    id TEXT PRIMARY KEY, company_id TEXT, entry_date TEXT NOT NULL,
    voucher_number TEXT NOT NULL, voucher_type TEXT NOT NULL,
    narration TEXT NOT NULL DEFAULT '', reference TEXT NOT NULL DEFAULT '',
    lines TEXT NOT NULL, created_by_id TEXT, created_by_name TEXT,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`);
  await client.execute(`CREATE TABLE IF NOT EXISTS journal_voucher_splits (
    id TEXT PRIMARY KEY, voucher_id TEXT NOT NULL,
    company_id TEXT NOT NULL, split_percent REAL NOT NULL DEFAULT 0,
    split_amount REAL NOT NULL DEFAULT 0, UNIQUE(voucher_id, company_id)
  )`);
  await client.execute('CREATE INDEX IF NOT EXISTS idx_journal_vouchers_date ON journal_vouchers(entry_date)');
  await client.execute('CREATE INDEX IF NOT EXISTS idx_journal_voucher_splits_voucher ON journal_voucher_splits(voucher_id)');
  await client.execute('CREATE INDEX IF NOT EXISTS idx_journal_voucher_splits_company ON journal_voucher_splits(company_id)');
}

const amount = (value: unknown) => { const parsed = Number(value); return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0; };
const dateValue = (value: unknown) => { const date = String(value || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ''; };

function normalizeLines(value: unknown): JournalLine[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 200).map((raw, index) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const ledgerType = String(item.ledgerType || '').toUpperCase() as JournalLedgerType;
    return { id: String(item.id || `line-${index + 1}`), ledger: String(item.ledger || '').trim().slice(0, 200), ledgerId: item.ledgerId ? String(item.ledgerId) : null, ledgerType: LEDGER_TYPES.includes(ledgerType) ? ledgerType : undefined, debit: amount(item.debit), credit: amount(item.credit) };
  }).filter((line) => line.ledger || line.debit > 0 || line.credit > 0);
}

function normalizeSplits(value: unknown, fallbackCompanyId: unknown, total: number): JournalCompanySplit[] {
  const rawSplits = Array.isArray(value) ? value : fallbackCompanyId ? [{ companyId: String(fallbackCompanyId), splitAmount: total }] : [];
  const merged = new Map<string, number>();
  rawSplits.slice(0, 100).forEach((raw) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const companyId = String(item.companyId || '').trim();
    if (companyId) merged.set(companyId, (merged.get(companyId) || 0) + amount(item.splitAmount ?? item.amount));
  });
  const totalSplit = Array.from(merged.values()).reduce((sum, value) => sum + value, 0);
  return Array.from(merged.entries()).map(([companyId, splitAmount]) => ({ companyId, splitAmount, splitPercent: total > 0 ? (splitAmount / total) * 100 : 0 })).filter((split) => split.splitAmount > 0 && totalSplit > 0);
}

function normalizeInput(value: unknown): JournalVoucherInput {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const date = dateValue(raw.date || raw.entryDate);
  const voucherNumber = String(raw.voucherNumber || '').trim().slice(0, 120);
  const voucherType = String(raw.voucherType || 'Journal') as JournalVoucherType;
  const lines = normalizeLines(raw.lines);
  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
  const splits = normalizeSplits(raw.splits, raw.companyId, totalDebit);
  if (!date) throw new Error('Entry date is required.');
  if (!voucherNumber) throw new Error('Voucher number is required.');
  if (!JOURNAL_TYPES.includes(voucherType)) throw new Error('Select a valid voucher type.');
  if (lines.length < 2) throw new Error('Add at least two journal lines.');
  if (lines.some((line) => !line.ledger || !line.ledgerType)) throw new Error('Every line needs a ledger name and ledger type.');
  if (lines.some((line) => line.debit > 0 && line.credit > 0)) throw new Error('A line cannot have both Debit and Credit.');
  if (totalDebit <= 0 || totalCredit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) throw new Error('Total Debit and Total Credit must be equal.');
  if (splits.length > 0 && Math.abs(splits.reduce((sum, split) => sum + split.splitAmount, 0) - totalDebit) > 0.01) throw new Error('Company split amounts must equal the voucher total.');
  return { companyId: splits.length === 1 ? splits[0].companyId : null, splits, date, voucherNumber, voucherType, narration: String(raw.narration || '').trim().slice(0, 500), reference: String(raw.reference || '').trim().slice(0, 200), lines };
}

function mapRow(row: Record<string, unknown>, splits: JournalCompanySplit[]): JournalVoucher {
  let rawLines: unknown = [];
  try { rawLines = JSON.parse(String(row.lines || '[]')); } catch { rawLines = []; }
  const lines = normalizeLines(rawLines);
  const legacyCompanyId = row.company_id ? String(row.company_id) : null;
  const effectiveSplits = splits.length > 0 ? splits : legacyCompanyId ? [{ companyId: legacyCompanyId, splitPercent: 100, splitAmount: lines.reduce((sum, line) => sum + line.debit, 0) }] : [];
  return { id: String(row.id || ''), companyId: legacyCompanyId || (effectiveSplits.length === 1 ? effectiveSplits[0].companyId : null), date: String(row.entry_date || ''), voucherNumber: String(row.voucher_number || ''), voucherType: String(row.voucher_type || 'Journal') as JournalVoucherType, narration: String(row.narration || ''), reference: String(row.reference || ''), sourceType: 'journal', sourceId: String(row.id || ''), splits: effectiveSplits, lines };
}

function normalizePeriod(period: Partial<JournalBookPeriod>): JournalBookPeriod {
  const fromDate = dateValue(period.fromDate); const toDate = dateValue(period.toDate);
  return fromDate && toDate && fromDate > toDate ? { fromDate: toDate, toDate: fromDate } : { fromDate, toDate };
}
function inPeriod(date: string, period: JournalBookPeriod) { return (!period.fromDate || date >= period.fromDate) && (!period.toDate || date <= period.toDate); }

async function readSplits(voucherIds: string[]): Promise<Map<string, JournalCompanySplit[]>> {
  const map = new Map<string, JournalCompanySplit[]>();
  if (!voucherIds.length) return map;
  const placeholders = voucherIds.map(() => '?').join(',');
  const rows = await getTursoClient().execute({ sql: `SELECT voucher_id, company_id, split_percent, split_amount FROM journal_voucher_splits WHERE voucher_id IN (${placeholders})`, args: voucherIds });
  rows.rows.forEach((row) => { const item = row as Record<string, unknown>; const id = String(item.voucher_id); const current = map.get(id) || []; current.push({ companyId: String(item.company_id), splitPercent: Number(item.split_percent || 0), splitAmount: Number(item.split_amount || 0) }); map.set(id, current); });
  return map;
}

function scopeVoucher(voucher: JournalVoucher, companyId: string): JournalVoucher | null {
  const split = (voucher.splits || []).find((item) => item.companyId === companyId);
  if (!split) return null;
  const total = voucher.lines.reduce((sum, line) => sum + line.debit, 0);
  const ratio = total > 0 ? split.splitAmount / total : 0;
  const lines = voucher.lines.map((line) => ({ ...line, debit: Math.round(line.debit * ratio * 100) / 100, credit: Math.round(line.credit * ratio * 100) / 100 }));
  return { ...voucher, companyId, splits: [split], lines };
}

export function scopeJournalVouchers(vouchers: JournalVoucher[], companyId: string): JournalVoucher[] { return vouchers.flatMap((voucher) => { const scoped = scopeVoucher(voucher, companyId); return scoped ? [scoped] : []; }); }

async function validateSplits(splits: JournalCompanySplit[]) {
  if (!splits.length) return;
  const known = new Set((await getCompanies()).map((company) => company.id));
  if (splits.some((split) => !known.has(split.companyId))) throw new Error('Select valid companies for the journal split.');
}

export async function getJournalBook(actor: User, periodInput: Partial<JournalBookPeriod> = {}): Promise<JournalBookResult> {
  await ensureDbInitialized();
  const period = normalizePeriod(periodInput); const client = getTursoClient();
  const result = actor.partnerCompanyId
    ? await client.execute({ sql: 'SELECT DISTINCT v.* FROM journal_vouchers v INNER JOIN journal_voucher_splits s ON s.voucher_id = v.id WHERE s.company_id = ? ORDER BY v.entry_date ASC, v.voucher_number ASC, v.created_at ASC', args: [actor.partnerCompanyId] })
    : await client.execute('SELECT * FROM journal_vouchers ORDER BY entry_date ASC, voucher_number ASC, created_at ASC');
  const splitMap = await readSplits(result.rows.map((row) => String((row as Record<string, unknown>).id)));
  const raw = result.rows.map((row) => mapRow(row as Record<string, unknown>, splitMap.get(String((row as Record<string, unknown>).id)) || []));
  const vouchers = actor.partnerCompanyId ? raw.flatMap((voucher) => { const scoped = scopeVoucher(voucher, actor.partnerCompanyId as string); return scoped && inPeriod(scoped.date, period) ? [scoped] : []; }) : raw.filter((voucher) => inPeriod(voucher.date, period));
  const totalDebit = vouchers.reduce((sum, voucher) => sum + voucher.lines.reduce((lineSum, line) => lineSum + line.debit, 0), 0);
  const totalCredit = vouchers.reduce((sum, voucher) => sum + voucher.lines.reduce((lineSum, line) => lineSum + line.credit, 0), 0);
  return { period, vouchers, totalDebit, totalCredit };
}

export async function createJournalVoucher(value: unknown, actor: User): Promise<JournalVoucher> {
  await ensureDbInitialized(); const input = normalizeInput(value); await validateSplits(input.splits || []);
  const id = `JRN-${randomUUID()}`; const now = new Date().toISOString(); const client = getTursoClient();
  const statements = [{ sql: `INSERT INTO journal_vouchers (id, company_id, entry_date, voucher_number, voucher_type, narration, reference, lines, created_by_id, created_by_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, args: [id, input.companyId || null, input.date, input.voucherNumber, input.voucherType, input.narration, input.reference, JSON.stringify(input.lines), actor.id, actor.name, now, now] }, ...(input.splits || []).map((split) => ({ sql: 'INSERT INTO journal_voucher_splits (id, voucher_id, company_id, split_percent, split_amount) VALUES (?, ?, ?, ?, ?)', args: [`JS-${randomUUID()}`, id, split.companyId, split.splitPercent, split.splitAmount] }))];
  await client.batch(statements, 'write');
  const voucher: JournalVoucher = { ...input, id, sourceType: 'journal', sourceId: id, lines: input.lines };
  await logAudit({ actorId: actor.id, actorName: actor.name, actorRoleId: actor.primaryRoleId, action: 'Created Journal Voucher', target: `Journal voucher ${input.voucherNumber}`, pageId: 'reports', pageName: 'Journal Book', entityType: 'journal_voucher', entityId: id, beforeVal: '-', afterVal: JSON.stringify(voucher), isSensitive: false });
  return voucher;
}

export async function updateJournalVoucher(id: string, value: unknown, actor: User): Promise<JournalVoucher> {
  await ensureDbInitialized(); const input = normalizeInput(value); await validateSplits(input.splits || []); const client = getTursoClient();
  const existing = await client.execute({ sql: 'SELECT id FROM journal_vouchers WHERE id = ? LIMIT 1', args: [id] }); if (!existing.rows[0]) throw new Error('Journal voucher not found.');
  const now = new Date().toISOString();
  const statements = [
    { sql: 'UPDATE journal_vouchers SET company_id = ?, entry_date = ?, voucher_number = ?, voucher_type = ?, narration = ?, reference = ?, lines = ?, updated_at = ? WHERE id = ?', args: [input.companyId || null, input.date, input.voucherNumber, input.voucherType, input.narration, input.reference, JSON.stringify(input.lines), now, id] },
    { sql: 'DELETE FROM journal_voucher_splits WHERE voucher_id = ?', args: [id] },
    ...(input.splits || []).map((split) => ({ sql: 'INSERT INTO journal_voucher_splits (id, voucher_id, company_id, split_percent, split_amount) VALUES (?, ?, ?, ?, ?)', args: [`JS-${randomUUID()}`, id, split.companyId, split.splitPercent, split.splitAmount] })),
  ];
  await client.batch(statements, 'write');
  const voucher: JournalVoucher = { ...input, id, sourceType: 'journal', sourceId: id, lines: input.lines };
  await logAudit({ actorId: actor.id, actorName: actor.name, actorRoleId: actor.primaryRoleId, action: 'Updated Journal Voucher', target: `Journal voucher ${input.voucherNumber}`, pageId: 'reports', pageName: 'Journal Book', entityType: 'journal_voucher', entityId: id, beforeVal: '-', afterVal: JSON.stringify(voucher), isSensitive: false });
  return voucher;
}

export async function deleteJournalVoucher(id: string, actor: User): Promise<void> {
  await ensureDbInitialized(); const client = getTursoClient(); const existing = await client.execute({ sql: 'SELECT voucher_number FROM journal_vouchers WHERE id = ? LIMIT 1', args: [id] });
  if (!existing.rows[0]) throw new Error('Journal voucher not found.');
  await client.batch([
    { sql: 'DELETE FROM journal_voucher_splits WHERE voucher_id = ?', args: [id] },
    { sql: 'DELETE FROM journal_vouchers WHERE id = ?', args: [id] },
  ], 'write');
  await logAudit({ actorId: actor.id, actorName: actor.name, actorRoleId: actor.primaryRoleId, action: 'Deleted Journal Voucher', target: `Journal voucher ${String(existing.rows[0]?.voucher_number || id)}`, pageId: 'reports', pageName: 'Journal Book', entityType: 'journal_voucher', entityId: id, beforeVal: JSON.stringify(existing.rows[0] || {}), afterVal: '-', isSensitive: false });
}
