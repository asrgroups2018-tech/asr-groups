import { Company, Loan, ManualReceipt } from '@/lib/types';
import { BalanceSheetEntry } from '@/lib/balanceSheet';
import { dateKey, getLoanInterest, getLoanPrincipal } from '@/lib/reportAccounting';
import { isPaidStatus } from '@/lib/utils/statusMapping';

export interface CapitalLedgerRow {
  id: string;
  date: string;
  particulars: string;
  category: 'Capital contribution' | 'Loan disbursement' | 'Collection' | 'Cash / bank movement' | 'Interest booked';
  debit: number;
  credit: number;
  cashEffect: number;
  nonCash?: boolean;
  reference: string;
}

const amount = (value: unknown) => Math.max(0, Number(value) || 0);

function isCapitalEntry(entry: BalanceSheetEntry): boolean {
  const group = entry.groupName.trim().toLowerCase();
  const label = entry.label.trim().toLowerCase();
  return entry.side === 'liabilities' && (entry.accountType === 'CAPITAL' || (
    group === 'capital account'
    || group.startsWith('capital ')
    || (group === 'loans (liability)' && label.includes('capital') && !label.includes('funding'))
  ));
}

function inScope(date: string, asOfDate: string): boolean {
  return !asOfDate || !date || date <= asOfDate;
}

function installmentDate(loan: Loan, installment: Loan['installments'][number]): string {
  return dateKey(installment.recdDate || installment.dueDate || loan.startDate || loan.createdAt);
}

export function buildCapitalLedger(
  entries: BalanceSheetEntry[],
  loans: Loan[],
  receipts: ManualReceipt[],
  asOfDate: string,
  company?: Company | null,
): CapitalLedgerRow[] {
  const rows: CapitalLedgerRow[] = [];
  const scopedEntries = entries.filter((entry) => (
    !entry.hidden
    && isCapitalEntry(entry)
    && amount(entry.amount) > 0
    && (!company || !entry.companyId || entry.companyId === company.id)
  ));

  scopedEntries.forEach((entry) => {
    const value = amount(entry.amount);
    const date = dateKey(entry.capitalDate || company?.createdAt || asOfDate);
    if (!inScope(date, asOfDate)) return;
    rows.push({
      id: `capital-${entry.id}`,
      date,
      particulars: entry.capitalContributor || entry.label || 'Capital contribution',
      category: 'Capital contribution',
      debit: 0,
      credit: value,
      cashEffect: value,
      reference: entry.capitalReference || entry.id,
    });
  });

  loans.forEach((loan) => {
    const date = dateKey(loan.startDate || loan.createdAt);
    if (!inScope(date, asOfDate)) return;
    const principal = getLoanPrincipal(loan);
    if (principal > 0) {
      rows.push({
        id: `loan-disbursement-${loan.id}`,
        date,
        particulars: `${loan.customerName || 'Customer'} · loan disbursement`,
        category: 'Loan disbursement',
        debit: principal,
        credit: 0,
        cashEffect: -principal,
        reference: loan.codeNo || loan.id,
      });
    }
    const interest = getLoanInterest(loan);
    if (interest > 0) {
      rows.push({
        id: `loan-interest-${loan.id}`,
        date,
        particulars: `${loan.customerName || 'Customer'} · interest booked`,
        category: 'Interest booked',
        debit: 0,
        credit: interest,
        cashEffect: 0,
        nonCash: true,
        reference: loan.codeNo || loan.id,
      });
    }

    (loan.installments || []).forEach((installment) => {
      if (!isPaidStatus(installment.status)) return;
      const paymentDate = installmentDate(loan, installment);
      if (!inScope(paymentDate, asOfDate)) return;
      const paid = amount(installment.amountDue);
      if (paid <= 0) return;
      rows.push({
        id: `collection-${installment.id || `${loan.id}-${installment.seqNo}`}`,
        date: paymentDate,
        particulars: `${loan.customerName || 'Customer'} · installment ${installment.seqNo || ''}`.trim(),
        category: 'Collection',
        debit: 0,
        credit: paid,
        cashEffect: paid,
        reference: loan.codeNo || loan.id,
      });
    });
  });

  receipts.forEach((receipt) => {
    const date = dateKey(receipt.transactionDate);
    if (!inScope(date, asOfDate) || (receipt.loanId && receipt.debitCredit === 'DEBIT')) return;
    const value = amount(receipt.transactionAmount);
    if (value <= 0) return;
    const isCredit = receipt.debitCredit === 'CREDIT';
    rows.push({
      id: `receipt-${receipt.id}`,
      date,
      particulars: receipt.transactionDescription || receipt.remarks || 'Cash / bank transaction',
      category: isCredit ? 'Collection' : 'Cash / bank movement',
      debit: isCredit ? 0 : value,
      credit: isCredit ? value : 0,
      cashEffect: isCredit ? value : -value,
      reference: receipt.receiptNumber || receipt.transactionId || receipt.accountNumber || receipt.id,
    });
  });

  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}
