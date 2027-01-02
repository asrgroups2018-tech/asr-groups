import { Company } from '@/lib/types';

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

export interface CompanySplitInput {
  companyId?: string;
  companyCode: string;
  companyName?: string;
  isOutsideParty?: boolean;
  splitPercent?: number;
  splitAmount?: number;
  principalAmount?: number | null;
  interestAmount?: number | null;
}

export interface CompanyInterestBreakdownRow {
  companyId: string;
  companyCode: string;
  companyName: string;
  isOutsideParty: boolean;
  splitPercent: number;
  fundedAmount: number;
  principalAmount: number;
  interestAmount: number;
}

export interface LoanInterestBreakdown {
  totalFunded: number;
  totalPrincipal: number;
  totalInterest: number;
  asrFunded: number;
  outsideFunded: number;
  asrPrincipal: number;
  outsidePrincipal: number;
  asrInterest: number;
  outsideInterest: number;
  hasAsr: boolean;
  hasOutside: boolean;
  ownershipKind: 'ASR' | 'OUTSIDE' | 'MIXED' | 'NONE';
  companyBreakdown: CompanyInterestBreakdownRow[];
}

/**
 * Computes each company's exact whole-Rupee share of funded capital, principal disbursed,
 * and upfront interest based on live company splits and ASR (Internal) vs Outside Party flags.
 */
export function computeLoanInterestSplit(params: {
  totalAmount?: number | null;
  disbursedAmount?: number | null;
  interestAmount?: number | null;
  splits?: CompanySplitInput[] | null;
  companies?: Company[] | null;
}): LoanInterestBreakdown {
  const splits = (params.splits || []).filter(
    (sp) => (Number(sp.splitAmount) || 0) > 0 || (Number(sp.splitPercent) || 0) > 0
  );
  const companies = params.companies || [];

  const companyLookup = (sp: CompanySplitInput): Company | undefined => {
    const cleanId = String(sp.companyId || '').trim();
    const cleanCode = String(sp.companyCode || '').trim().toUpperCase();
    return companies.find(
      (c) => (cleanId && c.id === cleanId) || (cleanCode && c.shortCode.toUpperCase() === cleanCode)
    );
  };

  const fundedValues = splits.map((sp) => Math.max(0, Math.round(Number(sp.splitAmount) || 0)));
  const fundedSum = fundedValues.reduce((s, v) => s + v, 0);
  const effectiveTotal =
    params.totalAmount != null && Number(params.totalAmount) > 0
      ? Math.round(Number(params.totalAmount))
      : fundedSum;

  const totalInterest = Math.max(0, Math.round(Number(params.interestAmount) || 0));
  const totalPrincipal =
    params.disbursedAmount != null && Number(params.disbursedAmount) > 0
      ? Math.round(Number(params.disbursedAmount))
      : Math.max(0, effectiveTotal - totalInterest);

  const weights = splits.map((sp, idx) =>
    fundedValues[idx] > 0 ? fundedValues[idx] : Math.max(0, Number(sp.splitPercent) || 0)
  );
  const weightSum = weights.reduce((s, w) => s + w, 0);

  // Resolve exact whole-Rupee interest shares (preserve persisted shares only when valid and exact)
  let interestShares: number[] = new Array(splits.length).fill(0);
  if (totalInterest > 0 && splits.length > 0) {
    const hasPersistedInterest = splits.every(
      (sp) => sp.interestAmount != null && Number.isFinite(Number(sp.interestAmount)) && Number(sp.interestAmount) >= 0
    );
    const persistedSum = hasPersistedInterest
      ? splits.reduce((s, sp) => s + Math.round(Number(sp.interestAmount) || 0), 0)
      : -1;
    if (hasPersistedInterest && persistedSum === totalInterest) {
      interestShares = splits.map((sp) => Math.round(Number(sp.interestAmount) || 0));
    } else {
      interestShares = allocateExactRupeesByWeights(totalInterest, weights);
    }
  }

  // Resolve exact whole-Rupee principal shares matching funded - interest when balanced
  let principalShares: number[] = new Array(splits.length).fill(0);
  if (totalPrincipal > 0 && splits.length > 0) {
    const canDeriveFromDiff =
      fundedSum > 0 &&
      fundedSum === totalPrincipal + totalInterest &&
      splits.every((_, idx) => fundedValues[idx] >= interestShares[idx]);
    if (canDeriveFromDiff) {
      principalShares = splits.map((_, idx) => Math.max(0, fundedValues[idx] - interestShares[idx]));
    } else {
      principalShares = allocateExactRupeesByWeights(totalPrincipal, weights);
    }
  }

  let asrFunded = 0;
  let outsideFunded = 0;
  let asrPrincipal = 0;
  let outsidePrincipal = 0;
  let asrInterest = 0;
  let outsideInterest = 0;
  let hasAsr = false;
  let hasOutside = false;

  const companyBreakdown: CompanyInterestBreakdownRow[] = splits.map((sp, idx) => {
    const matched = companyLookup(sp);
    const isOutside = matched ? Boolean(matched.isOutsideParty) : Boolean(sp.isOutsideParty);
    const fundedAmt = fundedValues[idx];
    const pct =
      sp.splitPercent != null && Number(sp.splitPercent) > 0
        ? Number(sp.splitPercent)
        : weightSum > 0
        ? Number(((weights[idx] / weightSum) * 100).toFixed(2))
        : 0;
    const interestAmt = interestShares[idx] || 0;
    const principalAmt = principalShares[idx] || 0;

    if (isOutside) {
      hasOutside = true;
      outsideFunded += fundedAmt;
      outsidePrincipal += principalAmt;
      outsideInterest += interestAmt;
    } else {
      hasAsr = true;
      asrFunded += fundedAmt;
      asrPrincipal += principalAmt;
      asrInterest += interestAmt;
    }

    return {
      companyId: matched?.id || String(sp.companyId || sp.companyCode || idx),
      companyCode: matched?.shortCode || String(sp.companyCode || ''),
      companyName: matched?.name || sp.companyName || sp.companyCode || 'Company',
      isOutsideParty: isOutside,
      splitPercent: pct,
      fundedAmount: fundedAmt,
      principalAmount: principalAmt,
      interestAmount: interestAmt,
    };
  });

  const ownershipKind: LoanInterestBreakdown['ownershipKind'] =
    hasAsr && hasOutside ? 'MIXED' : hasAsr ? 'ASR' : hasOutside ? 'OUTSIDE' : 'NONE';

  return {
    totalFunded: fundedSum || effectiveTotal,
    totalPrincipal,
    totalInterest,
    asrFunded,
    outsideFunded,
    asrPrincipal,
    outsidePrincipal,
    asrInterest,
    outsideInterest,
    hasAsr,
    hasOutside,
    ownershipKind,
    companyBreakdown,
  };
}
