import type { BalanceSheetEntry } from '@/lib/balanceSheet';
import type { Company, Loan, ManualReceipt } from '@/lib/types';
import { dateKey, getLoanInterest, getLoanPrincipal } from '@/lib/reportAccounting';
import { isPaidStatus } from '@/lib/utils/statusMapping';

export type JournalVoucherType = 'Opening Balance' | 'Capital' | 'Loan Disbursement' | 'Receipt' | 'Payment' | 'Journal';
export type JournalLedgerType = 'ASSET' | 'LIABILITY' | 'CAPITAL' | 'INCOME' | 'EXPENSE' | 'CUSTOMER' | 'CASH';

export interface JournalCompanySplit {
  companyId: string;
  splitPercent: number;
  splitAmount: number;
}

export interface JournalLine {
  id: string;
  ledger: string;
  ledgerId?: string | null;
  ledgerType?: JournalLedgerType;
  debit: number;
  credit: number;
}

export interface JournalVoucher {
  id: string;
  companyId?: string | null;
  splits?: JournalCompanySplit[];
  date: string;
  voucherNumber: string;
  voucherType: JournalVoucherType;
  narration: string;
  reference: string;
  sourceType: 'loan' | 'installment' | 'receipt' | 'capital' | 'opening-balance' | 'company' | 'journal';
  sourceId: string;
  lines: JournalLine[];
}

export interface JournalBookPeriod {
  fromDate: string;
  toDate: string;
}

export interface JournalBookResult {
  period: JournalBookPeriod;
  vouchers: JournalVoucher[];
  totalDebit: number;
  totalCredit: number;
}

export interface JournalVoucherInput {
  companyId?: string | null;
  splits?: JournalCompanySplit[];
  date: string;
  voucherNumber: string;
  voucherType: JournalVoucherType;
  narration: string;
  reference: string;
  lines: JournalLine[];
}

/**
 * Applies a persisted company split to a voucher for company-scoped reports.
 * This is deliberately a pure client/server-shared helper so the Balance Sheet
 * never needs to import the database layer into the browser bundle.
 */
export function scopeJournalVouchers(vouchers: JournalVoucher[], companyId: string): JournalVoucher[] {
  return vouchers.flatMap((voucher) => {
    const split = (voucher.splits || []).find((item) => item.companyId === companyId);
    if (!split) return [];
    const total = voucher.lines.reduce((sum, item) => sum + amount(item.debit), 0);
    const ratio = total > 0 ? amount(split.splitAmount) / total : 0;
    if (ratio <= 0) return [];
    return [{
      ...voucher,
      companyId,
      splits: [split],
      lines: voucher.lines.map((item) => ({
        ...item,
        debit: Math.round(amount(item.debit) * ratio * 100) / 100,
        credit: Math.round(amount(item.credit) * ratio * 100) / 100,
      })),
    }];
  });
}

const amount = (value: unknown) => Math.max(0, Number(value) || 0);

function isInPeriod(value: string, period: JournalBookPeriod): boolean {
  const date = dateKey(value);
  return Boolean(date)
    && (!period.fromDate || date >= period.fromDate)
    && (!period.toDate || date <= period.toDate);
}

function normalizePeriod(period?: Partial<JournalBookPeriod>): JournalBookPeriod {
  const fromDate = dateKey(period?.fromDate);
  const toDate = dateKey(period?.toDate);
  if (fromDate && toDate && fromDate > toDate) return { fromDate: toDate, toDate: fromDate };
  return { fromDate, toDate };
}

function displayDate(value: string | undefined, fallback = ''): string {
  return dateKey(value) || dateKey(fallback);
}

function loanLedgerName(loan: Loan): string {
  return `${loan.customerName || loan.customerId || 'Customer'} — Loan A/c`;
}

function line(id: string, ledger: string, debit = 0, credit = 0): JournalLine {
  return { id, ledger: ledger.trim() || 'Unspecified ledger', debit: amount(debit), credit: amount(credit) };
}

function isCapitalLedger(entry: BalanceSheetEntry): boolean {
  if (entry.side !== 'liabilities' || entry.hidden || amount(entry.amount) <= 0) return false;
  // Portfolio funding and calculated balance-sheet totals are not manual
  // capital contributions. Only persisted capital ledgers become capital
  // vouchers here; this prevents loan amounts from being shown as capital.
  if (entry.sourceKey && entry.sourceKey !== 'MANUAL') return false;
  const group = String(entry.groupName || '').trim().toLowerCase();
  const label = String(entry.label || '').trim().toLowerCase();
  return entry.accountType === 'CAPITAL'
    || group === 'capital account'
    || group.startsWith('capital ')
    || (group === 'loans (liability)' && label.includes('capital') && !label.includes('funding'));
}

