'use client';

import React, { useMemo } from 'react';
import {
  CheckCircle2,
  Building2,
  CalendarDays,
  CreditCard,
  Layers,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { Customer, Company, RepaymentFrequency } from '@/lib/types';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { numberToIndianWords } from '@/lib/utils/numberToWords';
import { formatDisplayDate } from '@/components/ui/DatePicker';
import { LoanChequeRow } from './ChequesStep';
import { ScheduleStepRow } from './ScheduleStep';
import { computeTargetCompanyAmounts } from '../splitMath';
import styles from '../NewLoanModal.module.css';

interface ReviewStepProps {
  targetCustomer: Customer | undefined;
  customerSearch: string;
  loanCode?: string;
  paymentThrough?: string;
  totalAmount: number;
  disbursedAmount: number;
  interestAmount: number;
  includeInterest: boolean;
  includeTotalAmount: boolean;
  openingBalance: number;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  installmentCount: number;
  frequency: RepaymentFrequency;
  startDate: string;
  chequeRows: LoanChequeRow[];
  scheduleRows?: ScheduleStepRow[];
  selectedCompanies: Company[];
  companyPcts: Record<string, number>;
  companyManualAmounts: Record<string, number>;
  splitMode?: 'PERCENT' | 'MANUAL';
}

export const ReviewStep: React.FC<ReviewStepProps> = ({
  targetCustomer,
  customerSearch,
  loanCode,
  paymentThrough,
  totalAmount,
  disbursedAmount,
  interestAmount,
  includeInterest,
  includeTotalAmount,
  openingBalance,
  openingBalanceType,
  installmentCount,
  frequency,
  startDate,
  chequeRows,
  scheduleRows = [],
  selectedCompanies,
  companyPcts,
  companyManualAmounts,
  splitMode = 'PERCENT',
}) => {
  const borrowerName = targetCustomer?.name || customerSearch || '—';
  const effectiveCode = loanCode?.trim() || targetCustomer?.codeNo?.trim() || '';

  const emiSummary = useMemo(() => {
    const amounts = scheduleRows.map((r) => Number(r.amountDue) || 0).filter((v) => v > 0);
    if (amounts.length === 0) {
      const equal = Math.round(totalAmount / (installmentCount || 1));
      return `₹${equal.toLocaleString('en-IN')} / EMI`;
    }
    const minAmt = Math.min(...amounts);
    const maxAmt = Math.max(...amounts);
    if (minAmt === maxAmt) {
      return `₹${minAmt.toLocaleString('en-IN')} / EMI`;
    }
    return `₹${minAmt.toLocaleString('en-IN')} – ₹${maxAmt.toLocaleString('en-IN')}`;
  }, [scheduleRows, totalAmount, installmentCount]);

  const paymentSummary = useMemo(() => {
    const modes = Array.from(
      new Set(
        scheduleRows
          .map((r) => (r.paymentThrough || paymentThrough || '').trim().replace(/_/g, ' '))
          .filter(Boolean)
      )
    );
    if (modes.length === 0) {
      return (paymentThrough || '').trim().replace(/_/g, ' ') || 'Standard';
    }
    return modes.join(', ');
  }, [scheduleRows, paymentThrough]);

  const scheduledTotal = useMemo(
    () => scheduleRows.reduce((sum, r) => sum + (Number(r.amountDue) || 0), 0),
    [scheduleRows]
  );

  const companyAllocations = useMemo(() => {
    const exactTargets = computeTargetCompanyAmounts(
      selectedCompanies,
      splitMode,
      companyPcts,
      companyManualAmounts,
      totalAmount
    );
    return selectedCompanies.map((c) => {
      const pct =
        companyPcts[c.id] ??
        (totalAmount > 0 ? ((companyManualAmounts[c.id] || 0) / totalAmount) * 100 : 0);
      const amt = exactTargets[c.id] ?? 0;
      return {
        company: c,
        pct,
        amt,
      };
    });
  }, [selectedCompanies, splitMode, companyPcts, companyManualAmounts, totalAmount]);

  const totalCompanyAllocated = useMemo(
    () => companyAllocations.reduce((sum, row) => sum + row.amt, 0),
    [companyAllocations]
  );

  const totalPctAllocated = useMemo(
    () => companyAllocations.reduce((sum, row) => sum + row.pct, 0),
    [companyAllocations]
  );

  const scheduleMinWidth = Math.max(500, 350 + selectedCompanies.length * 112);

  return (
    <div className="space-y-2.5">
      {/* Hero Summary Card */}
      <div className={`${styles.nlCardHighlight} rounded-xl p-3 sm:p-4 shadow-sm space-y-3`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className={`${styles.nlCodeBadge} w-9 h-9 rounded-xl flex items-center justify-center shrink-0`}>
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`${styles.nlTextStrong} font-serif text-sm sm:text-base font-bold truncate`}>
                  {borrowerName}
                </span>
                {effectiveCode && (
                  <span className={`${styles.nlCodeBadge} text-[10px] font-mono font-bold px-2 py-0.5 rounded`}>
                    {effectiveCode}
                  </span>
                )}
              </div>
              <div className={`${styles.nlMuted} flex flex-wrap items-center gap-2 text-[11px] mt-0.5`}>
                {targetCustomer?.place && <span>{targetCustomer.place}</span>}
                {targetCustomer?.place && <span>•</span>}
                <span className={`${styles.nlEmeraldText} inline-flex items-center gap-1 font-mono font-semibold`}>
                  <CheckCircle2 className="w-3 h-3" /> Verified & Balanced
                </span>
              </div>
            </div>
          </div>

          <div className="text-left sm:text-right ml-auto">
            <span className={`${styles.nlMuted} block text-[10px] font-mono uppercase tracking-wider font-bold`}>
              {includeTotalAmount ? 'Total Loan Capital' : 'Opening Balance Only'}
            </span>
            {includeTotalAmount ? (
              <>
                <MoneyDisplay
                  amount={totalAmount}
                  size="md"
                  amountClassName={`${styles.nlHeading} font-mono font-extrabold text-lg sm:text-xl leading-tight block`}
                />
                <span
                  className={`${styles.nlGoldText} text-[10px] font-sans block truncate max-w-[240px]`}
                  title={numberToIndianWords(totalAmount)}
                >
                  {numberToIndianWords(totalAmount)}
                </span>
              </>
            ) : (
              <span className={`${styles.nlHeading} font-mono font-extrabold text-base`}>
                {openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'} ₹{openingBalance.toLocaleString('en-IN')}
              </span>
            )}
          </div>
        </div>

        {/* 4 Key Term KPI Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
          <div className={`${styles.nlKpiTile} rounded-lg p-2.5`}>
            <span className={`${styles.nlMuted} flex items-center gap-1 text-[10px] font-mono uppercase font-bold`}>
              <Layers className="w-3 h-3 text-[#C5A059]" /> Repayment
            </span>
            <div className={`${styles.nlTextStrong} font-mono font-bold text-xs mt-1`}>
              {installmentCount} × {frequency}
            </div>
            <div className={`${styles.nlMuted} text-[10px] font-mono mt-0.5 truncate`}>{emiSummary}</div>
          </div>

          <div className={`${styles.nlKpiTile} rounded-lg p-2.5`}>
            <span className={`${styles.nlMuted} flex items-center gap-1 text-[10px] font-mono uppercase font-bold`}>
              <CalendarDays className="w-3 h-3 text-[#C5A059]" /> First Due
            </span>
            <div className={`${styles.nlTextStrong} font-mono font-bold text-xs mt-1`}>
              {formatDisplayDate(startDate) || startDate}
            </div>
            <div className={`${styles.nlMuted} text-[10px] font-mono mt-0.5`}>
              {scheduleRows.length > 0 && scheduleRows[scheduleRows.length - 1]?.dueDate
                ? `Ends ${formatDisplayDate(scheduleRows[scheduleRows.length - 1].dueDate)}`
                : 'Schedule ready'}
            </div>
          </div>

          <div className={`${styles.nlKpiTile} rounded-lg p-2.5`}>
            <span className={`${styles.nlMuted} flex items-center gap-1 text-[10px] font-mono uppercase font-bold`}>
              <CreditCard className="w-3 h-3 text-[#C5A059]" /> Mode
            </span>
            <div className={`${styles.nlTextStrong} font-mono font-bold text-xs mt-1 truncate`} title={paymentSummary}>
              {paymentSummary}
            </div>
            <div className={`${styles.nlMuted} text-[10px] font-mono mt-0.5`}>
              {chequeRows.length > 0 ? `${chequeRows.length} cheque(s) entered` : 'Per EMI plan'}
            </div>
          </div>

          <div className={`${styles.nlKpiTile} rounded-lg p-2.5`}>
            <span className={`${styles.nlMuted} flex items-center gap-1 text-[10px] font-mono uppercase font-bold`}>
              <Wallet className="w-3 h-3 text-[#C5A059]" /> Disbursement
            </span>
            <div className={`${styles.nlTextStrong} font-mono font-bold text-xs mt-1`}>
              Net ₹{disbursedAmount.toLocaleString('en-IN')}
            </div>
            <div className={`text-[10px] font-mono mt-0.5 ${includeInterest && interestAmount > 0 ? styles.nlGoldText : styles.nlMuted}`}>
              {includeInterest && interestAmount > 0
                ? `Int. ₹${interestAmount.toLocaleString('en-IN')}`
                : openingBalance > 0
                ? `Op. ${openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'} ₹${openingBalance.toLocaleString('en-IN')}`
                : 'No upfront interest'}
            </div>
          </div>
        </div>
      </div>

      {/* Funding Distribution Table */}
      <div className={`${styles.nlCard} rounded-xl p-2.5 sm:p-3 space-y-2 shadow-sm`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-1.5`}>
            <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>Funding Distribution</span>
          </span>
          <span className={`${styles.nlCodeBadge} text-[10px] px-2 py-0.5 rounded font-bold tabular-nums`}>
            {selectedCompanies.length} {selectedCompanies.length === 1 ? 'Company' : 'Companies'}
          </span>
        </div>

        <div className={`${styles.nlTableWrap} rounded-lg overflow-x-auto`}>
          <table className="w-full min-w-[470px] table-fixed text-left border-collapse text-xs font-sans tabular-nums">
            <thead>
              <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} text-[11px] font-bold uppercase tracking-wide`}>
                <th className="px-2.5 py-2">Company</th>
                <th className="px-2 py-2 w-[80px] text-center">Group</th>
                <th className="px-2.5 py-2 w-[156px]">Share (%)</th>
                <th className={`${styles.nlHeading} px-2.5 py-2 w-[124px] text-right font-bold`}>Funded (₹)</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${styles.nlTableDivider}`}>
              {companyAllocations.map(({ company, pct, amt }) => (
                <tr key={company.id} className={`hover:bg-[#C5A059]/6 divide-x ${styles.nlTableDivider} transition-colors`}>
                  <td className="px-2.5 py-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={`${styles.nlTextStrong} font-semibold text-xs truncate`}>
                        {company.name}
                      </span>
                      <span className={`${styles.nlCodeBadge} text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0`}>
                        {company.shortCode}
                      </span>
                    </div>
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        company.isOutsideParty ? styles.nlGroupBadgeOutside : styles.nlGroupBadgeAsr
                      }`}
                    >
                      {company.isOutsideParty ? 'Outside' : 'ASR'}
                    </span>
                  </td>
                  <td className="px-2.5 py-1.5">
                    <div className="flex items-center gap-2">
                      <div className={`${styles.nlProgressTrack} flex-1 h-2 rounded-full overflow-hidden`}>
                        <div
                          className={`${styles.nlProgressFill} h-full rounded-full transition-all`}
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      </div>
                      <span className={`${styles.nlGoldText} text-xs font-bold tabular-nums w-[42px] text-right`}>
                        {pct.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                  <td className={`${styles.nlHeading} px-2.5 py-1.5 text-right font-bold tabular-nums`}>
                    ₹{amt.toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className={`${styles.nlTableFoot} text-xs font-bold tabular-nums`}>
              <tr className={`divide-x ${styles.nlTableDivider}`}>
                <td colSpan={2} className={`${styles.nlHeading} px-2.5 py-2 text-left font-bold tracking-wide`}>
                  TOTAL CONTRIBUTION
                </td>
                <td className={`${styles.nlGoldText} px-2.5 py-2 text-right font-bold tabular-nums`}>
                  {totalPctAllocated.toFixed(1)}%
                </td>
                <td className={`${styles.nlHeading} px-2.5 py-2 text-right font-bold tabular-nums`}>
                  ₹{totalCompanyAllocated.toLocaleString('en-IN')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* EMI Schedule Breakdown Table with Dedicated Company Split Columns */}
      {scheduleRows.length > 0 && (
        <div className={`${styles.nlCard} rounded-xl p-2.5 sm:p-3 space-y-2 shadow-sm`}>
          <div className="flex items-center justify-between gap-2">
            <span className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-1.5`}>
              <CalendarDays className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>Installment & Company Split Schedule</span>
            </span>
            <span className={`${styles.nlStatusOk} text-[11px] px-2.5 py-0.5 rounded-md border font-bold tabular-nums`}>
              {scheduleRows.length} {scheduleRows.length === 1 ? 'EMI' : 'EMIs'} · ₹{scheduledTotal.toLocaleString('en-IN')}
            </span>
          </div>

          <div className={`${styles.nlTableWrap} rounded-lg overflow-x-auto max-h-[220px] overflow-y-auto`}>
            <table
              style={{ minWidth: `${scheduleMinWidth}px` }}
              className="w-full table-fixed text-left border-collapse text-xs font-sans tabular-nums"
            >
              <thead>
                <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} text-[11px] font-bold uppercase tracking-wide sticky top-0 z-10`}>
                  <th className="px-2 py-2 w-[40px] text-center">#</th>
                  <th className="px-2.5 py-2 w-[112px]">Due Date</th>
                  <th className="px-2.5 py-2 w-[116px]">Mode / Chq</th>
                  {companyAllocations.map(({ company, pct }) => (
                    <th key={company.id} className="px-2.5 py-1.5 text-right align-bottom">
                      <div className={`${styles.nlTextStrong} text-[11px] font-bold leading-tight truncate normal-case`} title={company.name}>
                        {company.name}
                      </div>
                      <div className={`text-[10px] font-bold mt-0.5 ${company.isOutsideParty ? styles.nlPurpleText : styles.nlEmeraldText}`}>
                        {company.shortCode} · {pct.toFixed(1)}%
                      </div>
                    </th>
                  ))}
                  <th className={`${styles.nlHeading} px-2.5 py-2 w-[112px] text-right font-bold`}>EMI (₹)</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${styles.nlTableDivider}`}>
                {scheduleRows.map((row) => {
                  const rowMode = (row.paymentThrough || paymentThrough || '').trim().replace(/_/g, ' ') || '—';
                  const rowChq = row.chqNo?.trim();
                  return (
                    <tr key={row.seqNo} className={`hover:bg-[#C5A059]/6 divide-x ${styles.nlTableDivider} transition-colors`}>
                      <td className={`${styles.nlMuted} px-2 py-1.5 text-center font-semibold`}>{row.seqNo}</td>
                      <td className={`${styles.nlTextStrong} px-2.5 py-1.5 whitespace-nowrap font-medium`}>
                        {formatDisplayDate(row.dueDate) || row.dueDate}
                      </td>
                      <td className="px-2.5 py-1.5 truncate">
                        <span className={`${styles.nlText} text-xs font-semibold`}>{rowMode}</span>
                        {rowChq && (
                          <span className={`${styles.nlGoldText} ml-1 text-[11px] font-medium`}>#{rowChq}</span>
                        )}
                      </td>
                      {companyAllocations.map(({ company }) => (
                        <td key={company.id} className={`${styles.nlText} px-2.5 py-1.5 text-right font-medium tabular-nums`}>
                          ₹{(Number(row.companySplits[company.shortCode]) || 0).toLocaleString('en-IN')}
                        </td>
                      ))}
                      <td className={`${styles.nlHeading} px-2.5 py-1.5 text-right font-bold tabular-nums`}>
                        ₹{row.amountDue.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className={`${styles.nlTableFoot} text-xs font-bold tabular-nums`}>
                <tr className={`divide-x ${styles.nlTableDivider}`}>
                  <td colSpan={3} className={`${styles.nlHeading} px-2.5 py-2 text-left font-bold tracking-wide whitespace-nowrap`}>
                    TOTAL · {scheduleRows.length} {scheduleRows.length === 1 ? 'EMI' : 'EMIs'}
                  </td>
                  {companyAllocations.map(({ company }) => {
                    const compSum = scheduleRows.reduce(
                      (sum, r) => sum + (Number(r.companySplits[company.shortCode]) || 0),
                      0
                    );
                    return (
                      <td key={company.id} className={`${styles.nlGoldText} px-2.5 py-2 text-right font-bold tabular-nums`}>
                        ₹{compSum.toLocaleString('en-IN')}
                      </td>
                    );
                  })}
                  <td className={`${styles.nlHeading} px-2.5 py-2 text-right font-bold tabular-nums`}>
                    ₹{scheduledTotal.toLocaleString('en-IN')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
