import { Company, Loan, ManualReceipt } from '@/lib/types';
import { isPaidStatus } from '@/lib/utils/statusMapping';
import { AccountingLine, ReportPeriod, dateKey, getLoanInterest, getLoanPrincipal, getLoanRepayable } from '@/lib/reportAccounting';
import type { BalanceSheetEntry } from '@/lib/balanceSheet';
import type { JournalLedgerType, JournalVoucher } from '@/lib/journalBook';

export interface BalanceSheetAccounting {
  period: ReportPeriod;
  totalRepayable: number;
  totalCollected: number;
  receivables: number;
  openingProfit: number;
  currentProfit: number;
  closingProfit: number;
  balanceSheetAssets: AccountingLine[];
  balanceSheetLiabilities: AccountingLine[];
}

const money = (value: unknown) => Math.max(0, Number(value) || 0);

function matchingCompanySplit(loan: Loan, company: Company) {
  const companyId = String(company.id || '').toUpperCase();
  const companyCode = String(company.shortCode || '').toUpperCase();
  return (loan.splits || []).find((split) => (
    String(split.companyId || '').toUpperCase() === companyId
    || String(split.companyCode || '').toUpperCase() === companyCode
  ));
}

function companyLoanProportion(loan: Loan, company: Company): number {
  const split = matchingCompanySplit(loan, company);
  if (!split) return 0;
  const repayable = money(loan.totalAmount);
  return repayable > 0
    ? money(split.splitAmount) / repayable
    : money(split.splitPercent) / 100;
}

function installmentCompanyAmount(
  installment: Loan['installments'][number],
  company: Company,
  loanProportion: number,
): number {
  const companySplits = installment.companySplits || {};
  const keys = Object.keys(companySplits);
  if (keys.length > 0) {
    const companyCode = String(company.shortCode || '').toUpperCase();
    const key = keys.find((candidate) => String(candidate).toUpperCase() === companyCode);
    return key ? money(companySplits[key]) : 0;
  }
  return money(installment.amountDue) * loanProportion;
}

/**
 * Projects the existing loan objects onto one funding company. The accounting
 * formula is intentionally unchanged; only each loan's existing split share is
 * carried into the same calculator used by the overall balance sheet.
 */
export function buildCompanyScopedLoans(loans: Loan[], company: Company): Loan[] {
  return loans.flatMap((loan) => {
    const proportion = companyLoanProportion(loan, company);
    if (proportion <= 0) return [];

    const installments = (loan.installments || []).map((installment) => {
      const amountDue = installmentCompanyAmount(installment, company, proportion);
      return {
        ...installment,
        amountDue,
        companySplits: { [company.shortCode]: amountDue },
      };
    });
    const scopedTotal = installments.length > 0
      ? installments.reduce((sum, installment) => sum + money(installment.amountDue), 0)
      : money(loan.totalAmount) * proportion;
    const scopedDisbursed = loan.disbursedAmount == null
      ? loan.disbursedAmount
      : money(loan.disbursedAmount) * proportion;
    const scopedInterest = loan.interestAmount == null
      ? loan.interestAmount
      : money(loan.interestAmount) * proportion;

    return [{
      ...loan,
      totalAmount: scopedTotal,
      disbursedAmount: scopedDisbursed,
      interestAmount: scopedInterest,
      openingBalance: money(loan.openingBalance) * proportion,
      installments,
      splits: loan.splits.filter((split) => (
        String(split.companyId || '').toUpperCase() === String(company.id || '').toUpperCase()
        || String(split.companyCode || '').toUpperCase() === String(company.shortCode || '').toUpperCase()
      )),
    }];
  });
}

export function buildCompanyScopedReceipts(
  receipts: ManualReceipt[],
  loans: Loan[],
  company: Company,
): ManualReceipt[] {
  const loansById = new Map(loans.map((loan) => [loan.id, loan]));
  return receipts.flatMap((receipt) => {
    // A standalone receipt has no company relationship. Keeping it out of a
    // company statement prevents another company's cash movement leaking in.
    if (!receipt.loanId) return [];
    const loan = loansById.get(receipt.loanId);
    if (!loan) return [];
    const proportion = companyLoanProportion(loan, company);
    if (proportion <= 0) return [];
    return [{ ...receipt, transactionAmount: money(receipt.transactionAmount) * proportion }];
  });
}

