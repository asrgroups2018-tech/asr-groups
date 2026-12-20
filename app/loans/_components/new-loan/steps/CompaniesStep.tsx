'use client';

import React, { useMemo } from 'react';
import { Building2, Check } from 'lucide-react';
import { Company } from '@/lib/types';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { DraftNumberInput } from '@/components/ui/DraftNumberInput';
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

  // Quick preset handlers
  const handleSelectAllAsr = () => {
    const asrIds = asrCompanies.map((c) => c.id);
    const combined = Array.from(new Set([...selectedCompanyIds, ...asrIds]));
    setSelectedCompanyIds(combined);
    autoDistributePercent(combined);
  };

  const handleSelectAllOutside = () => {
    const outsideIds = outsideCompanies.map((c) => c.id);
    const combined = Array.from(new Set([...selectedCompanyIds, ...outsideIds]));
    setSelectedCompanyIds(combined);
    autoDistributePercent(combined);
  };

  const handleSelectAllActive = () => {
    const allIds = activeCompanies.map((c) => c.id);
    setSelectedCompanyIds(allIds);
    autoDistributePercent(allIds);
  };

  const handleClearAll = () => {
    setSelectedCompanyIds([]);
    setCompanyPcts({});
    setCompanyManualAmounts({});
  };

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

  return (
    <div className="space-y-6">
      {/* ── Section 1: Company Selection Cards ── */}
      <div className={`${styles.nlCard} p-4 sm:p-5 rounded-xl space-y-4 sm:space-y-5 shadow-sm`}>
        {/* Header */}
        <div>
          <h3 className={`${styles.nlHeading} text-sm font-bold flex items-center gap-2 font-serif`}>
            <Building2 className="w-4 h-4 text-[#C5A059]" /> Select Funding Companies
          </h3>
          <p className={`${styles.nlMuted} text-[11px] mt-0.5`}>
            Choose funding entities from ASR Internal Group and Outside Parties
          </p>
        </div>

        {/* Quick Selection Toolbar */}
        <div className={`${styles.nlDivider} flex items-center gap-2 flex-wrap text-xs pt-2.5`}>
          <span className={`${styles.nlMuted} text-[10px] font-mono uppercase font-bold mr-1`}>Quick Select:</span>
          <button
            type="button"
            onClick={handleSelectAllAsr}
            className={`${styles.nlPillBtn} px-2.5 py-1 rounded text-[11px] font-mono cursor-pointer`}
          >
            All ASR GROUP ({asrCompanies.length})
          </button>
          <button
            type="button"
            onClick={handleSelectAllOutside}
            className={`${styles.nlPillBtn} px-2.5 py-1 rounded text-[11px] font-mono cursor-pointer`}
          >
            All Outside Parties ({outsideCompanies.length})
          </button>
          <button
            type="button"
            onClick={handleSelectAllActive}
            className={`${styles.nlPillBtn} px-2.5 py-1 rounded text-[11px] font-mono cursor-pointer`}
          >
            All Active ({activeCompanies.length})
          </button>
          <button
            type="button"
            onClick={handleClearAll}
            className={`${styles.nlMuted} px-2 py-1 hover:text-rose-500 text-[11px] font-mono cursor-pointer ml-auto transition-colors`}
          >
            Clear All
          </button>
        </div>

        {/* ASR Companies Group */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className={`${styles.nlEmeraldText} text-xs font-mono font-bold uppercase flex items-center gap-1.5`}>
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              ASR Companies ({asrCompanies.length})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {asrCompanies.map((company) => {
              const isSelected = selectedCompanyIds.includes(company.id);

              return (
                <div
                  key={company.id}
                  onClick={() => handleToggleCompany(company.id)}
                  className={`p-3 rounded-xl cursor-pointer select-none flex flex-col justify-between ${
                    isSelected ? styles.companyCardSelected : styles.companyCard
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`${styles.nlTextStrong} font-bold text-xs truncate font-serif`}>{company.name}</div>
                      <div className={`${styles.nlEmeraldText} text-[10px] font-mono font-bold mt-0.5`}>
                        {company.shortCode}
                      </div>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                        isSelected ? styles.companyCheckSelected : styles.companyCheck
                      }`}
                    >
                      {isSelected && <Check className={`w-3.5 h-3.5 stroke-[3] ${styles.companyCheckIcon}`} />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Outside Parties Group (Includes MM Associates & Fincube) */}
        <div className={`${styles.nlDivider} space-y-2.5 pt-3`}>
          <div className="flex items-center justify-between">
            <span className={`${styles.nlPurpleText} text-xs font-mono font-bold uppercase flex items-center gap-1.5`}>
              <span className="w-2 h-2 rounded-full bg-purple-500 inline-block" />
              Outside Parties ({outsideCompanies.length})
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {outsideCompanies.map((company) => {
              const isSelected = selectedCompanyIds.includes(company.id);

              return (
                <div
                  key={company.id}
                  onClick={() => handleToggleCompany(company.id)}
                  className={`p-3 rounded-xl cursor-pointer select-none flex flex-col justify-between ${
                    isSelected ? styles.companyCardSelected : styles.companyCard
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`${styles.nlTextStrong} font-bold text-xs truncate font-serif`}>{company.name}</div>
                      <div className={`${styles.nlPurpleText} text-[10px] font-mono font-bold mt-0.5`}>
                        {company.shortCode}
                      </div>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                        isSelected ? styles.companyCheckSelected : styles.companyCheck
                      }`}
                    >
                      {isSelected && <Check className={`w-3.5 h-3.5 stroke-[3] ${styles.companyCheckIcon}`} />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Section 2: Contribution Split Configuration (Shown when companies are selected) ── */}
      {selectedCompanies.length > 0 && (
        <div className={`${styles.nlCard} p-5 rounded-xl space-y-4 shadow-sm`}>
          {/* Split Section Header with Toggle Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5" style={{ borderBottom: '1px solid var(--nl-border-subtle)' }}>
            <span className={`${styles.nlHeading} text-xs font-mono font-bold uppercase tracking-wider`}>
              Contribution Split Configuration ({selectedCompanies.length} Companies Selected)
            </span>

            {/* Split Mode Toggle Button: Percentage (%) vs Exact Amount (₹) */}
            <div className={`${styles.nlCardAlt} flex items-center p-1 rounded-lg self-start sm:self-auto`}>
              <button
                type="button"
                onClick={() => setSplitMode('PERCENT')}
                className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-all ${
                  splitMode === 'PERCENT'
                    ? `${styles.nextBtn} font-bold`
                    : `${styles.nlMuted} hover:bg-[#C5A059]/12`
                }`}
              >
                Percentage (%)
              </button>
              <button
                type="button"
                onClick={() => setSplitMode('MANUAL')}
                className={`px-3 py-1 rounded text-xs font-semibold cursor-pointer transition-all ${
                  splitMode === 'MANUAL'
                    ? `${styles.nextBtn} font-bold`
                    : `${styles.nlMuted} hover:bg-[#C5A059]/12`
                }`}
              >
                Exact Amount (₹)
              </button>
            </div>
          </div>

          {/* List of Selected Company Split Rows */}
          <div className="space-y-2.5">
            {selectedCompanies.map((company) => {
              const pct = companyPcts[company.id] || 0;
              const manualAmt = companyManualAmounts[company.id] || Math.round((totalAmount * pct) / 100);

              return (
                <div
                  key={company.id}
                  className={`${styles.nlCardAlt} p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                  <div className="min-w-0">
                    <div className={`${styles.nlTextStrong} font-bold text-xs font-serif`}>{company.name}</div>
                    {/* Short code only */}
                    <div className={`text-[10px] font-mono font-bold mt-0.5 ${
                      company.isOutsideParty ? styles.nlPurpleText : styles.nlEmeraldText
                    }`}>
                      {company.shortCode}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 justify-between sm:justify-end">
                    {splitMode === 'PERCENT' ? (
                      <>
                        {/* Percentage Input */}
                        <div className="flex items-center gap-1.5">
                          <DraftNumberInput
                            value={pct}
                            onCommit={(val) => handlePctChange(company.id, Math.min(100, Math.max(0, val)))}
                            placeholder="0"
                            className={`${styles.nlInput} w-20 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-right`}
                          />
                          <span className={`${styles.nlMuted} text-xs font-mono font-bold`}>%</span>
                        </div>

                        {/* Calculated Amount Display */}
                        <div className={`${styles.nlHeading} min-w-[120px] text-right font-mono font-bold text-xs`}>
                          <MoneyDisplay
                            amount={Math.round((totalAmount * pct) / 100)}
                            size="sm"
                            amountClassName={`${styles.nlHeading} font-bold text-xs block text-right`}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Exact Amount Input */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-[#C5A059] font-mono font-bold">₹</span>
                          <DraftNumberInput
                            value={manualAmt}
                            onCommit={(val) => handleAmountChange(company.id, val)}
                            placeholder="0"
                            showAmountWords={true}
                            className={`${styles.nlInput} w-32 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-right`}
                          />
                        </div>

                        {/* Calculated Percentage Display */}
                        <div className={`${styles.nlText} min-w-[80px] text-right font-mono font-bold text-xs`}>
                          {totalAmount > 0 ? ((manualAmt / totalAmount) * 100).toFixed(1) : '0.0'}%
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Validation Summary Bar */}
          <div
            className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 text-xs font-mono ${
              isStep3Valid ? styles.nlStatusOk : styles.nlStatusErr
            }`}
          >
            <div>
              <span className="font-bold block">
                {splitMode === 'PERCENT'
                  ? `Total Allocated %: ${splitTotalPercent.toFixed(1)}% / 100%`
                  : `Total Allocated: ₹${splitTotalManualAmount.toLocaleString('en-IN')} / ₹${totalAmount.toLocaleString('en-IN')}`}
              </span>
              <span className="text-[11px] opacity-85 mt-0.5 block font-sans">
                {isStep3Valid
                  ? 'Split ratio matches loan capital.'
                  : splitMode === 'PERCENT'
                  ? `Difference of ${(100 - splitTotalPercent).toFixed(1)}% remaining to allocate.`
                  : `Difference of ₹${Math.abs(totalAmount - splitTotalManualAmount).toLocaleString('en-IN')} remaining.`}
              </span>
            </div>

            <button
              type="button"
              onClick={() => autoDistributePercent(selectedCompanyIds)}
              className={`${styles.nlPillBtn} px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer shrink-0`}
            >
              Auto Equal
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