function voucher(
  id: string,
  date: string,
  voucherNumber: string,
  voucherType: JournalVoucherType,
  narration: string,
  reference: string,
  sourceType: JournalVoucher['sourceType'],
  sourceId: string,
  lines: JournalLine[],
): JournalVoucher | null {
  const totalDebit = lines.reduce((sum, item) => sum + amount(item.debit), 0);
  const totalCredit = lines.reduce((sum, item) => sum + amount(item.credit), 0);
  if (!date || totalDebit <= 0 || totalCredit <= 0 || Math.abs(totalDebit - totalCredit) > 0.01) return null;
  return { id, date, voucherNumber, voucherType, narration, reference, sourceType, sourceId, lines };
}

function buildLoanVouchers(loan: Loan, result: JournalVoucher[], period: JournalBookPeriod): void {
  const date = displayDate(loan.startDate, loan.createdAt);
  const reference = loan.codeNo || loan.id;
  const customerLedger = loanLedgerName(loan);

  if (loan.isOpeningBalanceOnly) {
    const opening = amount(loan.openingBalance);
    if (opening > 0 && isInPeriod(date, period)) {
      const isCredit = loan.openingBalanceType === 'CREDIT';
      const openingLedger = isCredit ? 'Customer Credit Balances' : 'Opening Balance Adjustment';
      const item = voucher(
        `opening-${loan.id}`,
        date,
        `OB-${reference}`,
        'Opening Balance',
        `Opening balance recorded for ${loan.customerName || loan.customerId || 'customer'}.`,
        reference,
        'opening-balance',
        loan.id,
        isCredit
          ? [line(`opening-${loan.id}-debit`, openingLedger, opening), line(`opening-${loan.id}-credit`, customerLedger, 0, opening)]
          : [line(`opening-${loan.id}-debit`, customerLedger, opening), line(`opening-${loan.id}-credit`, openingLedger, 0, opening)],
      );
      if (item) result.push(item);
    }
  } else if (isInPeriod(date, period)) {
    const principal = getLoanPrincipal(loan);
    const interest = getLoanInterest(loan);
    if (principal > 0) {
      const loanVoucher = voucher(
        `loan-${loan.id}`,
        date,
        reference,
        'Loan Disbursement',
        `Loan disbursed to ${loan.customerName || loan.customerId || 'customer'}.`,
        reference,
        'loan',
        loan.id,
        [line(`loan-${loan.id}-debit`, customerLedger, principal), line(`loan-${loan.id}-credit`, 'Cash-in-Hand & Bank', 0, principal)],
      );
      if (loanVoucher) result.push(loanVoucher);
    }
    if (interest > 0) {
      const interestVoucher = voucher(
        `interest-${loan.id}`,
        date,
        `${reference}-INT`,
        'Journal',
        `Interest booked for ${loan.customerName || loan.customerId || 'customer'}; no cash receipt is assumed until collection.`,
        reference,
        'loan',
        loan.id,
        [line(`interest-${loan.id}-debit`, customerLedger, interest), line(`interest-${loan.id}-credit`, 'Interest Income', 0, interest)],
      );
      if (interestVoucher) result.push(interestVoucher);
    }
  }

  (loan.installments || []).forEach((installment) => {
    if (!isPaidStatus(installment.status)) return;
    const paymentDate = displayDate(installment.recdDate || installment.dueDate, loan.startDate || loan.createdAt);
    const paid = amount(installment.amountDue);
    if (!paid || !isInPeriod(paymentDate, period)) return;
    const sequence = Number(installment.seqNo || 0);
    const receiptNumber = `${reference}/R${sequence || installment.id}`;
    const item = voucher(
      `collection-${installment.id || `${loan.id}-${sequence}`}`,
      paymentDate,
      receiptNumber,
      'Receipt',
      `Collection received from ${loan.customerName || loan.customerId || 'customer'}${sequence ? ` for installment ${sequence}` : ''}.`,
      installment.chqNo || reference,
      'installment',
      installment.id || `${loan.id}-${sequence}`,
      [line(`collection-${installment.id}-debit`, 'Cash-in-Hand & Bank', paid), line(`collection-${installment.id}-credit`, customerLedger, 0, paid)],
    );
    if (item) result.push(item);
  });
}

