import type { Company, Loan } from '@/lib/types';
import type { CompanyBankExport, CompanyExportRow, CompanyFundedLoanExport } from '@/lib/exportUtils';
import { getDerivedLoanStatus } from '@/app/loans/_components/LoansListView';
import { getInstallmentCompanyShare } from '@/lib/utils/exportScheduleReport';
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';
import {
  getCompanyShareForPaidAmount,
  getInstallmentPaidAmount,
  isPaidStatus,
} from '@/lib/utils/statusMapping';

type LoanSplitItem = NonNullable<Loan['splits']>[number];

export interface CompanyLoanMetricRow {
  loan: Loan;
  split?: LoanSplitItem;
  loanTotalAmount: number;
  splitPercent: number;
  companyFundedAmount: number;
  companyPrincipalAmount: number;
  companyInterestAmount: number;
  companyCollectedAmount: number;
  companyBalanceAmount: number;
  derivedStatus: string;
  paidEmis: number;
  totalEmis: number;
}

export interface CompanyPortfolioMetrics {
  totalFunded: number;
  totalPrincipal: number;
  totalInterest: number;
  totalCollected: number;
  totalBalanceDue: number;
  loansCount: number;
  activeLoansCount: number;
  closedLoansCount: number;
  paidEmis: number;
  totalEmis: number;
  loanRows: CompanyLoanMetricRow[];
}

export function findSplitForCompany(loan: Loan, company: Company): LoanSplitItem | undefined {
  const codeUpper = company.shortCode?.toUpperCase() || '';
  const nameUpper = company.name?.toUpperCase() || '';
  return (loan.splits || []).find(
    (sp) =>
      sp.companyId === company.id ||
      (sp.companyCode && sp.companyCode.toUpperCase() === codeUpper) ||
      (sp.companyName && sp.companyName.toUpperCase() === nameUpper)
  );
}

/**
 * Computes exact funded, collected, pending balance, split %, and active/closed counts
 * for a single company across all loans dynamically from live installment payments.
 */
export function computeCompanyLoansMetrics(
  company: Company,
  loans: Loan[]
): CompanyPortfolioMetrics {
  const matchingLoans = loans.filter((l) => Boolean(findSplitForCompany(l, company)));

  let totalFunded = 0;
  let totalPrincipal = 0;
  let totalInterest = 0;
  let totalCollected = 0;
  let totalBalanceDue = 0;
  let activeLoansCount = 0;
  let totalPaidEmis = 0;
  let totalScheduledEmis = 0;

  const loanRows: CompanyLoanMetricRow[] = matchingLoans.map((l) => {
    const sp = findSplitForCompany(l, company);
    const loanTotalAmount = Number(l.totalAmount) || 0;
    const companyFundedAmount =
      sp && Number(sp.splitAmount) > 0
        ? Math.round(Number(sp.splitAmount))
        : sp && Number(sp.splitPercent) > 0
          ? Math.round((loanTotalAmount * Number(sp.splitPercent)) / 100)
          : 0;

    const rawPct =
      sp && Number(sp.splitPercent) > 0
        ? Number(sp.splitPercent)
        : loanTotalAmount > 0
          ? (companyFundedAmount / loanTotalAmount) * 100
          : 0;
    const splitPercent = Math.round(rawPct * 100) / 100;

    const interestBreakdown = computeLoanInterestSplit({
      totalAmount: loanTotalAmount,
      disbursedAmount: l.disbursedAmount,
      interestAmount: l.interestAmount,
      splits: l.splits,
      companies: [company],
    });
    const codeUpper = company.shortCode?.toUpperCase() || '';
    const bdRow = interestBreakdown.companyBreakdown.find(
      (b) => b.companyId === company.id || b.companyCode.toUpperCase() === codeUpper
    );
    const companyInterestAmount = bdRow ? bdRow.interestAmount : 0;
    const companyPrincipalAmount = bdRow
      ? bdRow.principalAmount
      : Math.max(0, companyFundedAmount - companyInterestAmount);

    const insts = l.installments || [];
    let compCollected = 0;
    let paidEmis = 0;

    if (insts.length > 0) {
      insts.forEach((inst) => {
        if (isPaidStatus(inst.status)) paidEmis += 1;
        const share = getInstallmentCompanyShare(l, inst, company.shortCode);
        const instPaid = getInstallmentPaidAmount(inst);
        compCollected += getCompanyShareForPaidAmount(
          share.amount,
          Number(inst.amountDue || 0),
          instPaid
        );
      });
    } else if (isPaidStatus(l.status)) {
      compCollected = companyFundedAmount;
    }

    compCollected = Math.min(companyFundedAmount, Math.max(0, Math.round(compCollected)));
    const companyBalanceAmount = Math.max(0, companyFundedAmount - compCollected);
    const derivedStatus = getDerivedLoanStatus(l);
    if (derivedStatus !== 'Closed') activeLoansCount += 1;

    const emiCount = insts.length || l.installmentCount || 0;
    totalPaidEmis += paidEmis;
    totalScheduledEmis += emiCount;
    totalFunded += companyFundedAmount;
    totalPrincipal += companyPrincipalAmount;
    totalInterest += companyInterestAmount;
    totalCollected += compCollected;
    totalBalanceDue += companyBalanceAmount;

    return {
      loan: l,
      split: sp,
      loanTotalAmount,
      splitPercent,
      companyFundedAmount,
      companyPrincipalAmount,
      companyInterestAmount,
      companyCollectedAmount: compCollected,
      companyBalanceAmount,
      derivedStatus,
      paidEmis,
      totalEmis: emiCount,
    };
  });

  const resolvedFunded = matchingLoans.length > 0 ? totalFunded : Number(company.totalFunded || 0);
  const resolvedPrincipal = matchingLoans.length > 0 ? totalPrincipal : resolvedFunded;
  const resolvedLoansCount =
    matchingLoans.length > 0 ? matchingLoans.length : Number(company.activeLoansCount || 0);
  const resolvedBalance = matchingLoans.length > 0 ? totalBalanceDue : resolvedFunded;

  return {
    totalFunded: resolvedFunded,
    totalPrincipal: resolvedPrincipal,
    totalInterest,
    totalCollected,
    totalBalanceDue: resolvedBalance,
    loansCount: resolvedLoansCount,
    activeLoansCount: matchingLoans.length > 0 ? activeLoansCount : resolvedLoansCount,
    closedLoansCount: matchingLoans.length > 0 ? matchingLoans.length - activeLoansCount : 0,
    paidEmis: totalPaidEmis,
    totalEmis: totalScheduledEmis,
    loanRows,
  };
}

