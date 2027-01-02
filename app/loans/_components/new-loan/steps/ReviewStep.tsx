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
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';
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

  const effectiveInterest = includeInterest && interestAmount > 0 ? interestAmount : 0;
  const effectivePrincipal = includeTotalAmount
    ? disbursedAmount > 0
      ? disbursedAmount
      : Math.max(0, totalAmount - effectiveInterest)
    : 0;

  const interestBreakdown = useMemo(
    () =>
      computeLoanInterestSplit({
        totalAmount: includeTotalAmount ? totalAmount : totalCompanyAllocated,
        disbursedAmount: effectivePrincipal,
        interestAmount: effectiveInterest,
        splits: companyAllocations.map(({ company, pct, amt }) => ({
          companyId: company.id,
          companyCode: company.shortCode,
          companyName: company.name,
          isOutsideParty: company.isOutsideParty,
          splitPercent: pct,
          splitAmount: amt,
        })),
        companies: selectedCompanies,
      }),
    [
      includeTotalAmount,
      totalAmount,
      totalCompanyAllocated,
      effectivePrincipal,
      effectiveInterest,
      companyAllocations,
      selectedCompanies,
    ]
  );

  const hasUpfrontInterest = interestBreakdown.totalInterest > 0;
  const asrInterestPct = hasUpfrontInterest
    ? (interestBreakdown.asrInterest / interestBreakdown.totalInterest) * 100
    : 0;
  const outsideInterestPct = hasUpfrontInterest
    ? (interestBreakdown.outsideInterest / interestBreakdown.totalInterest) * 100
    : 0;
  const interestCapitalPct =
    interestBreakdown.totalFunded > 0
      ? (interestBreakdown.totalInterest / interestBreakdown.totalFunded) * 100
      : 0;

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

        {/* 4 Key Term KPI Tiles (Compact, Top-Aligned, No Vertical Gap) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-0.5 font-sans">
          <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 space-y-1`}>
            <span className={`${styles.nlMuted} flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide`}>
              <Layers className="w-3.5 h-3.5 text-[#C5A059] shrink-0" /> Repayment Plan
            </span>
            <div className={`${styles.nlTextStrong} font-serif font-bold text-sm leading-tight`}>
              {installmentCount} × {frequency}
            </div>
            <div className={`${styles.nlMuted} text-[11px] font-medium tabular-nums`}>
              {emiSummary}
            </div>
          </div>

          <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 space-y-1`}>
            <span className={`${styles.nlMuted} flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide`}>
              <CalendarDays className="w-3.5 h-3.5 text-[#C5A059] shrink-0" /> Schedule Window
            </span>
            <div className={`${styles.nlTextStrong} font-serif font-bold text-sm leading-tight`}>
              {formatDisplayDate(startDate) || startDate}
            </div>
            <div className={`${styles.nlMuted} text-[11px] font-medium`}>
              {scheduleRows.length > 0 && scheduleRows[scheduleRows.length - 1]?.dueDate
                ? `Ends ${formatDisplayDate(scheduleRows[scheduleRows.length - 1].dueDate)}`
                : 'Schedule ready'}
            </div>
          </div>

          <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 space-y-1`}>
            <span className={`${styles.nlMuted} flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide`}>
              <CreditCard className="w-3.5 h-3.5 text-[#C5A059] shrink-0" /> Payment Mode
            </span>
            <div className={`${styles.nlTextStrong} font-serif font-bold text-sm leading-tight`}>
              {paymentSummary}
            </div>
            <div className={`${styles.nlMuted} text-[11px] font-medium`}>
              {chequeRows.length > 0 ? `${chequeRows.length} cheque leaves mapped` : 'Per EMI schedule'}
            </div>
          </div>

          <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 space-y-1`}>
            <div className="flex items-center justify-between gap-1.5">
              <span className={`${styles.nlMuted} flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide`}>
                <Wallet className="w-3.5 h-3.5 text-[#C5A059] shrink-0" /> Disbursement
              </span>
              {hasUpfrontInterest && (
                <span className={`${styles.nlCodeBadge} text-[9.5px] font-bold px-1.5 py-0.5 rounded tabular-nums`}>
                  {interestCapitalPct.toFixed(1)}% Int.
                </span>
              )}
            </div>
            <div className={`${styles.nlTextStrong} font-serif font-bold text-sm leading-tight tabular-nums`}>
              Net ₹{effectivePrincipal.toLocaleString('en-IN')}
            </div>
            {hasUpfrontInterest ? (
              <div className="text-[11px] leading-snug tabular-nums">
                <span className={`${styles.nlGoldText} font-semibold block`}>
                  Interest: ₹{interestBreakdown.totalInterest.toLocaleString('en-IN')}
                </span>
                <span className="flex flex-wrap items-center gap-x-2 text-[10.5px] font-semibold mt-0.5">
                  {interestBreakdown.ownershipKind === 'MIXED' ? (
                    <>
                      <span className={styles.nlEmeraldText}>
                        ASR: ₹{interestBreakdown.asrInterest.toLocaleString('en-IN')} ({asrInterestPct.toFixed(0)}%)
                      </span>
                      <span className={styles.nlPurpleText}>
                        Outside: ₹{interestBreakdown.outsideInterest.toLocaleString('en-IN')} ({outsideInterestPct.toFixed(0)}%)
                      </span>
                    </>
                  ) : interestBreakdown.ownershipKind === 'OUTSIDE' ? (
                    <span className={styles.nlPurpleText}>Outside Party (100%)</span>
                  ) : (
                    <span className={styles.nlEmeraldText}>ASR Internal (100%)</span>
                  )}
                </span>
              </div>
            ) : (
              <div className={`text-[11px] font-medium ${styles.nlMuted}`}>
                {openingBalance > 0
                  ? `Opening ${openingBalanceType === 'CREDIT' ? 'Credit' : 'Debit'}: ₹${openingBalance.toLocaleString('en-IN')}`
                  : 'No upfront interest deducted'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Funding Distribution Table */}
      <div className={`${styles.nlCard} rounded-xl p-2.5 sm:p-3 space-y-2 shadow-sm`}>
        <div className="flex items-center justify-between gap-2">
          <span className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-1.5`}>
            <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
            <span>
              {hasUpfrontInterest ? 'Funding & Interest Distribution' : 'Funding Distribution'}
            </span>
          </span>
          <span className={`${styles.nlCodeBadge} text-[10px] px-2 py-0.5 rounded font-bold tabular-nums`}>
            {selectedCompanies.length} {selectedCompanies.length === 1 ? 'Company' : 'Companies'}
          </span>
        </div>

        <div className={`${styles.nlTableWrap} rounded-lg overflow-x-auto`}>
          <table
            className={`w-full ${
              hasUpfrontInterest ? 'min-w-[600px]' : 'min-w-[470px]'
            } table-fixed text-left border-collapse text-xs font-sans tabular-nums`}
          >
            <thead>
              <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} text-[11px] font-bold uppercase tracking-wide`}>
                <th className="px-2.5 py-2">Company</th>
                <th className="px-2 py-2 w-[78px] text-center">Group</th>
                <th className="px-2.5 py-2 w-[140px]">Share (%)</th>
                {hasUpfrontInterest && (
                  <>
                    <th className="px-2.5 py-2 w-[108px] text-right">Principal (₹)</th>
                    <th className={`${styles.nlGoldText} px-2.5 py-2 w-[106px] text-right font-bold`}>Interest (₹)</th>
                  </>
                )}
                <th className={`${styles.nlHeading} px-2.5 py-2 w-[114px] text-right font-bold`}>Funded (₹)</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${styles.nlTableDivider}`}>
              {companyAllocations.map(({ company, pct, amt }) => {
                const bRow = interestBreakdown.companyBreakdown.find((b) => b.companyId === company.id);
                const principalShare = bRow?.principalAmount ?? amt;
                const interestShare = bRow?.interestAmount ?? 0;
                return (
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
                    {hasUpfrontInterest && (
                      <>
                        <td className={`${styles.nlText} px-2.5 py-1.5 text-right font-medium tabular-nums`}>
                          ₹{principalShare.toLocaleString('en-IN')}
                        </td>
                        <td
                          className={`px-2.5 py-1.5 text-right font-bold tabular-nums ${
                            company.isOutsideParty ? styles.nlPurpleText : styles.nlEmeraldText
                          }`}
                        >
                          ₹{interestShare.toLocaleString('en-IN')}
                        </td>
                      </>
                    )}
                    <td className={`${styles.nlHeading} px-2.5 py-1.5 text-right font-bold tabular-nums`}>
                      ₹{amt.toLocaleString('en-IN')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className={`${styles.nlTableFoot} text-xs font-bold tabular-nums`}>
              <tr className={`divide-x ${styles.nlTableDivider}`}>
                <td colSpan={2} className={`${styles.nlHeading} px-2.5 py-2 text-left font-bold tracking-wide`}>
                  TOTAL CONTRIBUTION
                </td>
                <td className={`${styles.nlGoldText} px-2.5 py-2 text-right font-bold tabular-nums`}>
                  {totalPctAllocated.toFixed(1)}%
                </td>
                {hasUpfrontInterest && (
                  <>
                    <td className={`${styles.nlTextStrong} px-2.5 py-2 text-right font-bold tabular-nums`}>
                      ₹{interestBreakdown.totalPrincipal.toLocaleString('en-IN')}
                    </td>
                    <td className={`${styles.nlGoldText} px-2.5 py-2 text-right font-bold tabular-nums`}>
                      ₹{interestBreakdown.totalInterest.toLocaleString('en-IN')}
                    </td>
                  </>
                )}
                <td className={`${styles.nlHeading} px-2.5 py-2 text-right font-bold tabular-nums`}>
                  ₹{totalCompanyAllocated.toLocaleString('en-IN')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {hasUpfrontInterest && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-sans">
            <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 flex items-center justify-between gap-2`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`${styles.nlGroupBadgeAsr} rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0`}>
                  ASR Interest
                </span>
                <span className={`${styles.nlEmeraldText} text-[11px] font-bold tabular-nums`}>
                  {asrInterestPct.toFixed(1)}%
                </span>
              </div>
              <span className={`${styles.nlEmeraldText} font-bold text-xs tabular-nums`}>
                ₹{interestBreakdown.asrInterest.toLocaleString('en-IN')}
              </span>
            </div>
            <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 flex items-center justify-between gap-2`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`${styles.nlGroupBadgeOutside} rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0`}>
                  Outside Interest
                </span>
                <span className={`${styles.nlPurpleText} text-[11px] font-bold tabular-nums`}>
                  {outsideInterestPct.toFixed(1)}%
                </span>
              </div>
              <span className={`${styles.nlPurpleText} font-bold text-xs tabular-nums`}>
                ₹{interestBreakdown.outsideInterest.toLocaleString('en-IN')}
              </span>
            </div>
            <div className={`${styles.nlKpiTile} rounded-xl px-3 py-2 flex items-center justify-between gap-2`}>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className={`${styles.nlMuted} text-[10.5px] uppercase font-bold tracking-wide shrink-0`}>
                  Total Interest
                </span>
                <span className={`${styles.nlCodeBadge} rounded px-1.5 py-0.5 text-[10px] font-bold tabular-nums`}>
                  {interestCapitalPct.toFixed(1)}%
                </span>
              </div>
              <span className={`${styles.nlGoldText} font-bold text-xs tabular-nums`}>
                ₹{interestBreakdown.totalInterest.toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        )}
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