function buildReceiptVoucher(receipt: ManualReceipt, loansById: Map<string, Loan>, period: JournalBookPeriod): JournalVoucher | null {
  const date = displayDate(receipt.transactionDate);
  if (!isInPeriod(date, period) || amount(receipt.transactionAmount) <= 0) return null;
  const value = amount(receipt.transactionAmount);
  const linkedLoan = receipt.loanId ? loansById.get(receipt.loanId) : undefined;
  const otherLedger = receipt.accountNumber || receipt.transactionDescription || receipt.remarks || (receipt.debitCredit === 'CREDIT' ? 'Other Income' : 'Other Expense');
  const counterpart = linkedLoan ? loanLedgerName(linkedLoan) : otherLedger;
  const isCredit = receipt.debitCredit === 'CREDIT';
  return voucher(
    `receipt-${receipt.id}`,
    date,
    receipt.receiptNumber || receipt.transactionId || receipt.id,
    isCredit ? 'Receipt' : 'Payment',
    receipt.transactionDescription || receipt.remarks || `${isCredit ? 'Receipt' : 'Payment'} recorded through ${receipt.paymentMode.replace(/_/g, ' ').toLowerCase()}.`,
    receipt.transactionId || receipt.chequeNumber || receipt.accountNumber || receipt.id,
    'receipt',
    receipt.id,
    isCredit
      ? [line(`receipt-${receipt.id}-debit`, 'Cash-in-Hand & Bank', value), line(`receipt-${receipt.id}-credit`, counterpart, 0, value)]
      : [line(`receipt-${receipt.id}-debit`, counterpart, value), line(`receipt-${receipt.id}-credit`, 'Cash-in-Hand & Bank', 0, value)],
  );
}

export function buildJournalBook(
  loans: Loan[],
  receipts: ManualReceipt[],
  balanceSheetEntries: BalanceSheetEntry[] = [],
  period?: Partial<JournalBookPeriod>,
  company?: Company | null,
): JournalBookResult {
  const safePeriod = normalizePeriod(period);
  const vouchers: JournalVoucher[] = [];
  const scopedEntries = balanceSheetEntries.filter((entry) => !company || !entry.companyId || entry.companyId === company.id);

  scopedEntries.filter(isCapitalLedger).forEach((entry) => {
    const date = displayDate(entry.capitalDate, company?.createdAt || '');
    if (!isInPeriod(date, safePeriod)) return;
    const value = amount(entry.amount);
    const reference = entry.capitalReference || entry.id;
    const item = voucher(
      `capital-${entry.id}`,
      date,
      reference,
      'Capital',
      `Capital contribution recorded from ${entry.capitalContributor || entry.label}.`,
      reference,
      'capital',
      entry.id,
      [line(`capital-${entry.id}-debit`, 'Cash-in-Hand & Bank', value), line(`capital-${entry.id}-credit`, entry.capitalContributor || entry.label || 'Capital Account', 0, value)],
    );
    if (item) vouchers.push(item);
  });

  if (company && amount(company.openingBalance) > 0) {
    const date = displayDate(company.createdAt, safePeriod.fromDate || safePeriod.toDate);
    if (isInPeriod(date, safePeriod)) {
      const value = amount(company.openingBalance);
      const capitalLedger = `${company.name || company.shortCode} — Capital Account`;
      const isCredit = company.openingBalanceType !== 'DEBIT';
      const item = voucher(
        `company-opening-${company.id}`,
        date,
        `OB-${company.shortCode || company.id}`,
        'Opening Balance',
        `Opening balance recorded for ${company.name || company.shortCode}.`,
        company.shortCode || company.id,
        'company',
        company.id,
        isCredit
          ? [line(`company-opening-${company.id}-debit`, 'Cash-in-Hand & Bank', value), line(`company-opening-${company.id}-credit`, capitalLedger, 0, value)]
          : [line(`company-opening-${company.id}-debit`, capitalLedger, value), line(`company-opening-${company.id}-credit`, 'Cash-in-Hand & Bank', 0, value)],
      );
      if (item) vouchers.push(item);
    }
  }

  loans.forEach((loan) => buildLoanVouchers(loan, vouchers, safePeriod));
  const loansById = new Map(loans.map((loan) => [loan.id, loan]));
  receipts.forEach((receipt) => {
    // A DEBIT receipt linked to a loan is the recorded loan outflow and is
    // already represented by the loan disbursement voucher.
    if (receipt.loanId && receipt.debitCredit === 'DEBIT') return;
    const item = buildReceiptVoucher(receipt, loansById, safePeriod);
    if (item) vouchers.push(item);
  });

  vouchers.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const totalDebit = vouchers.reduce((sum, item) => sum + item.lines.reduce((lineSum, entry) => lineSum + entry.debit, 0), 0);
  const totalCredit = vouchers.reduce((sum, item) => sum + item.lines.reduce((lineSum, entry) => lineSum + entry.credit, 0), 0);
  return { period: safePeriod, vouchers, totalDebit, totalCredit };
}