/** Formats a company and its live loan allocations for PDF & Excel export. */
export function buildCompanyExportRow(company: Company, loans: Loan[]): CompanyExportRow {
  const metrics = computeCompanyLoansMetrics(company, loans);

  const fundedLoans: CompanyFundedLoanExport[] = metrics.loanRows.map((row) => ({
    loanId: row.loan.id,
    codeNo: row.loan.codeNo || row.loan.id,
    customerName: row.loan.customerName,
    place: row.loan.place || '—',
    startDate: row.loan.startDate || '—',
    status: row.derivedStatus || row.loan.status || 'Active',
    loanTotalAmount: row.loanTotalAmount,
    splitPercent: row.splitPercent,
    companyFundedAmount: row.companyFundedAmount,
    companyPrincipalAmount: row.companyPrincipalAmount,
    companyInterestAmount: row.companyInterestAmount,
    companyCollectedAmount: row.companyCollectedAmount,
    companyBalanceAmount: row.companyBalanceAmount,
  }));

  const banks: CompanyBankExport[] = [];
  const hasPrimaryBank = Boolean(
    company.bankAccountName ||
      company.bankName ||
      company.bankBranch ||
      company.bankAccountNumber ||
      company.ifscCode ||
      company.micrCode ||
      company.upiId
  );
  if (hasPrimaryBank) {
    banks.push({
      label: 'Primary Bank A/c',
      bankAccountName: company.bankAccountName || '—',
      bankName: company.bankName || '',
      bankBranch: company.bankBranch || '',
      bankAccountNumber: company.bankAccountNumber || '—',
      ifscCode: company.ifscCode || '—',
      micrCode: company.micrCode || '—',
      upiId: company.upiId || '—',
    });
  }
  (company.extraBankAccounts || []).forEach((eb, ebIdx) => {
    banks.push({
      label: eb.label || `Additional Bank #${ebIdx + 1}`,
      bankAccountName: eb.bankAccountName || '—',
      bankName: eb.bankName || '',
      bankBranch: eb.bankBranch || '',
      bankAccountNumber: eb.bankAccountNumber || '—',
      ifscCode: eb.ifscCode || '—',
      micrCode: eb.micrCode || '—',
      upiId: eb.upiId || '—',
    });
  });

  const phoneStr = [company.phoneCountryCode, company.phone].filter(Boolean).join(' ').trim();

  return {
    id: company.id,
    shortCode: company.shortCode,
    name: company.name,
    isOutsideParty: Boolean(company.isOutsideParty),
    openingBalance: Number(company.openingBalance) || 0,
    openingBalanceType: company.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT',
    totalFunded: metrics.totalFunded,
    totalPrincipal: metrics.totalPrincipal,
    totalInterest: metrics.totalInterest,
    totalCollected: metrics.totalCollected,
    totalBalanceDue: metrics.totalBalanceDue,
    activeLoansCount: metrics.loansCount,
    ownerName: company.ownerName,
    phone: phoneStr,
    address: company.address,
    gstNumber: company.gstNumber,
    panNumber: company.panNumber,
    aadhaarNumber: company.aadhaarNumber,
    notes: company.notes,
    banks,
    fundedLoans,
  };
}