function isManualCapitalEntry(entry: BalanceSheetEntry): boolean {
  const group = entry.groupName.trim().toLowerCase();
  const label = entry.label.trim().toLowerCase();
  return entry.side === 'liabilities' && (entry.accountType === 'CAPITAL' || (
    group === 'capital account'
    || group.startsWith('capital ')
    || (group === 'loans (liability)' && label.includes('capital') && !label.includes('funding'))
  ));
}

/** Keeps only company-owned manual ledgers. Company capital comes from the
 * selected company's stored opening balance, never from loan split amounts. */
export function buildCompanyScopedBalanceSheetEntries(
  entries: BalanceSheetEntry[],
  company: Company,
): BalanceSheetEntry[] {
  return entries
    .filter((entry) => !entry.sourceKey || entry.sourceKey === 'MANUAL')
    .flatMap((entry) => {
      if (entry.companyId) return entry.companyId === company.id ? [entry] : [];
      if (isManualCapitalEntry(entry)) return [];
      return [];
    });
}

function isWithin(value: string, period: ReportPeriod): boolean {
  return Boolean(value) && value >= period.fromDate && value <= period.toDate;
}

function isOnOrBefore(value: string, date: string): boolean {
  return Boolean(value) && value <= date;
}

function previousDate(value: string): string {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
}

function installmentDate(installment: Loan['installments'][number]): string {
  return dateKey(installment.recdDate || installment.dueDate || installment.createdAt);
}

function paidAmountThrough(loan: Loan, asOfDate: string): number {
  return (loan.installments || []).reduce((sum, installment) => {
    const date = installmentDate(installment);
    return sum + (isPaidStatus(installment.status) && isOnOrBefore(date, asOfDate) ? money(installment.amountDue) : 0);
  }, 0);
}

function receiptNetThrough(receipts: ManualReceipt[], asOfDate: string, excludedReceiptIds: Set<string>): number {
  return receipts.reduce((sum, receipt) => {
    if (excludedReceiptIds.has(receipt.id)) return sum;
    if (!isOnOrBefore(dateKey(receipt.transactionDate), asOfDate)) return sum;
    const amount = money(receipt.transactionAmount);
    return sum + (receipt.debitCredit === 'CREDIT' ? amount : -amount);
  }, 0);
}

function receiptNetInPeriod(receipts: ManualReceipt[], period: ReportPeriod, excludedReceiptIds: Set<string>): number {
  return receipts.reduce((sum, receipt) => {
    if (excludedReceiptIds.has(receipt.id)) return sum;
    if (!isWithin(dateKey(receipt.transactionDate), period)) return sum;
    const amount = money(receipt.transactionAmount);
    return sum + (receipt.debitCredit === 'CREDIT' ? amount : -amount);
  }, 0);
}

function generalAdvanceReceiptIds(receipts: ManualReceipt[]): Set<string> {
  return new Set(receipts
    .filter((receipt) => !receipt.loanId && receipt.debitCredit === 'DEBIT')
    .map((receipt) => receipt.id));
}

