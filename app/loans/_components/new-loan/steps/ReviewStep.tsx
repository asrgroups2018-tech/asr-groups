'use client';

import React from 'react';
import { CheckCircle2, Building2 } from 'lucide-react';
import { Customer, Company, RepaymentFrequency } from '@/lib/types';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { numberToIndianWords } from '@/lib/utils/numberToWords';
import { LoanChequeRow } from './ChequesStep';
import styles from '../NewLoanModal.module.css';

interface ReviewStepProps {
  targetCustomer: Customer | undefined;
  customerSearch: string;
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
  selectedCompanies: Company[];
  companyPcts: Record<string, number>;
  companyManualAmounts: Record<string, number>;
}

export const ReviewStep: React.FC<ReviewStepProps> = ({
  targetCustomer,
  customerSearch,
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
  selectedCompanies,
  companyPcts,
  companyManualAmounts,
}) => {
  return (
    <div className="space-y-6">
      <div className={`${styles.nlCard} p-5 rounded-xl space-y-4 shadow-sm`}>
        <h3 className={`${styles.nlHeading} text-sm font-bold flex items-center gap-2 font-serif`}>
          <CheckCircle2 className="w-4 h-4 text-emerald-500" /> Loan Verification & Review
        </h3>

        {/* Core Summary Grid (Clean Balanced 3x2 Desktop / 2x3 Mobile) */}
        <div className={`${styles.nlCardAlt} grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 rounded-xl text-xs font-mono`}>
          <div>
            <span className={`${styles.nlMuted} block text-[10px] uppercase tracking-wider font-bold`}>Borrower Client</span>
            <span className={`${styles.nlTextStrong} font-bold text-sm`}>{targetCustomer?.name || customerSearch}</span>
            <span className={`${styles.nlMuted} text-[10px] block font-sans`}>{targetCustomer?.place || 'CHENNAI'}</span>
          </div>
          <div>
            <span className={`${styles.nlMuted} block text-[10px] uppercase tracking-wider font-bold`}>Total Capital</span>
            {includeTotalAmount ? (
              <>
                <MoneyDisplay
                  amount={totalAmount}
                  size="sm"
                  amountClassName={`${styles.nlHeading} font-bold block text-sm`}
                />
                <span className={`${styles.nlGoldText} text-[10px] font-sans block truncate`} title={numberToIndianWords(totalAmount)}>
                  {numberToIndianWords(totalAmount)}
                </span>
              </>
            ) : (
              <span className={`${styles.nlMuted} font-bold text-sm`}>Not applied</span>
            )}
          </div>
          <div>
            <span className={`${styles.nlMuted} block text-[10px] uppercase tracking-wider font-bold`}>Installments</span>
            <span className={`${styles.nlTextStrong} font-bold text-sm`}>
              {installmentCount} × {frequency}
            </span>
            <span className={`${styles.nlMuted} text-[10px] font-sans block`}>
              ₹{Math.round(totalAmount / (installmentCount || 1)).toLocaleString('en-IN')} / EMI
            </span>
          </div>
          <div>
            <span className={`${styles.nlMuted} block text-[10px] uppercase tracking-wider font-bold`}>First Due Date</span>
            <span className={`${styles.nlTextStrong} font-bold text-sm`}>{startDate}</span>
          </div>
          <div>
            <span className={`${styles.nlMuted} block text-[10px] uppercase tracking-wider font-bold`}>Upfront Interest</span>
            <span className={`font-bold text-sm ${includeInterest && interestAmount > 0 ? styles.nlGoldText : styles.nlMuted}`}>
              {includeInterest ? `₹${interestAmount.toLocaleString('en-IN')}` : 'Not applied'}
            </span>
            <span className={`${styles.nlMuted} text-[10px] font-sans block`}>
              Net paid ₹{disbursedAmount.toLocaleString('en-IN')}
            </span>
          </div>
          <div>
            <span className={`${styles.nlMuted} block text-[10px] uppercase tracking-wider font-bold`}>Opening Balance</span>
            {openingBalance > 0 ? (
              <span className={`font-bold text-sm ${openingBalanceType === 'CREDIT' ? styles.nlEmeraldText : styles.nlHeading}`}>
                {openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'} ₹{openingBalance.toLocaleString('en-IN')}
              </span>
            ) : (
              <span className={`${styles.nlMuted} font-bold text-sm`}>—</span>
            )}
          </div>
        </div>

        {chequeRows.length > 0 && (
          <div className="space-y-2">
            <h4 className={`${styles.nlText} text-xs font-bold uppercase tracking-wide`}>
              Cheques ({chequeRows.length})
            </h4>
            <div className={`${styles.nlTableWrap} overflow-x-auto rounded-lg`}>
              <table className="w-full min-w-[440px] text-left text-xs">
                <thead className={styles.nlTableHead}>
                  <tr>
                    <th className="px-3 py-2">EMI</th>
                    <th className="px-3 py-2">Cheque No.</th>
                    <th className="px-3 py-2">Deposit Date</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${styles.nlTableDivider}`}>
                  {chequeRows.map((row) => (
                    <tr key={row.id}>
                      <td className="px-3 py-2">
                        {row.scheduleSeqNo === null ? 'Not linked' : `EMI ${row.scheduleSeqNo}`}
                      </td>
                      <td className="px-3 py-2 font-mono">{row.chequeNumber.trim()}</td>
                      <td className="px-3 py-2">{row.depositDate}</td>
                      <td className="px-3 py-2 text-right font-semibold">₹{row.amount.toLocaleString('en-IN')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Company Funding Summary */}
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center justify-between">
            <span className={`${styles.nlText} text-xs font-bold font-mono uppercase tracking-wider flex items-center gap-1.5`}>
              <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
              Funding Distribution ({selectedCompanies.length} Participating Companies)
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {selectedCompanies.map((c) => {
              const pct =
                companyPcts[c.id] ||
                (totalAmount > 0 ? ((companyManualAmounts[c.id] || 0) / totalAmount) * 100 : 0);
              const amt = Math.round((totalAmount * pct) / 100);
              return (
                <div key={c.id} className={`${styles.nlCardAlt} p-3 rounded-xl font-mono text-xs space-y-1 shadow-2xs`}>
                  <div className="flex items-center justify-between gap-1">
                    <span className={`${styles.nlTextStrong} font-bold text-xs truncate`}>{c.name}</span>
                    <span className={`${styles.nlGoldText} font-bold shrink-0`}>{pct.toFixed(1)}%</span>
                  </div>
                  <div className={`text-[10px] font-mono ${c.isOutsideParty ? styles.nlPurpleText : styles.nlEmeraldText}`}>
                    Code: {c.shortCode} • {c.isOutsideParty ? 'Outside Party' : 'ASR GROUP Internal'}
                  </div>
                  <div className={`${styles.nlDivider} pt-1.5`}>
                    <MoneyDisplay
                      amount={amt}
                      size="sm"
                      amountClassName={`${styles.nlHeading} block text-xs font-bold`}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
