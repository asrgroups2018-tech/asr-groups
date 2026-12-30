'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import styles from './NewLoanModal.module.css';
import { useApp } from '@/lib/store';
import {
  X,
  ChevronRight,
  ChevronLeft,
  Check,
  CreditCard,
  Loader2,
} from 'lucide-react';
import { BorrowerStep } from './steps/BorrowerStep';
import { TermsStep } from './steps/TermsStep';
import { CompaniesStep } from './steps/CompaniesStep';
import { ScheduleStep, ScheduleStepRow } from './steps/ScheduleStep';
import { ChequesStep, LoanChequeRow } from './steps/ChequesStep';
import { ReviewStep } from './steps/ReviewStep';
import { RepaymentFrequency } from '@/lib/types';
import { parseDateString, toIsoDate } from '@/components/ui/DatePicker';
import {
  allocateExactRupeesByWeights,
  computeTargetCompanyAmounts,
  distributeCompanySplitsAcrossRows,
} from './splitMath';

interface NewLoanModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NewLoanModal: React.FC<NewLoanModalProps> = ({ isOpen, onClose }) => {
  const { customers, companies, createLoanBorrower, createLoan, createCheque, showToast } = useApp();

  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isCreatingBorrower, setIsCreatingBorrower] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const isSavingRef = React.useRef(false);
  const wizardShellRef = useRef<HTMLDivElement>(null);
  const wizardBodyRef = useRef<HTMLDivElement>(null);
  const wizardFooterRef = useRef<HTMLDivElement>(null);
  const primaryActionBtnRef = useRef<HTMLButtonElement>(null);

  const handleClose = () => {
    if (isSavingRef.current) return;
    onClose();
  };

  // Step 1: Customer & Borrower
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [customerSearch, setCustomerSearch] = useState<string>('');
  const [isCreatingNewCustomer, setIsCreatingNewCustomer] = useState<boolean>(false);
  const [newCustomerName, setNewCustomerName] = useState<string>('');
  const [newCustomerPlace, setNewCustomerPlace] = useState<string>('');
  const [newCustomerCodePrefix, setNewCustomerCodePrefix] = useState<string>('');
  const [newCustomerCodeValue, setNewCustomerCodeValue] = useState<string>('');
  // Loan code for existing borrower (typed manually, saved as loan's codeNo)
  const [loanCodePrefix, setLoanCodePrefix] = useState<string>('');
  const [loanCodeValue, setLoanCodeValue] = useState<string>('');
  const [totalAmount, setTotalAmount] = useState<number>(0);
  const [disbursedAmount, setDisbursedAmount] = useState<number>(0);
  const [interestAmount, setInterestAmount] = useState<number>(0);
  const [includeInterest, setIncludeInterest] = useState<boolean>(true);
  const [includeTotalAmount, setIncludeTotalAmount] = useState<boolean>(true);
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [openingBalanceType, setOpeningBalanceType] = useState<'DEBIT' | 'CREDIT'>('DEBIT');
  const [isOpeningBalanceOnly, setIsOpeningBalanceOnly] = useState(false);

  // Step 2: Repayment Schedule - 4 options: Monthly, Weekly, Bi-Weekly, Custom
  const [frequency, setFrequency] = useState<RepaymentFrequency>('Monthly');
  const [installmentCount, setInstallmentCount] = useState<number>(5);
  const [startDate, setStartDate] = useState<string>(() => {
    return toIsoDate(new Date());
  });
  const [chequeNumber, setChequeNumber] = useState<string>('');
  const [depositDate, setDepositDate] = useState<string>('');
  const [paymentThrough, setPaymentThrough] = useState<string>('');
  const [registerCode, setRegisterCode] = useState<string>('');
  const [borrowerCode, setBorrowerCode] = useState<string>('');

  // Step 3: Companies & Overall Split
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<string[]>([]);
  const [splitMode, setSplitMode] = useState<'PERCENT' | 'MANUAL'>('PERCENT');
  const [companyPcts, setCompanyPcts] = useState<Record<string, number>>({});
  const [companyManualAmounts, setCompanyManualAmounts] = useState<Record<string, number>>({});
  const lastTermsSigRef = React.useRef<string>('');
  const hasManualScheduleEditsRef = React.useRef(false);
  const hasManualCellEditsRef = React.useRef(false);

  // Step 4: Schedule Rows (Installment-level grid)
  const [scheduleRows, setScheduleRows] = useState<ScheduleStepRow[]>([]);
  const [chequeRows, setChequeRows] = useState<LoanChequeRow[]>([]);

  // Reset only when the modal opens. A customer creation refreshes the shared
  // companies/customers collections; that must never reset a partially filled
  // wizard back to Step 1.
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setIsCreatingBorrower(false);
      setIsSaving(false);
      isSavingRef.current = false;
      setSelectedCustomerId('');
      setCustomerSearch('');
      setIsCreatingNewCustomer(false);
      setNewCustomerName('');
      setNewCustomerPlace('');
      setNewCustomerCodePrefix('');
      setNewCustomerCodeValue('');
      setLoanCodePrefix('');
      setLoanCodeValue('');
      setTotalAmount(0);
      setDisbursedAmount(0);
      setInterestAmount(0);
      setIncludeInterest(true);
      setIncludeTotalAmount(true);
      setOpeningBalance(0);
      setOpeningBalanceType('DEBIT');
      setIsOpeningBalanceOnly(false);
      setFrequency('Monthly');
      setInstallmentCount(5);
      setStartDate(toIsoDate(new Date()));
      setChequeNumber('');
      setDepositDate('');
      setPaymentThrough('');
      setRegisterCode('');
      setBorrowerCode('');
      setScheduleRows([]);
      setChequeRows([]);
      setSelectedCompanyIds([]);
      setSplitMode('PERCENT');
      setCompanyPcts({});
      setCompanyManualAmounts({});
      lastTermsSigRef.current = '';
      hasManualScheduleEditsRef.current = false;
      hasManualCellEditsRef.current = false;
    }
  }, [isOpen]);

  // Selected company objects
  const selectedCompanies = useMemo(() => {
    return companies.filter((c) => selectedCompanyIds.includes(c.id));
  }, [companies, selectedCompanyIds]);

  // Step 3 total percent or manual sum
  const splitTotalPercent = useMemo(() => {
    return selectedCompanyIds.reduce((sum, id) => sum + (companyPcts[id] || 0), 0);
  }, [selectedCompanyIds, companyPcts]);

  const splitTotalManualAmount = useMemo(() => {
    return selectedCompanyIds.reduce((sum, id) => sum + (companyManualAmounts[id] || 0), 0);
  }, [selectedCompanyIds, companyManualAmounts]);

  const isStep3Valid = useMemo(() => {
    if (selectedCompanyIds.length === 0) return false;
    if (splitMode === 'PERCENT') {
      return Math.abs(splitTotalPercent - 100) < 0.01;
    }
    return Math.abs(splitTotalManualAmount - totalAmount) < 1;
  }, [selectedCompanyIds, splitMode, splitTotalPercent, splitTotalManualAmount, totalAmount]);

  const targetCompanyAmountsById = useMemo(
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

  // Compute exact whole-Rupee single-row splits when editing a row while keeping manual cell overrides intact
  const computeCompanySplitsForRow = useCallback(
    (rowAmount: number): Record<string, number> => {
      const splits: Record<string, number> = {};
      const weights = selectedCompanies.map((c) => targetCompanyAmountsById[c.id] || 0);
      const alloc = allocateExactRupeesByWeights(rowAmount, weights);
      selectedCompanies.forEach((c, cIdx) => {
        splits[c.shortCode] = alloc[cIdx] ?? 0;
      });
      return splits;
    },
    [selectedCompanies, targetCompanyAmountsById]
  );

  // Build or reset Step 5 Schedule (forceEqual = true when Reset Schedule button is clicked)
  const buildScheduleRows = (forceEqual = false) => {
    const count = installmentCount > 0 ? installmentCount : 1;
    const step3EmiRows = chequeRows.filter((r) => !r.isCustom);

    // Preserve user's manual Step 5 edits when returning/moving forward without a forced reset
    if (
      !forceEqual &&
      hasManualScheduleEditsRef.current &&
      scheduleRows.length === count
    ) {
      setScheduleRows((prev) =>
        hasManualCellEditsRef.current
          ? prev.map((row) => ({
              ...row,
              companySplits: computeCompanySplitsForRow(row.amountDue),
            }))
          : distributeCompanySplitsAcrossRows(prev, selectedCompanies, targetCompanyAmountsById)
      );
      return;
    }

    const equalEmi = Math.round(totalAmount / count);
    const hasStep3Overrides =
      !forceEqual &&
      step3EmiRows.length === count &&
      step3EmiRows.some((r) => !r.followsScheduleAmount || !r.followsScheduleDate || Boolean(r.paymentThrough) || Boolean(r.remarks) || Boolean(r.chequeNumber?.trim()));

    const rows: ScheduleStepRow[] = [];
    for (let i = 0; i < count; i++) {
      const d = parseDateString(startDate) || new Date();
      if (frequency === 'Weekly') {
        d.setDate(d.getDate() + i * 7);
      } else if (frequency === 'Bi-Weekly') {
        d.setDate(d.getDate() + i * 14);
      } else {
        d.setMonth(d.getMonth() + i);
      }
      const defaultDueDate = toIsoDate(d);
      const step3Row = step3EmiRows[i];

      const rowAmount =
        hasStep3Overrides && step3Row
          ? Number(step3Row.amount) || 0
          : equalEmi;
      const rowDueDate =
        hasStep3Overrides && step3Row && step3Row.depositDate && !step3Row.followsScheduleDate
          ? step3Row.depositDate
          : defaultDueDate;

      const rowChq =
        step3Row?.chequeNumber?.trim() ||
        (i === 0 ? chequeNumber.trim() || undefined : undefined);

      rows.push({
        seqNo: i + 1,
        dueDate: rowDueDate,
        amountDue: rowAmount,
        companySplits: {},
        chqNo: rowChq,
        paymentThrough: step3Row?.paymentThrough || (i === 0 ? paymentThrough : paymentThrough || ''),
        depositDate: step3Row?.depositDate || (i === 0 ? depositDate : ''),
        registerCode: i === 0 ? registerCode : '',
        borrowerCode: i === 0 ? borrowerCode : '',
        remarks: step3Row?.remarks || '',
      });
    }

    // Only auto-adjust last installment when creating fresh equal EMIs (never overwrite Step 3 manual amounts!)
    if (!hasStep3Overrides && rows.length > 0) {
      const currentSum = rows.reduce((s, r) => s + r.amountDue, 0);
      const diff = totalAmount - currentSum;
      if (diff !== 0) {
        rows[rows.length - 1].amountDue += diff;
      }
    }

    if (forceEqual) {
      hasManualScheduleEditsRef.current = false;
      hasManualCellEditsRef.current = false;
    }
    setScheduleRows(
      distributeCompanySplitsAcrossRows(rows, selectedCompanies, targetCompanyAmountsById)
    );
  };

  const generateInitialSchedule = () => buildScheduleRows(true);

  // Step 4 Calculations & Live Validations
  const scheduledTotal = useMemo(() => {
    return scheduleRows.reduce((sum, r) => sum + (Number(r.amountDue) || 0), 0);
  }, [scheduleRows]);

  const isScheduledTotalBalanced = Math.abs(scheduledTotal - totalAmount) < 1;

  const rowBalances = useMemo(() => {
    return scheduleRows.map((r) => {
      const splitSum = Object.values(r.companySplits).reduce((s, v) => s + (Number(v) || 0), 0);
      const isBalanced = Math.abs((Number(r.amountDue) || 0) - splitSum) < 1;
      return {
        seqNo: r.seqNo,
        amountDue: r.amountDue,
        splitSum,
        diff: (Number(r.amountDue) || 0) - splitSum,
        isBalanced,
      };
    });
  }, [scheduleRows]);

  const areAllRowsBalanced = rowBalances.every((b) => b.isBalanced);
  const isStep4Valid = isScheduledTotalBalanced && areAllRowsBalanced;
  const isChequeMode = (paymentThrough || '').trim().toUpperCase() === 'CHEQUE';
  const step3EmiRows = chequeRows.filter((row) => !row.isCustom);
  const step3EmiScheduleTotal = step3EmiRows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const isStep3Balanced = step3EmiRows.length === 0 || Math.abs(step3EmiScheduleTotal - totalAmount) < 1;
  const chequesToSave = chequeRows.filter((row) => row.chequeNumber.trim());
  const hasChequeDetails = chequesToSave.length > 0;
  const allocatedChequeAmount = chequesToSave.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const areChequeRowsComplete = chequesToSave.every((row) => row.depositDate && row.amount > 0);
  const areChequeRowsLinked = chequesToSave.every((row) => row.scheduleSeqNo !== null);
  const chequeScheduleSeqNos = chequesToSave.map((row) => row.scheduleSeqNo);
  const hasDuplicateChequeScheduleLinks =
    new Set(chequeScheduleSeqNos).size !== chequeScheduleSeqNos.length;
  const isChequeStepValid =
    isStep3Balanced &&
    ((!isChequeMode && !hasChequeDetails) ||
      (areChequeRowsComplete &&
        areChequeRowsLinked &&
        !hasDuplicateChequeScheduleLinks &&
        allocatedChequeAmount <= totalAmount + 1));

  const getTermsSchedule = (amount = totalAmount) => {
    const count = Math.max(1, installmentCount);
    const equalAmount = Math.round(amount / count);
    const initialDate = parseDateString(startDate) || new Date();
    return Array.from({ length: count }, (_, index) => {
      const dueDate = new Date(initialDate);
      if (frequency === 'Weekly') {
        dueDate.setDate(dueDate.getDate() + index * 7);
      } else if (frequency === 'Bi-Weekly') {
        dueDate.setDate(dueDate.getDate() + index * 14);
      } else {
        dueDate.setMonth(dueDate.getMonth() + index);
      }
      return {
        seqNo: index + 1,
        dueDate: toIsoDate(dueDate),
        amountDue: index === count - 1 ? amount - equalAmount * (count - 1) : equalAmount,
      };
    });
  };

  const prepareChequeRows = (
    scheduledRows: Pick<ScheduleStepRow, 'seqNo' | 'dueDate' | 'amountDue'>[]
  ) => {
    setChequeRows((currentRows) => {
      const nextRows = scheduledRows.map((scheduleRow, index) => {
        const existing = currentRows.find(
          (row) => !row.isCustom && row.scheduleSeqNo === scheduleRow.seqNo
        );
        const matchingSchedule = scheduledRows.find((r) => r.seqNo === scheduleRow.seqNo);
        const scheduleChq = (matchingSchedule as any)?.chqNo?.trim();
        const rowChequeNumber =
          scheduleChq ||
          (existing?.chequeNumber && existing.chequeNumber.trim()) ||
          (index === 0 ? chequeNumber.trim() : '');
        const rowDepositDate =
          existing && !existing.followsScheduleDate && existing.depositDate
            ? existing.depositDate
            : (index === 0 && depositDate ? depositDate : scheduleRow.dueDate);
        return {
          id: existing?.id ?? `emi-${scheduleRow.seqNo}`,
          scheduleSeqNo: scheduleRow.seqNo,
          chequeNumber: rowChequeNumber,
          depositDate: rowDepositDate,
          amount:
            existing && !existing.followsScheduleAmount
              ? existing.amount
              : scheduleRow.amountDue,
          followsScheduleDate: existing?.followsScheduleDate ?? !(index === 0 && depositDate),
          followsScheduleAmount: existing?.followsScheduleAmount ?? true,
          isUsed: existing?.isUsed ?? Boolean(rowChequeNumber.trim()),
          paymentThrough: existing?.paymentThrough || paymentThrough,
          remarks: existing?.remarks ?? '',
        };
      });
      const extraRows = currentRows.filter((row) => row.isCustom);
      return [...nextRows, ...extraRows];
    });
  };

  const prepareChequeRowsFromTerms = (amount = totalAmount, forceReset = false) => {
    if (forceReset) {
      const fresh = getTermsSchedule(amount).map((row, idx) => ({
        id: `emi-${row.seqNo}`,
        scheduleSeqNo: row.seqNo,
        chequeNumber: idx === 0 ? chequeNumber.trim() : '',
        depositDate: idx === 0 && depositDate ? depositDate : row.dueDate,
        amount: row.amountDue,
        followsScheduleDate: !(idx === 0 && depositDate),
        followsScheduleAmount: true,
        isUsed: Boolean(idx === 0 && chequeNumber.trim()),
        paymentThrough: paymentThrough || '',
        remarks: '',
      }));
      setChequeRows(fresh);
      return;
    }
    prepareChequeRows(getTermsSchedule(amount));
  };

  const handleBalanceStep3LastEmi = () => {
    setChequeRows((prev) => {
      const nonCustom = prev.filter((r) => !r.isCustom);
      if (nonCustom.length === 0) return prev;
      const lastSeq = nonCustom[nonCustom.length - 1].scheduleSeqNo;
      const sumOthers = nonCustom
        .slice(0, -1)
        .reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
      const needed = Math.max(0, totalAmount - sumOthers);
      return prev.map((r) =>
        !r.isCustom && r.scheduleSeqNo === lastSeq
          ? { ...r, amount: needed, followsScheduleAmount: false }
          : r
      );
    });
  };

  const handleTermsChequeNumberChange = (val: string) => {
    setChequeNumber(val);
    setChequeRows((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((row, idx) => {
        if (idx === 0 || row.scheduleSeqNo === 1) {
          return {
            ...row,
            chequeNumber: val,
            isUsed: Boolean(val.trim()),
          };
        }
        return row;
      });
    });
    setScheduleRows((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((row, idx) => {
        if (idx === 0 || row.seqNo === 1) {
          return {
            ...row,
            chqNo: val,
          };
        }
        return row;
      });
    });
  };

  const handleTermsDepositDateChange = (val: string) => {
    setDepositDate(val);
    setChequeRows((prev) => {
      if (prev.length === 0) return prev;
      return prev.map((row, idx) => {
        if (idx === 0 || row.scheduleSeqNo === 1) {
          return {
            ...row,
            depositDate: val,
            followsScheduleDate: false,
          };
        }
        return row;
      });
    });
  };

  const handleTermsPaymentThroughChange = (val: string) => {
    setPaymentThrough(val);
    const isSwitchingToCheque = val.trim().toUpperCase() === 'CHEQUE';
    if (!isSwitchingToCheque) {
      setChequeNumber('');
      setRegisterCode('');
      setBorrowerCode('');
    }
    setChequeRows((prev) =>
      prev.map((row) => ({
        ...row,
        chequeNumber: isSwitchingToCheque ? row.chequeNumber : '',
        paymentThrough: val,
        isUsed: isSwitchingToCheque && Boolean(row.chequeNumber.trim()),
      }))
    );
    setScheduleRows((prev) =>
      prev.map((row) => ({
        ...row,
        paymentThrough: val,
        chqNo: isSwitchingToCheque ? row.chqNo : undefined,
      }))
    );
  };

  const handleChequeRowsChange = (nextRows: LoanChequeRow[]) => {
    setChequeRows(nextRows);
    const firstRow = nextRows.find((r) => r.scheduleSeqNo === 1) || nextRows[0];
    if (firstRow) {
      setChequeNumber(firstRow.chequeNumber || '');
      setDepositDate(firstRow.depositDate || '');
    }
    // Sync manual Step 3 edits cleanly into existing Step 5 schedule rows
    if (scheduleRows.length > 0) {
      hasManualScheduleEditsRef.current = true;
      const nonCustom = nextRows.filter((r) => !r.isCustom);
      setScheduleRows((prev) => {
        const updated = prev.map((row) => {
          const matched = nonCustom.find((r) => r.scheduleSeqNo === row.seqNo);
          if (!matched) return row;
          const nextAmount = Number(matched.amount) || 0;
          return {
            ...row,
            dueDate: matched.depositDate && !matched.followsScheduleDate ? matched.depositDate : row.dueDate,
            amountDue: nextAmount,
            paymentThrough: matched.paymentThrough ?? row.paymentThrough,
            chqNo: matched.chequeNumber?.trim() || undefined,
            remarks: matched.remarks ?? row.remarks,
          };
        });
        return hasManualCellEditsRef.current
          ? updated
          : distributeCompanySplitsAcrossRows(updated, selectedCompanies, targetCompanyAmountsById);
      });
    }
  };

  const clearChequeEntries = () => {
    setChequeNumber('');
    setDepositDate('');
    hasManualScheduleEditsRef.current = false;
    setChequeRows(
      getTermsSchedule().map((row) => ({
        id: `emi-${row.seqNo}`,
        scheduleSeqNo: row.seqNo,
        chequeNumber: '',
        depositDate: row.dueDate,
        amount: row.amountDue,
        followsScheduleDate: true,
        followsScheduleAmount: true,
        isUsed: false,
        paymentThrough: paymentThrough || '',
        remarks: '',
      }))
    );
  };

  const addChequeRow = () => {
    setChequeRows((rows) => [
      ...rows,
      {
        id: crypto.randomUUID(),
        scheduleSeqNo: null,
        chequeNumber: '',
        depositDate: '',
        amount: 0,
        followsScheduleDate: false,
        followsScheduleAmount: false,
        isUsed: true,
        isCustom: true,
      },
    ]);
  };

  const removeChequeRow = (id: string) => {
    setChequeRows((rows) => rows.filter((row) => row.id !== id));
  };

  // Handle row amount change -> recalculates company splits while preserving exact funded totals
  const handleRowAmountChange = (seqNo: number, newAmt: number) => {
    hasManualScheduleEditsRef.current = true;
    setScheduleRows((prev) => {
      const updated = prev.map((row) =>
        row.seqNo === seqNo
          ? {
              ...row,
              amountDue: newAmt,
              companySplits: hasManualCellEditsRef.current
                ? computeCompanySplitsForRow(newAmt)
                : row.companySplits,
            }
          : row
      );
      return hasManualCellEditsRef.current
        ? updated
        : distributeCompanySplitsAcrossRows(updated, selectedCompanies, targetCompanyAmountsById);
    });
    setChequeRows((prev) =>
      prev.map((c) =>
        !c.isCustom && c.scheduleSeqNo === seqNo
          ? { ...c, amount: newAmt, followsScheduleAmount: false }
          : c
      )
    );
  };

  // Handle manual per-cell company amount override
  const handleCellSplitChange = (seqNo: number, compCode: string, newAmt: number) => {
    hasManualScheduleEditsRef.current = true;
    hasManualCellEditsRef.current = true;
    setScheduleRows((prev) =>
      prev.map((row) => {
        if (row.seqNo !== seqNo) return row;
        return {
          ...row,
          companySplits: {
            ...row.companySplits,
            [compCode]: newAmt,
          },
        };
      })
    );
  };

  const handleScheduleRowsUpdate = (updater: React.SetStateAction<ScheduleStepRow[]>) => {
    hasManualScheduleEditsRef.current = true;
    setScheduleRows(updater);
  };

  // Next step handler
  const handleNext = async () => {
    if (currentStep === 1) {
      if (isCreatingNewCustomer) {
        if (!newCustomerName.trim()) {
          showToast('Validation Error', 'Customer name is required.', 'warning');
          return;
        }
        setIsCreatingBorrower(true);
        const codeNo = [newCustomerCodePrefix.trim(), newCustomerCodeValue.trim()].filter(Boolean).join('-');
        const created = await createLoanBorrower({
          name: newCustomerName.trim(),
          place: newCustomerPlace.trim() || undefined,
          codeNo: codeNo || undefined,
        });
        setIsCreatingBorrower(false);
        if (created) {
          setSelectedCustomerId(created.id);
          setCustomerSearch(created.name);
          setIsCreatingNewCustomer(false);
        } else {
          return;
        }
      }
      if (!selectedCustomerId && !newCustomerName) {
        showToast('Validation Error', 'Please select or create a borrower customer.', 'warning');
        return;
      }

      // Existing borrowers with a balance start in opening-balance-only mode,
      // but still review the terms before continuing.
      if (!isCreatingNewCustomer && selectedCustomerId) {
        if (openingBalance <= 0) {
          setCurrentStep(2);
          return;
        }
        setTotalAmount(openingBalance);
        setDisbursedAmount(0);
        setInterestAmount(0);
        setIncludeInterest(false);
        setIncludeTotalAmount(false);
        setIsOpeningBalanceOnly(true);
        setCurrentStep(2);
        return;
      }
      if (openingBalance > 0) {
        setTotalAmount(openingBalance);
        setDisbursedAmount(0);
        setInterestAmount(0);
        setIncludeInterest(false);
        setIncludeTotalAmount(false);
        setIsOpeningBalanceOnly(true);
      }
      setCurrentStep(2);
    } else if (currentStep === 2) {
      if (includeTotalAmount && totalAmount <= 0) {
        showToast('Validation Error', 'Total loan capital amount must be greater than zero.', 'warning');
        return;
      }
      if (!includeTotalAmount && openingBalance <= 0) {
        showToast('Validation Error', 'Enter an opening balance when total loan account amount is off.', 'warning');
        return;
      }
      if (installmentCount <= 0) {
        showToast('Validation Error', 'Number of EMIs must be at least 1.', 'warning');
        return;
      }
      if (!paymentThrough.trim()) {
        showToast('Validation Error', 'Please select a Payment Through method.', 'warning');
        return;
      }
      const termsSig = `${totalAmount}|${installmentCount}|${startDate}|${frequency}`;
      const termsChanged = lastTermsSigRef.current !== termsSig;
      if (termsChanged) {
        lastTermsSigRef.current = termsSig;
        hasManualScheduleEditsRef.current = false;
        setScheduleRows([]);
      }
      prepareChequeRowsFromTerms(totalAmount, termsChanged);
      setCurrentStep(3);
    } else if (currentStep === 3) {
      if (!isChequeStepValid) {
        showToast(
          !isStep3Balanced ? 'Amounts Not Balanced' : 'Cheque Details Incomplete',
          !isStep3Balanced
            ? `Scheduled EMI total (₹${step3EmiScheduleTotal.toLocaleString('en-IN')}) must equal Loan Total (₹${totalAmount.toLocaleString('en-IN')}). Enter the correct amounts or click Auto-Balance.`
            : 'For each cheque number entered, add a deposit date and positive amount, and link it to a unique EMI. Entered amounts cannot exceed the loan total.',
          'warning'
        );
        return;
      }
      setCurrentStep(4);
    } else if (currentStep === 4) {
      if (!isStep3Valid) {
        showToast(
          'Split Mismatch',
          'Company contribution split must total exactly 100% (or total loan amount).',
          'warning'
        );
        return;
      }
      buildScheduleRows(false);
      setCurrentStep(5);
    } else if (currentStep === 5) {
      if (!isStep4Valid) {
        showToast(
          'Balance Error',
          'All installment rows and the overall total must balance before proceeding.',
          'warning'
        );
        return;
      }
      prepareChequeRows(scheduleRows);
      setCurrentStep(6);
    }
  };

  // Final Submit
  const handleFinalCreate = async () => {
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);

    try {
      const formattedSplits = selectedCompanies.map((c) => {
        const amt = targetCompanyAmountsById[c.id] ?? 0;
        const pct =
          splitMode === 'PERCENT'
            ? companyPcts[c.id] || 0
            : totalAmount > 0
            ? (amt / totalAmount) * 100
            : 0;

        return {
          companyId: c.id,
          splitPercent: pct,
          splitAmount: amt,
        };
      });

      const formattedInstallments = scheduleRows.map((r, idx) => {
        const chq =
          r.chqNo?.trim() ||
          chequesToSave.find((cheque) => cheque.scheduleSeqNo === r.seqNo)?.chequeNumber?.trim() ||
          chequeRows.find((cheque) => cheque.scheduleSeqNo === r.seqNo)?.chequeNumber?.trim() ||
          (r.seqNo === 1 || idx === 0 ? (chequeNumber.trim() || chequesToSave[0]?.chequeNumber?.trim() || chequeRows[0]?.chequeNumber?.trim() || undefined) : undefined);

        return {
          dueDate: r.dueDate,
          amountDue: r.amountDue,
          paymentThrough: r.paymentThrough || (idx === 0 ? paymentThrough : undefined),
          chqNo: chq || undefined,
          depositDate: r.depositDate || (idx === 0 ? depositDate || undefined : undefined),
          registerCode: r.registerCode || (idx === 0 ? registerCode || undefined : undefined),
          borrowerCode: r.borrowerCode || (idx === 0 ? borrowerCode || undefined : undefined),
          companySplits: r.companySplits,
          remarks: r.remarks,
        };
      });

      const result = await createLoan({
        customerId: selectedCustomerId,
        codeNo: (() => {
          const parts = [loanCodePrefix.trim(), loanCodeValue.trim()].filter(Boolean);
          return parts.length > 0 ? parts.join('-') : undefined;
        })(),
        totalAmount,
        startDate,
        frequency,
        disbursedAmount: !includeInterest ? disbursedAmount : disbursedAmount > 0 ? disbursedAmount : null,
        interestAmount: includeInterest && interestAmount > 0 ? interestAmount : null,
        openingBalance,
        openingBalanceType,
        isOpeningBalanceOnly: isOpeningBalanceOnly || !includeTotalAmount,
        splits: formattedSplits,
        installments: formattedInstallments,
      });

      if (result) {
        const customerName =
          customers.find((customer) => customer.id === selectedCustomerId)?.name ||
          newCustomerName.trim() ||
          customerSearch.trim();

        const chequesToCreate: { chequeNumber: string; depositDate: string; amount: number }[] = [];

        for (const row of chequesToSave) {
          if (row.chequeNumber.trim() && row.depositDate && row.amount > 0) {
            chequesToCreate.push({
              chequeNumber: row.chequeNumber.trim(),
              depositDate: row.depositDate,
              amount: row.amount,
            });
          }
        }

        if (
          chequeNumber.trim() &&
          depositDate &&
          !chequesToCreate.some((c) => c.chequeNumber.toLowerCase() === chequeNumber.trim().toLowerCase())
        ) {
          chequesToCreate.push({
            chequeNumber: chequeNumber.trim(),
            depositDate,
            amount: formattedInstallments[0]?.amountDue || totalAmount,
          });
        }

        for (const chq of chequesToCreate) {
          await createCheque({
            chequeNumber: chq.chequeNumber,
            customerId: selectedCustomerId || undefined,
            customerName,
            amount: chq.amount,
            depositDate: chq.depositDate,
          });
        }

        onClose();
      }
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const getWizardControls = useCallback((includeFooter = true): HTMLElement[] => {
    const selector = [
      'input:not([type="hidden"]):not([disabled]):not([readonly])',
      'textarea:not([disabled]):not([readonly])',
      'select:not([disabled])',
      'button:not([disabled])',
      '[role="checkbox"][tabindex="0"]',
    ].join(',');

    const collectVisible = (root: HTMLElement | null) => {
      if (!root) return [];
      return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((el) => {
        if (el.tabIndex < 0) return false;
        if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return false;
        if (el.getAttribute('role') === 'switch') return false;
        if (el.closest('[data-wizard-skip="true"]')) return false;
        const firstLabel = el.parentElement?.firstElementChild?.textContent?.trim();
        if (el.tagName === 'BUTTON' && firstLabel === 'Presets:') return false;
        const aria = (el.getAttribute('aria-label') || '').toLowerCase();
        if (aria.startsWith('clear') || aria.startsWith('close')) return false;
        return true;
      });
    };

    const bodyControls = collectVisible(wizardBodyRef.current);
    const footerControls = includeFooter ? collectVisible(wizardFooterRef.current) : [];
    return [...bodyControls, ...footerControls];
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      const bodyControls = getWizardControls(false);
      const preferred =
        bodyControls.find((el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') ||
        bodyControls[0] ||
        primaryActionBtnRef.current;
      preferred?.focus({ preventScroll: true });
      if (preferred instanceof HTMLInputElement && preferred.inputMode === 'numeric') {
        preferred.select();
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, currentStep, getWizardControls]);

  const handleWizardKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Never interfere with open popovers, autocomplete dropdowns, or portal sub-dialogs (e.g. DatePicker)
    if (
      !wizardShellRef.current?.contains(target) ||
      target.getAttribute('aria-expanded') === 'true' ||
      target.closest('[role="listbox"]') ||
      Boolean(document.querySelector('[data-app-popover]'))
    ) {
      return;
    }

    // Ctrl+Enter / Cmd+Enter advances or saves from anywhere in the wizard
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      if (currentStep < 6) void handleNext();
      else void handleFinalCreate();
      return;
    }

    const isSelect = target.tagName === 'SELECT';
    const isButtonLike =
      target.tagName === 'BUTTON' || target.getAttribute('role') === 'checkbox';
    const isCustomSelect = target.getAttribute('aria-haspopup') === 'listbox';

    // Respect CustomSelect's own ArrowDown/Up open menu and Enter handling
    if (isCustomSelect && (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      return;
    }

    const controls = getWizardControls(true);
    const currentIndex = controls.indexOf(target);
    if (currentIndex === -1 && e.key !== 'Enter') return;

    const focusControl = (el?: HTMLElement) => {
      if (!el) return;
      el.focus();
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (el instanceof HTMLInputElement && (el.inputMode === 'numeric' || el.value === '0')) {
        el.select();
      }
    };

    const findBest2DTarget = (dir: 'up' | 'down' | 'left' | 'right'): HTMLElement | undefined => {
      if (currentIndex < 0) return controls[0];
      const cur = target.getBoundingClientRect();
      const curCx = cur.left + cur.width / 2;
      const curCy = cur.top + cur.height / 2;

      if (dir === 'down' || dir === 'up') {
        const candidates = controls.filter((el) => {
          if (el === target) return false;
          const r = el.getBoundingClientRect();
          const cy = r.top + r.height / 2;
          return dir === 'down' ? cy > cur.bottom - 2 : cy < cur.top + 2;
        });
        if (candidates.length === 0) {
          return controls[currentIndex + (dir === 'down' ? 1 : -1)];
        }
        return candidates.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          const dyA = dir === 'down' ? ra.top - cur.bottom : cur.top - ra.bottom;
          const dyB = dir === 'down' ? rb.top - cur.bottom : cur.top - rb.bottom;
          const cxA = ra.left + ra.width / 2;
          const cxB = rb.left + rb.width / 2;
          const scoreA = Math.max(0, dyA) * 4 + Math.abs(cxA - curCx);
          const scoreB = Math.max(0, dyB) * 4 + Math.abs(cxB - curCx);
          return scoreA - scoreB;
        })[0];
      }

      // Horizontal left/right: prefer sibling on same visual row first, otherwise reading order
      const rowTol = Math.max(22, cur.height * 0.75);
      const sameRowCandidates = controls.filter((el) => {
        if (el === target) return false;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (Math.abs(cy - curCy) > rowTol) return false;
        return dir === 'right' ? cx > curCx + 4 : cx < curCx - 4;
      });
      if (sameRowCandidates.length > 0) {
        return sameRowCandidates.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          return dir === 'right'
            ? (ra.left - rb.left)
            : (rb.right - ra.right);
        })[0];
      }
      return controls[currentIndex + (dir === 'right' ? 1 : -1)];
    };

    // Vertical grid movement inside tables (Step 3 Cheques / Step 5 Schedule)
    const tableCell = target.closest('td');
    const tableRow = target.closest('tr');
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && tableCell && tableRow) {
      const table = tableRow.closest('table');
      if (table) {
        const allRows = Array.from(table.querySelectorAll('tbody tr'));
        const rowIdx = allRows.indexOf(tableRow as HTMLTableRowElement);
        const cellsInRow = Array.from(tableRow.children);
        const colIdx = cellsInRow.indexOf(tableCell);
        const targetRowIdx = e.key === 'ArrowDown' ? rowIdx + 1 : rowIdx - 1;
        if (rowIdx >= 0 && targetRowIdx >= 0 && targetRowIdx < allRows.length) {
          const targetCell = allRows[targetRowIdx].children[colIdx] as HTMLElement | undefined;
          const cellFocusable = targetCell?.querySelector<HTMLElement>(
            'input:not([disabled]):not([readonly]), button:not([disabled]), select:not([disabled])'
          );
          if (cellFocusable) {
            e.preventDefault();
            focusControl(cellFocusable);
            return;
          }
        }
      }
    }

    if (e.key === 'ArrowDown') {
      if (isSelect || e.defaultPrevented) return;
      e.preventDefault();
      focusControl(findBest2DTarget('down'));
      return;
    }

    if (e.key === 'ArrowUp') {
      if (isSelect || e.defaultPrevented) return;
      e.preventDefault();
      focusControl(findBest2DTarget('up'));
      return;
    }

    if (e.key === 'ArrowRight') {
      if (e.defaultPrevented) return;
      e.preventDefault();
      focusControl(findBest2DTarget('right'));
      return;
    }

    if (e.key === 'ArrowLeft') {
      if (e.defaultPrevented) return;
      e.preventDefault();
      focusControl(findBest2DTarget('left'));
      return;
    }

    if (e.key === 'Enter') {
      if (isButtonLike) return; // Let focused button or company card handle Enter natively
      if (target.tagName === 'TEXTAREA' && e.shiftKey) return;
      e.preventDefault();
      if (currentStep === 6 && currentIndex === -1) {
        void handleFinalCreate();
        return;
      }
      const nextEl = currentIndex >= 0 ? controls[currentIndex + 1] : primaryActionBtnRef.current;
      if (nextEl && wizardBodyRef.current?.contains(nextEl)) {
        focusControl(nextEl);
      } else if (primaryActionBtnRef.current && !primaryActionBtnRef.current.disabled) {
        focusControl(primaryActionBtnRef.current);
      } else if (nextEl) {
        focusControl(nextEl);
      }
    }
  };

  if (!isOpen) return null;

  const targetCustomer = customers.find((c) => c.id === selectedCustomerId);

  return (
    <ModalFrame onClose={handleClose} className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div
        ref={wizardShellRef}
        onKeyDown={handleWizardKeyDown}
        className={`${styles.wizardShell} w-full max-w-4xl rounded-2xl flex flex-col my-auto sm:my-6 overflow-hidden motion-modal max-h-[94dvh]`}
      >
        {/* Header */}
        <div className={`${styles.wizardHeader} px-4 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 shrink-0`}>
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className={`${styles.headerBadge} shrink-0`}>
              <CreditCard className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className={`${styles.headerTitle} font-serif text-base sm:text-lg font-bold tracking-wide truncate`}>
                Create New Loan
              </h2>
              <p className={`${styles.headerSubtitle} text-[11px] sm:text-xs truncate`}>
                Step {currentStep} of 6 —{' '}
                {currentStep === 1
                  ? 'Borrower Details'
                  : currentStep === 2
                  ? 'Loan Amount & Terms'
                  : currentStep === 3
                  ? (isChequeMode ? 'Cheque Details' : `${paymentThrough.trim().replace(/_/g, ' ') || 'EMI Payment'} Schedule`)
                  : currentStep === 4
                  ? 'Funding Companies'
                  : currentStep === 5
                  ? 'EMI Schedule'
                  : 'Review & Save'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            aria-label="Close Create New Loan modal"
            className={`${styles.closeBtn} p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0 btn-press`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress Stepper */}
        <div className={`${styles.stepperTrack} grid shrink-0 grid-cols-3 sm:grid-cols-6 text-[10px] sm:text-xs font-mono`}>
          {[
            { num: 1, label: '1. Borrower' },
            { num: 2, label: '2. Terms' },
            { num: 3, label: `3. ${isChequeMode ? 'Cheques' : paymentThrough.trim().replace(/_/g, ' ') || 'EMI Plan'}` },
            { num: 4, label: '4. Companies' },
            { num: 5, label: '5. Schedule' },
            { num: 6, label: '6. Review' },
          ].map((s) => {
            const isActive = currentStep === s.num;
            const isDone = currentStep > s.num;
            return (
              <div
                key={s.num}
                className={`${styles.stepCell} ${
                  isActive
                    ? styles.stepCellActive
                    : isDone
                    ? styles.stepCellDone
                    : styles.stepCellIdle
                } py-2 px-1.5 text-center leading-tight break-words min-w-0 select-none`}
              >
                {isDone ? `✓ ${s.label}` : s.label}
              </div>
            );
          })}
        </div>

        {/* Modal Body */}
        <div ref={wizardBodyRef} className={`${styles.wizardBody} p-3 sm:p-4 space-y-3`}>
          {currentStep === 1 && (
            <BorrowerStep
              customers={customers}
              selectedCustomerId={selectedCustomerId}
              setSelectedCustomerId={setSelectedCustomerId}
              customerSearch={customerSearch}
              setCustomerSearch={setCustomerSearch}
              isCreatingNewCustomer={isCreatingNewCustomer}
              setIsCreatingNewCustomer={setIsCreatingNewCustomer}
              newCustomerName={newCustomerName}
              setNewCustomerName={setNewCustomerName}
              newCustomerPlace={newCustomerPlace}
              setNewCustomerPlace={setNewCustomerPlace}
              newCustomerCodePrefix={newCustomerCodePrefix}
              setNewCustomerCodePrefix={setNewCustomerCodePrefix}
              newCustomerCodeValue={newCustomerCodeValue}
              setNewCustomerCodeValue={setNewCustomerCodeValue}
              loanCodePrefix={loanCodePrefix}
              setLoanCodePrefix={setLoanCodePrefix}
              loanCodeValue={loanCodeValue}
              setLoanCodeValue={setLoanCodeValue}
              openingBalance={openingBalance}
              setOpeningBalance={setOpeningBalance}
              openingBalanceType={openingBalanceType}
              setOpeningBalanceType={setOpeningBalanceType}
            />
          )}

          {currentStep === 2 && (
            <TermsStep
              totalAmount={totalAmount}
              setTotalAmount={setTotalAmount}
              includeTotalAmount={includeTotalAmount}
              setIncludeTotalAmount={setIncludeTotalAmount}
              setIsOpeningBalanceOnly={setIsOpeningBalanceOnly}
              disbursedAmount={disbursedAmount}
              setDisbursedAmount={setDisbursedAmount}
              interestAmount={interestAmount}
              setInterestAmount={setInterestAmount}
              includeInterest={includeInterest}
              setIncludeInterest={setIncludeInterest}
              openingBalance={openingBalance}
              setOpeningBalance={setOpeningBalance}
              openingBalanceType={openingBalanceType}
              setOpeningBalanceType={setOpeningBalanceType}
              frequency={frequency}
              setFrequency={setFrequency}
              installmentCount={installmentCount}
              setInstallmentCount={setInstallmentCount}
              startDate={startDate}
              setStartDate={setStartDate}
              paymentThrough={paymentThrough}
              setPaymentThrough={handleTermsPaymentThroughChange}
            />
          )}

          {currentStep === 3 && (
            <ChequesStep
              rows={chequeRows}
              onChange={handleChequeRowsChange}
              onAddRow={addChequeRow}
              onRemoveRow={removeChequeRow}
              onClearEntries={clearChequeEntries}
              onBalanceLastEmi={handleBalanceStep3LastEmi}
              paymentThrough={paymentThrough}
              totalAmount={totalAmount}
              allocatedAmount={allocatedChequeAmount}
              emiScheduleTotal={step3EmiScheduleTotal}
              hasChequeDetails={hasChequeDetails}
              isValid={isChequeStepValid}
            />
          )}

          {currentStep === 4 && (
            <CompaniesStep
              companies={companies}
              selectedCompanyIds={selectedCompanyIds}
              setSelectedCompanyIds={setSelectedCompanyIds}
              selectedCompanies={selectedCompanies}
              splitMode={splitMode}
              setSplitMode={setSplitMode}
              companyPcts={companyPcts}
              setCompanyPcts={setCompanyPcts}
              companyManualAmounts={companyManualAmounts}
              setCompanyManualAmounts={setCompanyManualAmounts}
              totalAmount={totalAmount}
              isStep3Valid={isStep3Valid}
              splitTotalPercent={splitTotalPercent}
              splitTotalManualAmount={splitTotalManualAmount}
            />
          )}

          {currentStep === 5 && (
            <ScheduleStep
              scheduleRows={scheduleRows}
              setScheduleRows={handleScheduleRowsUpdate}
              selectedCompanies={selectedCompanies}
              companyPcts={companyPcts}
              generateInitialSchedule={generateInitialSchedule}
              rowBalances={rowBalances}
              handleRowAmountChange={handleRowAmountChange}
              handleCellSplitChange={handleCellSplitChange}
              scheduledTotal={scheduledTotal}
              totalAmount={totalAmount}
              isScheduledTotalBalanced={isScheduledTotalBalanced}
              isStep4Valid={isStep4Valid}
            />
          )}

          {currentStep === 6 && (
            <ReviewStep
              targetCustomer={targetCustomer}
              customerSearch={customerSearch}
              loanCode={[loanCodePrefix.trim(), loanCodeValue.trim()].filter(Boolean).join('-')}
              paymentThrough={paymentThrough}
              totalAmount={totalAmount}
              disbursedAmount={disbursedAmount}
              interestAmount={interestAmount}
              includeInterest={includeInterest}
              includeTotalAmount={includeTotalAmount}
              openingBalance={openingBalance}
              openingBalanceType={openingBalanceType}
              installmentCount={installmentCount}
              frequency={frequency}
              startDate={startDate}
              chequeRows={chequesToSave.filter(
                (row) => row.depositDate && row.amount > 0 && row.scheduleSeqNo !== null
              )}
              scheduleRows={scheduleRows}
              selectedCompanies={selectedCompanies}
              companyPcts={companyPcts}
              companyManualAmounts={companyManualAmounts}
              splitMode={splitMode}
            />
          )}
        </div>

        {/* Modal Footer Controls */}
        <div ref={wizardFooterRef} className={`${styles.wizardFooter} px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-nowrap items-center justify-between gap-2 shrink-0`}>
          {currentStep > 1 ? (
            <button
              type="button"
              onClick={() => setCurrentStep(currentStep - 1)}
              disabled={isSaving}
              className={`${styles.backBtn} px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap`}
            >
              <ChevronLeft className="w-4 h-4" /> Back
            </button>
          ) : (
            <div />
          )}

          <div className="flex flex-nowrap items-center justify-end gap-2 ml-auto shrink-0">

            {currentStep < 6 ? (
              <button
                ref={primaryActionBtnRef}
                type="button"
                onClick={handleNext}
                disabled={isCreatingBorrower ||
                  (currentStep === 3 && !isChequeStepValid) ||
                  (currentStep === 4 && !isStep3Valid) ||
                  (currentStep === 5 && !isStep4Valid)
                }
                className={`px-4 sm:px-5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap ${
                  isCreatingBorrower ||
                  (currentStep === 3 && !isChequeStepValid) ||
                  (currentStep === 4 && !isStep3Valid) ||
                  (currentStep === 5 && !isStep4Valid)
                    ? styles.nextBtnDisabled
                    : `${styles.nextBtn} cursor-pointer`
                }`}
              >
                {isCreatingBorrower ? 'Creating Borrower...' : 'Next Step'} {!isCreatingBorrower && <ChevronRight className="w-4 h-4" />}
              </button>
            ) : (
              <button
                ref={primaryActionBtnRef}
                type="button"
                onClick={handleFinalCreate}
                disabled={isSaving}
                className={`${styles.saveBtn} px-5 sm:px-6 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap`}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" /> Save Loan
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
};