function loanDisbursementReceiptIds(receipts: ManualReceipt[], loans: Loan[], asOfDate: string): Set<string> {
  const usedLoanIds = new Set<string>();
  const excludedReceiptIds = new Set<string>();
  const activeLoans = loans.filter((loan) => (
    !loan.isOpeningBalanceOnly && dateKey(loan.startDate || loan.createdAt) <= asOfDate
  ));

  receipts
    .filter((receipt) => receipt.debitCredit === 'DEBIT' && isOnOrBefore(dateKey(receipt.transactionDate), asOfDate))
    .forEach((receipt) => {
      const receiptDate = dateKey(receipt.transactionDate);
      const amount = money(receipt.transactionAmount);
      const description = [
        receipt.transactionDescription,
        receipt.transactionId,
        receipt.remarks,
      ].join(' ').trim().toLowerCase();

      const matchingLoans = activeLoans.filter((loan) => {
        if (usedLoanIds.has(loan.id) || receiptDate < dateKey(loan.startDate || loan.createdAt)) return false;
        const matchesAmount = Math.abs(amount - getLoanRepayable(loan)) < 0.01 || Math.abs(amount - getLoanPrincipal(loan)) < 0.01;
        if (!matchesAmount) return false;
        const identity = [loan.id, loan.codeNo, loan.customerName].filter(Boolean).join(' ').toLowerCase();
        return !description || description.includes(identity) || identity.split(' ').some((part) => part.length > 2 && description.includes(part));
      });

      const explicitMatches = matchingLoans.filter((loan) => {
        const identity = [loan.id, loan.codeNo, loan.customerName].filter(Boolean).join(' ').toLowerCase();
        return description && identity.split(' ').some((part) => part.length > 2 && description.includes(part));
      });
      const candidateLoans = explicitMatches.length > 0 ? explicitMatches : (description ? [] : matchingLoans);
      if (candidateLoans.length !== 1) return;

      usedLoanIds.add(candidateLoans[0].id);
      excludedReceiptIds.add(receipt.id);
    });

  return excludedReceiptIds;
}

function bookedInterestThrough(loans: Loan[], asOfDate: string): number {
  return loans.reduce((sum, loan) => {
    const startDate = dateKey(loan.startDate || loan.createdAt);
    return sum + (!loan.isOpeningBalanceOnly && startDate && startDate <= asOfDate ? getLoanInterest(loan) : 0);
  }, 0);
}

function bookedInterestInPeriod(loans: Loan[], period: ReportPeriod): number {
  return loans.reduce((sum, loan) => {
    const startDate = dateKey(loan.startDate || loan.createdAt);
    return sum + (!loan.isOpeningBalanceOnly && isWithin(startDate, period) ? getLoanInterest(loan) : 0);
  }, 0);
}

function openingBalanceSigned(loan: Loan): number {
  const amount = money(loan.openingBalance);
  return loan.openingBalanceType === 'CREDIT' ? -amount : amount;
}

interface JournalAccountingAdjustment {
  cash: number;
  customer: number;
  customerLedgers: Map<string, { ledger: string; ledgerId?: string | null; amount: number }>;
  profit: number;
  assets: Map<string, number>;
  liabilities: number;
  capital: number;
}

function journalAdjustmentThrough(vouchers: JournalVoucher[], asOfDate: string): JournalAccountingAdjustment {
  const result: JournalAccountingAdjustment = {
    cash: 0,
    customer: 0,
    customerLedgers: new Map(),
    profit: 0,
    assets: new Map<string, number>(),
    liabilities: 0,
    capital: 0,
  };
  vouchers.forEach((voucher) => {
    if (!isOnOrBefore(dateKey(voucher.date), asOfDate)) return;
    voucher.lines.forEach((line) => {
      const type: JournalLedgerType | undefined = line.ledgerType;
      const debit = money(line.debit);
      const credit = money(line.credit);
      if (!type || (!debit && !credit)) return;
      if (type === 'CASH') result.cash += debit - credit;
      else if (type === 'CUSTOMER') {
        const key = String(line.ledgerId || line.ledger).trim().toLowerCase();
        const current = result.customerLedgers.get(key) || { ledger: line.ledger, ledgerId: line.ledgerId, amount: 0 };
        result.customerLedgers.set(key, { ...current, amount: current.amount + debit - credit });
        result.customer += debit - credit;
      }
      else if (type === 'ASSET') result.assets.set(line.ledger, (result.assets.get(line.ledger) || 0) + debit - credit);
      else if (type === 'LIABILITY') result.liabilities += credit - debit;
      else if (type === 'CAPITAL') result.capital += credit - debit;
      else if (type === 'INCOME') result.profit += credit - debit;
      else if (type === 'EXPENSE') result.profit += debit - credit;
    });
  });
  return result;
}

