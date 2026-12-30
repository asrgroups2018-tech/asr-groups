import { Company } from '@/lib/types';
import type { ScheduleStepRow } from './steps/ScheduleStep';

/**
 * Distributes an integer Rupee total across buckets proportionally to non-negative weights
 * using the Largest Remainder (Hamilton) method so every share is a whole integer
 * (no paise) and the exact sum always equals targetTotal.
 */
export function allocateExactRupeesByWeights(targetTotal: number, weights: number[]): number[] {
  const count = weights.length;
  if (count === 0) return [];

  const totalInt = Math.round(Number(targetTotal) || 0);
  if (totalInt === 0) return new Array(count).fill(0);

  const safeWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);
  const effectiveWeights = weightSum > 0 ? safeWeights : new Array(count).fill(1);
  const effectiveSum = weightSum > 0 ? weightSum : count;

  const exactShares = effectiveWeights.map((w) => (totalInt * w) / effectiveSum);
  const baseFloors = exactShares.map((val) => Math.floor(val));
  const allocated = baseFloors.reduce((acc, val) => acc + val, 0);
  let remainder = totalInt - allocated;

  const orderByFraction = exactShares
    .map((val, idx) => ({ idx, frac: val - baseFloors[idx] }))
    .sort((a, b) => (b.frac !== a.frac ? b.frac - a.frac : a.idx - b.idx));

  for (let k = 0; k < orderByFraction.length && remainder > 0; k++) {
    baseFloors[orderByFraction[k].idx] += 1;
    remainder -= 1;
  }

  return baseFloors;
}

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
