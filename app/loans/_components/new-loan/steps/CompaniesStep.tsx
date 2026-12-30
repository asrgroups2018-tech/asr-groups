'use client';

import React, { useMemo } from 'react';
import { Building2, Check } from 'lucide-react';
import { Company } from '@/lib/types';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { DraftNumberInput } from '@/components/ui/DraftNumberInput';
import { computeTargetCompanyAmounts } from '../splitMath';
import styles from '../NewLoanModal.module.css';

interface CompaniesStepProps {
  companies: Company[];
  selectedCompanyIds: string[];
  setSelectedCompanyIds: (ids: string[]) => void;
  selectedCompanies: Company[];
  splitMode: 'PERCENT' | 'MANUAL';
  setSplitMode: (mode: 'PERCENT' | 'MANUAL') => void;
  companyPcts: Record<string, number>;
  setCompanyPcts: (pcts: Record<string, number>) => void;
  companyManualAmounts: Record<string, number>;
  setCompanyManualAmounts: (amounts: Record<string, number>) => void;
  totalAmount: number;
  isStep3Valid: boolean;
  splitTotalPercent: number;
  splitTotalManualAmount: number;
}

export const CompaniesStep: React.FC<CompaniesStepProps> = ({
  companies,
  selectedCompanyIds,
  setSelectedCompanyIds,
  selectedCompanies,
  splitMode,
  setSplitMode,
  companyPcts,
  setCompanyPcts,
  companyManualAmounts,
  setCompanyManualAmounts,
  totalAmount,
  isStep3Valid,
  splitTotalPercent,
  splitTotalManualAmount,
}) => {
  // Exclude Infinity Enterprises (INE) and Innovative Solutions (INS) and any inactive companies from creation form
  const activeCompanies = useMemo(() => {
    return companies.filter(
      (c) =>
        c.isActive !== false &&
        !['INE', 'INS'].includes(c.shortCode.toUpperCase()) &&
        !c.name.toUpperCase().includes('INFINITY ENTERPRISES') &&
        !c.name.toUpperCase().includes('INNOVATIVE SOLUTIONS')
    );
  }, [companies]);

  // ASR Internal (PASS, KARS, IG, MARS, TG, GS, ALA, ASR)
  const asrCompanies = useMemo(() => activeCompanies.filter((c) => !c.isOutsideParty), [activeCompanies]);
  // Outside Parties (MM, FIN, CS, MC, TATVA, BHAVANA, TA (SS))
  const outsideCompanies = useMemo(() => activeCompanies.filter((c) => c.isOutsideParty), [activeCompanies]);

  const autoDistributePercent = (ids: string[]) => {
    if (ids.length === 0) return;
    const basePct = Number((100 / ids.length).toFixed(1));
    const newPcts: Record<string, number> = {};
    let allocated = 0;
    ids.forEach((id, idx) => {
      if (idx === ids.length - 1) {
        newPcts[id] = Number((100 - allocated).toFixed(1));
      } else {
        newPcts[id] = basePct;
        allocated += basePct;
      }
    });
    setCompanyPcts(newPcts);

    // Also distribute manual amount
    const equalAmt = Math.round(totalAmount / ids.length);
    const newAmts: Record<string, number> = {};
    let allocAmt = 0;
    ids.forEach((id, idx) => {
      if (idx === ids.length - 1) {
        newAmts[id] = totalAmount - allocAmt;
      } else {
        newAmts[id] = equalAmt;
        allocAmt += equalAmt;
      }
    });
    setCompanyManualAmounts(newAmts);
  };

  const handleToggleCompany = (companyId: string) => {
    let nextIds: string[];
    if (selectedCompanyIds.includes(companyId)) {
      nextIds = selectedCompanyIds.filter((id) => id !== companyId);
      const nextPcts = { ...companyPcts };
      delete nextPcts[companyId];
      setCompanyPcts(nextPcts);

      const nextAmts = { ...companyManualAmounts };
      delete nextAmts[companyId];
      setCompanyManualAmounts(nextAmts);
    } else {
      nextIds = [...selectedCompanyIds, companyId];
    }
    setSelectedCompanyIds(nextIds);
    autoDistributePercent(nextIds);
  };

  // Handle entering percentage for a company row
  const handlePctChange = (companyId: string, val: number) => {
    const nextPcts = { ...companyPcts, [companyId]: val };
    setCompanyPcts(nextPcts);
    const nextAmt = Math.round((totalAmount * val) / 100);
    setCompanyManualAmounts({ ...companyManualAmounts, [companyId]: nextAmt });
  };

  // Handle entering exact amount for a company row
  const handleAmountChange = (companyId: string, val: number) => {
    const nextAmts = { ...companyManualAmounts, [companyId]: val };
    setCompanyManualAmounts(nextAmts);
    const nextPct = totalAmount > 0 ? Number(((val / totalAmount) * 100).toFixed(1)) : 0;
    setCompanyPcts({ ...companyPcts, [companyId]: nextPct });
  };

  const targetCompanyAmounts = useMemo(
    () =>
      computeTargetCompanyAmounts(
        selectedCompanies,
        splitMode,
        companyPcts,
        companyManualAmounts,
        totalAmount
      ),
    [selectedCompanies, splitMode, companyPcts, companyManualAmounts, totalAmount]
  );

  const computedTotalAllocated = useMemo(() => {
    if (splitMode === 'MANUAL') return splitTotalManualAmount;
    return selectedCompanies.reduce(
      (sum, company) => sum + (targetCompanyAmounts[company.id] || 0),
      0
    );
  }, [splitMode, splitTotalManualAmount, selectedCompanies, targetCompanyAmounts]);

  const companyGroups = useMemo(
    () => [
      {
        key: 'ASR',
        label: `ASR Internal Group (${asrCompanies.length})`,
        dotClass: 'bg-emerald-500',
        textClass: styles.nlEmeraldText,
        items: asrCompanies,
      },
      {
        key: 'OUTSIDE',
        label: `Outside Parties (${outsideCompanies.length})`,
        dotClass: 'bg-purple-500',
        textClass: styles.nlPurpleText,
        items: outsideCompanies,
      },
    ].filter((g) => g.items.length > 0),
    [asrCompanies, outsideCompanies]
  );

  const handleBalanceRemaining = (companyId: string) => {
    if (splitMode === 'PERCENT') {
      const others = selectedCompanyIds
        .filter((id) => id !== companyId)
        .reduce((sum, id) => sum + (companyPcts[id] || 0), 0);
      const nextVal = Math.max(0, Number((100 - others).toFixed(1)));
      handlePctChange(companyId, nextVal);
    } else {
      const others = selectedCompanyIds
        .filter((id) => id !== companyId)
        .reduce((sum, id) => sum + (companyManualAmounts[id] || 0), 0);
      const nextVal = Math.max(0, totalAmount - others);
      handleAmountChange(companyId, nextVal);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Step 4A: Compact Grouped Company Selector (Desktop 4 cols / Mobile 2 cols) */}
      <div className={`${styles.nlCard} p-2.5 sm:p-3 rounded-xl space-y-2 shadow-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Building2 className="w-4 h-4 text-[#C5A059] shrink-0" />
            <h3 className={`${styles.nlHeading} text-xs sm:text-sm font-bold font-serif whitespace-nowrap`}>
              1. Pick Funding Companies
            </h3>
          </div>
          <span className={`${styles.nlCodeBadge} text-[10px] font-mono px-2 py-0.5 rounded font-bold whitespace-nowrap`}>
            {selectedCompanies.length} / {activeCompanies.length} Selected
          </span>
        </div>

        <div className="space-y-2">
          {companyGroups.map((group, groupIdx) => (
            <div key={group.key} className={groupIdx > 0 ? `${styles.nlDivider} pt-1.5 space-y-1` : 'space-y-1'}>
              <div className="flex items-center gap-1.5">
                <span className={`w-1.5 h-1.5 rounded-full ${group.dotClass}`} />
                <span className={`${group.textClass} text-[10px] font-mono font-bold uppercase tracking-wider`}>
                  {group.label}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {group.items.map((company) => {
                  const isSelected = selectedCompanyIds.includes(company.id);
                  return (
                    <div
                      key={company.id}
                      role="checkbox"
                      aria-checked={isSelected}
                      tabIndex={0}
                      onClick={() => handleToggleCompany(company.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          e.stopPropagation();
                          handleToggleCompany(company.id);
                        }
                      }}
                      title={`${company.name} (${company.shortCode})`}
                      className={`px-2.5 py-1.5 rounded-lg cursor-pointer select-none flex items-center justify-between gap-1.5 focus-visible:outline-2 focus-visible:outline-[#C5A059] ${
                        isSelected ? styles.companyCardSelected : styles.companyCard
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${group.dotClass}`} />
                          <span className={`${isSelected ? styles.nlTextStrong : styles.nlText} text-[11px] font-bold font-mono truncate`}>
                            {company.shortCode}
                          </span>
                        </div>
                        <div className={`${styles.nlMuted} text-[10px] truncate leading-tight`}>
                          {company.name}
                        </div>
                      </div>
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center shrink-0 transition-colors ${
                          isSelected ? styles.companyCheckSelected : styles.companyCheck
                        }`}
                      >
                        {isSelected && <Check className={`w-3 h-3 stroke-[3] ${styles.companyCheckIcon}`} />}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Step 4B: Focused Contribution Split Ledger Table */}
      <div className={`${styles.nlCard} p-2.5 sm:p-3 rounded-xl space-y-2 shadow-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h4 className={`${styles.nlHeading} text-xs sm:text-sm font-bold font-serif`}>
              2. Contribution Split Table
            </h4>
            <p className={`${styles.nlMuted} text-[11px]`}>
              Set % or ₹ per selected company. Click Balance if you want the remaining share auto-filled.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <div className={`${styles.nlCardAlt} flex items-center p-0.5 rounded-lg`}>
              <button
                type="button"
                onClick={() => setSplitMode('PERCENT')}
                className={`px-2.5 py-0.5 rounded text-[11px] font-mono font-semibold cursor-pointer transition-all ${
                  splitMode === 'PERCENT'
                    ? `${styles.nextBtn} font-bold`
                    : `${styles.nlMuted} hover:bg-[#C5A059]/12`
                }`}
              >
                % Share
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('MANUAL')}
                className={`px-2.5 py-0.5 rounded text-[11px] font-mono font-semibold cursor-pointer transition-all ${
                  splitMode === 'MANUAL'
                    ? `${styles.nextBtn} font-bold`
                    : `${styles.nlMuted} hover:bg-[#C5A059]/12`
                }`}
              >
                ₹ Amount
              </button>
            </div>
            {selectedCompanyIds.length > 0 && (
              <button
                type="button"
                onClick={() => autoDistributePercent(selectedCompanyIds)}
                className={`${styles.nlPillBtn} px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold cursor-pointer`}
              >
                Auto Equal
              </button>
            )}
          </div>
        </div>

        {selectedCompanies.length === 0 ? (
          <div className={`${styles.nlCardAlt} ${styles.nlMuted} rounded-xl p-4 text-center text-xs font-mono border border-dashed`}>
            Select at least one company above to configure the funding split.
          </div>
        ) : (
          <div className={`${styles.nlTableWrap} rounded-xl overflow-x-auto shadow-sm`}>
            <table className="w-full min-w-[470px] table-fixed text-left border-collapse text-xs">
              <thead>
                <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} font-mono text-[10px] uppercase tracking-wider`}>
                  <th className="px-1.5 py-1.5 w-[34px] text-center">#</th>
                  <th className="px-2.5 py-1.5">Company</th>
                  <th className="px-1.5 py-1.5 w-[72px] text-center">Group</th>
                  <th className="px-2 py-1.5 w-[112px] text-right">Split (%)</th>
                  <th className={`${styles.nlHeading} px-2 py-1.5 w-[134px] text-right font-bold`}>Funded (₹)</th>
                  <th className="px-1.5 py-1.5 w-[56px] text-center">Action</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${styles.nlTableDivider} font-mono`}>
                {selectedCompanies.map((company, idx) => {
                  const pct = companyPcts[company.id] || 0;
                  const manualAmt = companyManualAmounts[company.id] ?? (targetCompanyAmounts[company.id] || 0);
                  const displayedAmt = splitMode === 'MANUAL' ? manualAmt : (targetCompanyAmounts[company.id] || 0);
                  const displayedPct = splitMode === 'PERCENT' ? pct : totalAmount > 0 ? Number(((manualAmt / totalAmount) * 100).toFixed(1)) : 0;

                  return (
                    <tr
                      key={company.id}
                      className={`hover:bg-[#C5A059]/8 divide-x ${styles.nlTableDivider} transition-colors`}
                    >
                      <td className={`${styles.nlMuted} px-1.5 py-1 text-center font-bold`}>{idx + 1}</td>
                      <td className="px-2.5 py-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className={`${styles.nlTextStrong} font-serif font-bold text-xs truncate`}>
                            {company.name}
                          </span>
                          <span className={`${styles.nlCodeBadge} text-[9px] font-bold px-1.5 py-0.5 rounded shrink-0`}>
                            {company.shortCode}
                          </span>
                        </div>
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        <span
                          className={`inline-block rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                            company.isOutsideParty ? styles.nlGroupBadgeOutside : styles.nlGroupBadgeAsr
                          }`}
                        >
                          {company.isOutsideParty ? 'Outside' : 'ASR'}
                        </span>
                      </td>
                      <td className="px-2 py-1 text-right">
                        {splitMode === 'PERCENT' ? (
                          <div className="flex items-center justify-end gap-1">
                            <DraftNumberInput
                              value={pct}
                              onCommit={(val) => handlePctChange(company.id, Math.min(100, Math.max(0, val)))}
                              placeholder="0"
                              className={`${styles.nlInput} h-8 w-full max-w-[74px] rounded px-1.5 text-xs font-mono font-bold text-right`}
                            />
                            <span className={`${styles.nlMuted} text-[11px] font-bold`}>%</span>
                          </div>
                        ) : (
                          <span className={`${styles.nlText} text-xs font-bold tabular-nums`}>
                            {displayedPct.toFixed(1)}%
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-1 text-right">
                        {splitMode === 'MANUAL' ? (
                          <div className="flex items-center justify-end gap-1">
                            <span className={`${styles.nlGoldText} text-[11px] font-bold`}>₹</span>
                            <DraftNumberInput
                              value={manualAmt}
                              onCommit={(val) => handleAmountChange(company.id, val)}
                              placeholder="0"
                              showAmountWords={true}
                              className={`${styles.nlInput} h-8 w-full rounded px-1.5 text-xs font-mono font-bold text-right`}
                            />
                          </div>
                        ) : (
                          <MoneyDisplay
                            amount={displayedAmt}
                            size="sm"
                            amountClassName={`${styles.nlHeading} font-bold text-xs block text-right tabular-nums`}
                          />
                        )}
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        {!isStep3Valid && selectedCompanies.length > 1 ? (
                          <button
                            type="button"
                            onClick={() => handleBalanceRemaining(company.id)}
                            title="Fill remaining share into this company"
                            className={`${styles.nlPillBtn} px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer`}
                          >
                            Fill
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleToggleCompany(company.id)}
                            aria-label={`Remove ${company.name}`}
                            className={`${styles.nlMuted} px-1.5 py-0.5 rounded hover:text-rose-500 text-[11px] font-bold cursor-pointer transition-colors`}
                          >
                            ✕
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>

              <tfoot className={`${styles.nlTableFoot} font-mono text-xs font-bold`}>
                <tr className={`divide-x ${styles.nlTableDivider}`}>
                  <td colSpan={3} className={`${styles.nlHeading} px-2.5 py-1.5 text-left font-extrabold tracking-wide whitespace-nowrap`}>
                    TOTAL · {selectedCompanies.length} {selectedCompanies.length === 1 ? 'COMPANY' : 'COMPANIES'}
                  </td>
                  <td className={`${styles.nlHeading} px-2 py-1.5 text-right font-extrabold tabular-nums`}>
                    {splitTotalPercent.toFixed(1)}%
                  </td>
                  <td className={`${styles.nlHeading} px-2 py-1.5 text-right font-extrabold tabular-nums`}>
                    ₹{computedTotalAllocated.toLocaleString('en-IN')}
                  </td>
                  <td className="px-1.5 py-1.5 text-center">
                    <span className={isStep3Valid ? styles.nlEmeraldText : 'text-rose-500 font-bold'}>
                      {isStep3Valid ? '✓' : '!'}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Compact Balanced Status Bar */}
        <div
          className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs font-mono ${
            isStep3Valid ? styles.nlStatusOk : styles.nlStatusErr
          }`}
        >
          <div className="font-bold">
            {splitMode === 'PERCENT'
              ? `Allocated: ${splitTotalPercent.toFixed(1)}% / 100% (₹${computedTotalAllocated.toLocaleString('en-IN')})`
              : `Allocated: ₹${splitTotalManualAmount.toLocaleString('en-IN')} / ₹${totalAmount.toLocaleString('en-IN')}`}
          </div>
          <span className={`${styles.nlBalancedBadge} px-2 py-0.5 rounded border border-current text-[11px] font-bold uppercase`}>
            {selectedCompanies.length === 0
              ? 'SELECT COMPANY'
              : isStep3Valid
              ? 'BALANCED'
              : splitMode === 'PERCENT'
              ? `${(100 - splitTotalPercent).toFixed(1)}% DIFF`
              : `₹${Math.abs(totalAmount - splitTotalManualAmount).toLocaleString('en-IN')} DIFF`}
          </span>
        </div>
      </div>
    </div>
  );
};