function journalAdjustmentInPeriod(vouchers: JournalVoucher[], period: ReportPeriod): JournalAccountingAdjustment {
  const prior = journalAdjustmentThrough(vouchers, previousDate(period.fromDate));
  const closing = journalAdjustmentThrough(vouchers, period.toDate);
  const result: JournalAccountingAdjustment = {
    cash: closing.cash - prior.cash,
    customer: closing.customer - prior.customer,
    customerLedgers: new Map(),
    profit: closing.profit - prior.profit,
    assets: new Map<string, number>(),
    liabilities: closing.liabilities - prior.liabilities,
    capital: closing.capital - prior.capital,
  };
  closing.assets.forEach((value, key) => result.assets.set(key, value - (prior.assets.get(key) || 0)));
  prior.assets.forEach((value, key) => {
    if (!result.assets.has(key)) result.assets.set(key, -value);
  });
  const customerKeys = new Set([...closing.customerLedgers.keys(), ...prior.customerLedgers.keys()]);
  customerKeys.forEach((key) => {
    const closingLedger = closing.customerLedgers.get(key);
    const priorLedger = prior.customerLedgers.get(key);
    result.customerLedgers.set(key, {
      ledger: closingLedger?.ledger || priorLedger?.ledger || key,
      ledgerId: closingLedger?.ledgerId || priorLedger?.ledgerId,
      amount: (closingLedger?.amount || 0) - (priorLedger?.amount || 0),
    });
  });
  return result;
}

