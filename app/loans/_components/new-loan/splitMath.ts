import { Company } from '@/lib/types';
import { allocateExactRupeesByWeights } from '@/lib/utils/interestSplit';
import type { ScheduleStepRow } from './steps/ScheduleStep';

export { allocateExactRupeesByWeights };

/**
 * Computes each selected company's exact whole-Rupee funding target keyed by company.id.
 * In PERCENT mode when percentages sum to ~100%, uses largest-remainder apportionment
 * so company contributions sum strictly to totalAmount with no paise or rounding drift.
 */
export function computeTargetCompanyAmounts(
  selectedCompanies: Company[],
  splitMode: 'PERCENT' | 'MANUAL',
  companyPcts: Record<string, number>,
  companyManualAmounts: Record<string, number>,
  totalAmount: number
): Record<string, number> {
  const result: Record<string, number> = {};
  if (selectedCompanies.length === 0) return result;

  if (splitMode === 'MANUAL') {
    selectedCompanies.forEach((c) => {
      result[c.id] = Math.round(Number(companyManualAmounts[c.id]) || 0);
    });
    return result;
  }

  const pcts = selectedCompanies.map((c) => Math.max(0, Number(companyPcts[c.id]) || 0));
  const pctSum = pcts.reduce((sum, p) => sum + p, 0);

  if (Math.abs(pctSum - 100) < 0.01) {
    const exactAmounts = allocateExactRupeesByWeights(Math.round(totalAmount), pcts);
    selectedCompanies.forEach((c, idx) => {
      result[c.id] = exactAmounts[idx];
    });
  } else {
    selectedCompanies.forEach((c, idx) => {
      result[c.id] = Math.round((totalAmount * pcts[idx]) / 100);
    });
  }

  return result;
}

/**
 * Distributes company splits across all schedule rows in whole Rupees so that:
 * 1) Every row's companySplits sum strictly to row.amountDue.
 * 2) Every company's column total across all rows equals its exact funded target
 *    whenever scheduled rows sum to the total funded amount (preventing cumulative drift).
 */
export function distributeCompanySplitsAcrossRows(
  rows: ScheduleStepRow[],
  selectedCompanies: Company[],
  targetAmountsById: Record<string, number>
): ScheduleStepRow[] {
  if (rows.length === 0 || selectedCompanies.length === 0) return rows;

  const totalRowSum = rows.reduce((sum, r) => sum + (Math.round(Number(r.amountDue)) || 0), 0);
  const rawTargets = selectedCompanies.map((c) => Math.max(0, Math.round(Number(targetAmountsById[c.id]) || 0)));
  const rawTargetSum = rawTargets.reduce((sum, v) => sum + v, 0);

  const remCol =
    totalRowSum === rawTargetSum
      ? [...rawTargets]
      : allocateExactRupeesByWeights(totalRowSum, rawTargets);

  let remTotal = remCol.reduce((sum, v) => sum + v, 0);

  return rows.map((row, rowIdx) => {
    const rowAmt = Math.round(Number(row.amountDue)) || 0;
    const isLast = rowIdx === rows.length - 1;
    const splits: Record<string, number> = {};

    if (rowAmt <= 0 || remTotal <= 0) {
      selectedCompanies.forEach((c) => {
        splits[c.shortCode] = 0;
      });
      return { ...row, companySplits: splits };
    }

    const rowAlloc =
      isLast && rowAmt === remTotal
        ? [...remCol]
        : allocateExactRupeesByWeights(rowAmt, remCol);

    selectedCompanies.forEach((c, cIdx) => {
      splits[c.shortCode] = rowAlloc[cIdx];
      remCol[cIdx] = Math.max(0, remCol[cIdx] - rowAlloc[cIdx]);
    });
    remTotal = Math.max(0, remTotal - rowAmt);

    return {
      ...row,
      companySplits: splits,
    };
  });
}