export function buildBalanceSheetAccounting(
  loans: Loan[],
  receipts: ManualReceipt[],
  period: ReportPeriod,
  balanceSheetEntries: BalanceSheetEntry[] = [],
  company?: Company,
  journalVouchers: JournalVoucher[] = [],
): BalanceSheetAccounting {
  const requestedPeriod = {
    fromDate: dateKey(period.fromDate),
    toDate: dateKey(period.toDate),
  };
  const safePeriod = requestedPeriod.fromDate <= requestedPeriod.toDate
    ? requestedPeriod
    : { fromDate: requestedPeriod.toDate, toDate: requestedPeriod.fromDate };
  const activeLoans = loans.filter((loan) => dateKey(loan.startDate || loan.createdAt) <= safePeriod.toDate);
  const normalLoans = activeLoans.filter((loan) => !loan.isOpeningBalanceOnly);
  const openingLoans = activeLoans.filter((loan) => loan.isOpeningBalanceOnly);

  const normalRepayable = normalLoans.reduce((sum, loan) => sum + getLoanRepayable(loan), 0);
  const openingDebitBalance = openingLoans.reduce((sum, loan) => {
    if (loan.openingBalanceType === 'CREDIT') return sum;
    return sum + Math.max(0, openingBalanceSigned(loan) - paidAmountThrough(loan, safePeriod.toDate));
  }, 0);
  const openingDebitAdjustment = openingLoans.reduce((sum, loan) => {
    if (loan.openingBalanceType === 'CREDIT') return sum;
    return sum + Math.max(0, openingBalanceSigned(loan));
  }, 0);
  const openingCreditBalance = openingLoans.reduce((sum, loan) => sum + Math.max(0, -openingBalanceSigned(loan)), 0);
  const normalCollected = normalLoans.reduce((sum, loan) => sum + paidAmountThrough(loan, safePeriod.toDate), 0);
  const totalCollected = activeLoans.reduce((sum, loan) => sum + paidAmountThrough(loan, safePeriod.toDate), 0);
  const totalRepayable = normalRepayable + openingDebitBalance;
  const normalReceivables = Math.max(0, normalRepayable - normalCollected);
  const priorDate = previousDate(safePeriod.fromDate);
  const excludedReceiptIds = loanDisbursementReceiptIds(receipts, loans, safePeriod.toDate);
  const generalAdvanceIds = generalAdvanceReceiptIds(receipts);
  const profitReceiptIds = new Set([...excludedReceiptIds, ...generalAdvanceIds]);
  const openingProfit = bookedInterestThrough(loans, priorDate) + receiptNetThrough(receipts, priorDate, profitReceiptIds);
  const currentProfit = bookedInterestInPeriod(loans, safePeriod) + receiptNetInPeriod(receipts, safePeriod, profitReceiptIds);
  const manualCapitalCredit = balanceSheetEntries
    .filter((entry) => (
      entry.side === 'liabilities'
      && (company ? entry.companyId === company.id : !entry.companyId)
      && (
        entry.accountType === 'CAPITAL'
        ||
        entry.groupName.trim().toLowerCase() === 'capital account'
        || entry.groupName.trim().toLowerCase().startsWith('capital ')
        || (
          entry.groupName.trim().toLowerCase() === 'loans (liability)'
          && entry.label.trim().toLowerCase().includes('capital')
          && !entry.label.trim().toLowerCase().includes('funding')
        )
      )
      && (!entry.sourceKey || entry.sourceKey === 'MANUAL')
    ))
    .reduce((sum, entry) => sum + Math.max(0, Number(entry.amount) || 0), 0);
  const companyOpeningBalance = company ? money(company.openingBalance) : 0;
  const companyOpeningCredit = company?.openingBalanceType === 'CREDIT' ? companyOpeningBalance : 0;
  const companyOpeningDebit = company?.openingBalanceType === 'DEBIT' ? companyOpeningBalance : 0;
  const companyCapitalOverride = company && balanceSheetEntries.some((entry) => (
    entry.overridesId === 'liability-company-opening-capital'
  ));
  const capitalCredit = company
    ? (companyCapitalOverride ? manualCapitalCredit : companyOpeningCredit + manualCapitalCredit)
    : manualCapitalCredit;
  const principalFunded = normalLoans.reduce((sum, loan) => sum + getLoanPrincipal(loan), 0);
  const receiptNet = receiptNetThrough(receipts, safePeriod.toDate, excludedReceiptIds);
  const generalAdvanceBalance = receipts.reduce((sum, receipt) => {
    if (receipt.loanId || !isOnOrBefore(dateKey(receipt.transactionDate), safePeriod.toDate)) return sum;
    const amount = money(receipt.transactionAmount);
    return sum + (receipt.debitCredit === 'DEBIT' ? amount : -amount);
  }, 0);
  const availableFunding = capitalCredit + openingCreditBalance;
  // Cash is the net result of all funding and cash movements. Do not clamp the
  // funding position before collections are added: a collection can settle a
  // temporary funding shortfall in the same period.
  const netCashPosition = availableFunding - principalFunded + totalCollected + receiptNet;
  const journalClosing = journalAdjustmentThrough(journalVouchers, safePeriod.toDate);
  const journalPrior = journalAdjustmentThrough(journalVouchers, previousDate(safePeriod.fromDate));
  const journalCurrent = journalAdjustmentInPeriod(journalVouchers, safePeriod);
  const adjustedNetCashPosition = netCashPosition + journalClosing.cash;
  const cashBalance = Math.max(0, adjustedNetCashPosition);
  const bankOverdraft = Math.max(0, -adjustedNetCashPosition);
  const customerBalancesById = new Map<string, number>();
  const customerBalancesByName = new Map<string, number>();
  normalLoans.forEach((loan) => {
    const balance = Math.max(0, getLoanRepayable(loan) - paidAmountThrough(loan, safePeriod.toDate));
    customerBalancesById.set(loan.customerId, (customerBalancesById.get(loan.customerId) || 0) + balance);
    const nameKey = String(loan.customerName || '').trim().toLowerCase();
    if (nameKey) customerBalancesByName.set(nameKey, (customerBalancesByName.get(nameKey) || 0) + balance);
  });
  let matchedCustomerAdjustment = 0;
  const unmatchedCustomerLedgers: { ledger: string; amount: number }[] = [];
  journalClosing.customerLedgers.forEach((entry) => {
    const nameKey = entry.ledger.trim().toLowerCase();
    const hasIdMatch = Boolean(entry.ledgerId && customerBalancesById.has(entry.ledgerId));
    const hasNameMatch = customerBalancesByName.has(nameKey);
    if (hasIdMatch || hasNameMatch) {
      matchedCustomerAdjustment += entry.amount;
    } else if (Math.abs(entry.amount) > 0.005) {
      unmatchedCustomerLedgers.push({ ledger: entry.ledger, amount: entry.amount });
    }
  });
  const matchedReceivables = normalReceivables + matchedCustomerAdjustment;
  const adjustedReceivables = Math.max(0, matchedReceivables);
  const customerCreditBalance = openingCreditBalance + Math.max(0, -matchedReceivables);
  const adjustedOpeningProfit = openingProfit + journalPrior.profit;
  const adjustedCurrentProfit = currentProfit + journalCurrent.profit;
  const adjustedClosingProfit = adjustedOpeningProfit + adjustedCurrentProfit;

  const assets: AccountingLine[] = [
    { id: 'asset-receivables', side: 'assets', groupName: 'Loans & Advances', label: 'Customer Receivables', amount: adjustedReceivables, sortOrder: 10, sourceKey: 'CUSTOMER_RECEIVABLES' },
    { id: 'asset-cash-bank', side: 'assets', groupName: 'Current Assets', label: 'Cash-in-Hand & Bank', amount: cashBalance, sortOrder: 20, sourceKey: 'COLLECTIONS' },
  ];
  if (companyOpeningDebit > 0) {
    assets.push({ id: 'asset-company-opening-capital', side: 'assets', groupName: 'Capital Account', label: 'Debit Balance', amount: companyOpeningDebit, sortOrder: 25, sourceKey: 'CALCULATED' });
  }
  if (generalAdvanceBalance > 0) {
    assets.push({ id: 'asset-general-advances', side: 'assets', groupName: 'Loans & Advances', label: 'General Advances', amount: generalAdvanceBalance, sortOrder: 20, sourceKey: 'CALCULATED' });
  }
  if (openingDebitBalance > 0) {
    assets.push({ id: 'asset-opening-receivables', side: 'assets', groupName: 'Loans & Advances', label: 'Opening Customer Balances', amount: openingDebitBalance, sortOrder: 15, sourceKey: 'CALCULATED' });
  }
  if (adjustedClosingProfit < 0) {
    assets.push({ id: 'asset-profit-debit', side: 'assets', groupName: 'Profit & Loss A/c', label: 'Debit Balance', amount: Math.abs(adjustedClosingProfit), sortOrder: 30, sourceKey: 'CALCULATED' });
  } else if (adjustedOpeningProfit < 0) {
    assets.push({ id: 'asset-profit-opening-debit', side: 'assets', groupName: 'Profit & Loss A/c', label: 'Opening Balance', amount: Math.abs(adjustedOpeningProfit), sortOrder: 29, sourceKey: 'CALCULATED' });
  }

  journalClosing.assets.forEach((value, label) => {
    if (value > 0) assets.push({ id: `asset-journal-${label}`, side: 'assets', groupName: 'Current Assets', label, amount: value, sortOrder: 22, sourceKey: 'CALCULATED' });
  });
  unmatchedCustomerLedgers.forEach((entry, index) => {
    if (entry.amount > 0) assets.push({ id: `asset-journal-customer-${index}`, side: 'assets', groupName: 'Loans & Advances', label: entry.ledger, amount: entry.amount, sortOrder: 12, sourceKey: 'CALCULATED' });
  });

  const liabilities: AccountingLine[] = [];
  if (adjustedClosingProfit >= 0) {
    if (adjustedOpeningProfit > 0) {
      liabilities.push({ id: 'liability-profit-opening', side: 'liabilities', groupName: 'Profit & Loss A/c', label: 'Opening Balance', amount: adjustedOpeningProfit, sortOrder: 30, sourceKey: 'CALCULATED' });
    }
    if (adjustedCurrentProfit !== 0) {
      liabilities.push({ id: 'liability-profit-current', side: 'liabilities', groupName: 'Profit & Loss A/c', label: 'Current Period', amount: adjustedCurrentProfit, sortOrder: 31, sourceKey: 'CALCULATED' });
    }
  }
  if (!company && openingDebitAdjustment > 0) {
    liabilities.push({ id: 'liability-opening-adjustment', side: 'liabilities', groupName: 'Capital Account', label: 'Opening Balance Adjustment', amount: openingDebitAdjustment, sortOrder: 25, sourceKey: 'CALCULATED' });
  }
  if (companyOpeningCredit > 0) {
    liabilities.push({ id: 'liability-company-opening-capital', side: 'liabilities', groupName: 'Capital Account', label: 'Capital Amount', amount: companyOpeningCredit, sortOrder: 10, sourceKey: 'CALCULATED' });
  }
  if (openingCreditBalance > 0) {
    liabilities.push({ id: 'liability-customer-credit', side: 'liabilities', groupName: 'Current Liabilities', label: 'Customer Credit Balances', amount: customerCreditBalance, sortOrder: 41, sourceKey: 'CALCULATED' });
  } else if (customerCreditBalance > 0) {
    liabilities.push({ id: 'liability-customer-credit', side: 'liabilities', groupName: 'Current Liabilities', label: 'Customer Credit Balances', amount: customerCreditBalance, sortOrder: 41, sourceKey: 'CALCULATED' });
  }
  if (bankOverdraft > 0) {
    liabilities.push({ id: 'liability-bank-overdraft', side: 'liabilities', groupName: 'Current Liabilities', label: 'Bank Overdraft', amount: bankOverdraft, sortOrder: 40, sourceKey: 'CALCULATED' });
  }
  if (generalAdvanceBalance < 0) {
    liabilities.push({ id: 'liability-general-advance-credit', side: 'liabilities', groupName: 'Current Liabilities', label: 'General Advance Credits', amount: Math.abs(generalAdvanceBalance), sortOrder: 42, sourceKey: 'CALCULATED' });
  }
  if (journalClosing.liabilities > 0) {
    liabilities.push({ id: 'liability-journal', side: 'liabilities', groupName: 'Current Liabilities', label: 'Journal Liabilities', amount: journalClosing.liabilities, sortOrder: 43, sourceKey: 'CALCULATED' });
  }
  if (journalClosing.capital > 0) {
    liabilities.push({ id: 'liability-journal-capital', side: 'liabilities', groupName: 'Capital Account', label: 'Journal Capital', amount: journalClosing.capital, sortOrder: 11, sourceKey: 'CALCULATED' });
  } else if (journalClosing.capital < 0) {
    assets.push({ id: 'asset-journal-capital-debit', side: 'assets', groupName: 'Capital Account', label: 'Journal Capital Debit Balance', amount: Math.abs(journalClosing.capital), sortOrder: 26, sourceKey: 'CALCULATED' });
  }
  if (journalClosing.liabilities < 0) {
    assets.push({ id: 'asset-journal-liability-debit', side: 'assets', groupName: 'Current Assets', label: 'Journal Liability Debit Balance', amount: Math.abs(journalClosing.liabilities), sortOrder: 27, sourceKey: 'CALCULATED' });
  }
  unmatchedCustomerLedgers.forEach((entry, index) => {
    if (entry.amount < 0) liabilities.push({ id: `liability-journal-customer-${index}`, side: 'liabilities', groupName: 'Current Liabilities', label: entry.ledger, amount: Math.abs(entry.amount), sortOrder: 42, sourceKey: 'CALCULATED' });
  });
  journalClosing.assets.forEach((value, label) => {
    if (value < 0) liabilities.push({ id: `liability-journal-asset-${label}`, side: 'liabilities', groupName: 'Current Liabilities', label: `${label} (Credit Balance)`, amount: Math.abs(value), sortOrder: 44, sourceKey: 'CALCULATED' });
  });

  return {
    period: safePeriod,
    totalRepayable,
    totalCollected,
    receivables: adjustedReceivables,
    openingProfit: adjustedOpeningProfit,
    currentProfit: adjustedCurrentProfit,
    closingProfit: adjustedClosingProfit,
    balanceSheetAssets: assets,
    balanceSheetLiabilities: liabilities,
  };
}
