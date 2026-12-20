'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';

import React, { useState, useEffect, useMemo } from 'react';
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
  // Track whether we've already done the one-time default company seed for this modal session.
  // Using a ref (not state) so toggling it doesn't cause a re-render loop.
  const hasSeededCompanies = React.useRef(false);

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
      // Reset the seed flag so defaults are applied fresh each time the modal opens
      hasSeededCompanies.current = false;
    }
  }, [isOpen]);

  // Companies can arrive after the modal has opened. Seed the default split
  // once per modal session. Using a ref flag prevents re-seeding when the user
  // manually clears or unchecks companies (which would drop length back to 0).
  useEffect(() => {
    if (!isOpen || hasSeededCompanies.current || companies.length === 0) return;

    const activeAsr = companies.filter((c) => !c.isOutsideParty && c.isActive !== false);
    const ids = activeAsr.slice(0, 3).map((c) => c.id);
    if (ids.length === 0) return;

    const initialPcts: Record<string, number> = {};
    if (ids.length === 1) initialPcts[ids[0]] = 100;
    else if (ids.length === 2) {
      initialPcts[ids[0]] = 50;
      initialPcts[ids[1]] = 50;
    } else {
      initialPcts[ids[0]] = 50;
      initialPcts[ids[1]] = 30;
      initialPcts[ids[2]] = 20;
    }
    setSelectedCompanyIds(ids);
    setCompanyPcts(initialPcts);
    // Mark as seeded — further changes (clear all, uncheck) won't re-trigger
    hasSeededCompanies.current = true;
  }, [companies, isOpen]);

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

  // Generate initial Step 4 Schedule from Step 2 & 3
  const generateInitialSchedule = () => {
    const rows: ScheduleStepRow[] = [];
    const count = installmentCount > 0 ? installmentCount : 1;
    const equalEmi = Math.round(totalAmount / count);

    for (let i = 0; i < count; i++) {
      const d = parseDateString(startDate) || new Date();
      if (frequency === 'Weekly') {
        d.setDate(d.getDate() + i * 7);
      } else if (frequency === 'Bi-Weekly') {
        d.setDate(d.getDate() + i * 14);
      } else {
        d.setMonth(d.getMonth() + i);
      }
      const dueDate = toIsoDate(d);

      const splits: Record<string, number> = {};
      let allocated = 0;

      selectedCompanies.forEach((c, cIdx) => {
        const pct =
          splitMode === 'PERCENT'
            ? companyPcts[c.id] || 0
            : totalAmount > 0
            ? ((companyManualAmounts[c.id] || 0) / totalAmount) * 100
            : 0;

        if (cIdx === selectedCompanies.length - 1) {
          splits[c.shortCode] = equalEmi - allocated;
        } else {
          const cut = Math.round((equalEmi * pct) / 100);
          splits[c.shortCode] = cut;
          allocated += cut;
        }
      });

      const linkedCheque = chequeRows.find((c) => c.scheduleSeqNo === i + 1);
      const rowChq = linkedCheque?.chequeNumber?.trim() ||
        (i === 0 ? (chequeNumber.trim() || chequeRows[0]?.chequeNumber?.trim() || undefined) : undefined);

      rows.push({
        seqNo: i + 1,
        dueDate,
        amountDue: equalEmi,
        companySplits: splits,
        chqNo: rowChq,
        paymentThrough: i === 0 ? paymentThrough : '',
        depositDate: i === 0 ? depositDate : '',
        registerCode: i === 0 ? registerCode : '',
        borrowerCode: i === 0 ? borrowerCode : '',
      });
    }

    // Adjust last installment so sum of rows equals totalAmount
    const currentSum = rows.reduce((s, r) => s + r.amountDue, 0);
    const diff = totalAmount - currentSum;
    if (diff !== 0 && rows.length > 0) {
      const lastRow = rows[rows.length - 1];
      lastRow.amountDue += diff;
      let lastAlloc = 0;
      selectedCompanies.forEach((c, cIdx) => {
        const pct =
          splitMode === 'PERCENT'
            ? companyPcts[c.id] || 0
            : totalAmount > 0
            ? ((companyManualAmounts[c.id] || 0) / totalAmount) * 100
            : 0;
        if (cIdx === selectedCompanies.length - 1) {
          lastRow.companySplits[c.shortCode] = lastRow.amountDue - lastAlloc;
        } else {
          const cut = Math.round((lastRow.amountDue * pct) / 100);
          lastRow.companySplits[c.shortCode] = cut;
          lastAlloc += cut;
        }
      });
    }

    setScheduleRows(rows);
  };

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
  const chequesToSave = chequeRows.filter((row) => row.chequeNumber.trim());
  const hasChequeDetails = chequesToSave.length > 0;
  const allocatedChequeAmount = chequesToSave.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const areChequeRowsComplete = chequesToSave.every((row) => row.depositDate && row.amount > 0);
  const areChequeRowsLinked = chequesToSave.every((row) => row.scheduleSeqNo !== null);
  const chequeScheduleSeqNos = chequesToSave.map((row) => row.scheduleSeqNo);
  const hasDuplicateChequeScheduleLinks =
    new Set(chequeScheduleSeqNos).size !== chequeScheduleSeqNos.length;
  const isChequeStepValid =
    (paymentThrough.toUpperCase() !== 'CHEQUE' && !hasChequeDetails) ||
    (areChequeRowsComplete &&
      areChequeRowsLinked &&
      !hasDuplicateChequeScheduleLinks &&
      allocatedChequeAmount <= totalAmount + 1);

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
        };
      });
      const extraRows = currentRows.filter((row) => row.isCustom);
      return [...nextRows, ...extraRows];
    });
  };

  const prepareChequeRowsFromTerms = (amount = totalAmount) => {
    prepareChequeRows(getTermsSchedule(amount));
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
    if (val.toUpperCase() !== 'CHEQUE') {
      setChequeNumber('');
      setRegisterCode('');
      setBorrowerCode('');
      setChequeRows((prev) => prev.map((row) => ({ ...row, chequeNumber: '', depositDate: '', isUsed: false })));
    }
  };

  const handleChequeRowsChange = (nextRows: LoanChequeRow[]) => {
    setChequeRows(nextRows);
    const firstRow = nextRows.find((r) => r.scheduleSeqNo === 1) || nextRows[0];
    if (firstRow) {
      setChequeNumber(firstRow.chequeNumber || '');
      setDepositDate(firstRow.depositDate || '');
    }
  };

  const clearChequeEntries = () => {
    setChequeNumber('');
    setDepositDate('');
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

  // Handle row amount change -> recalculates that row's company cells automatically
  const handleRowAmountChange = (seqNo: number, newAmt: number) => {
    setScheduleRows((prev) =>
      prev.map((row) => {
        if (row.seqNo !== seqNo) return row;
        const newSplits: Record<string, number> = {};
        let allocated = 0;

        selectedCompanies.forEach((c, cIdx) => {
          const pct =
            splitMode === 'PERCENT'
              ? companyPcts[c.id] || 0
              : totalAmount > 0
              ? ((companyManualAmounts[c.id] || 0) / totalAmount) * 100
              : 0;

          if (cIdx === selectedCompanies.length - 1) {
            newSplits[c.shortCode] = newAmt - allocated;
          } else {
            const cut = Math.round((newAmt * pct) / 100);
            newSplits[c.shortCode] = cut;
            allocated += cut;
          }
        });

        return {
          ...row,
          amountDue: newAmt,
          companySplits: newSplits,
        };
      })
    );
  };

  // Handle manual per-cell company amount override
  const handleCellSplitChange = (seqNo: number, compCode: string, newAmt: number) => {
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
      prepareChequeRowsFromTerms();
      setCurrentStep(3);
    } else if (currentStep === 3) {
      if (!isChequeStepValid) {
        showToast(
          'Cheque Details Incomplete',
          'For each cheque number entered, add a deposit date and positive amount, and link it to a unique EMI. Blank cheque-number rows are skipped, and entered amounts cannot exceed the loan total.',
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
      generateInitialSchedule();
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
        const pct =
          splitMode === 'PERCENT'
            ? companyPcts[c.id] || 0
            : totalAmount > 0
            ? ((companyManualAmounts[c.id] || 0) / totalAmount) * 100
            : 0;
        const amt =
          splitMode === 'MANUAL'
            ? companyManualAmounts[c.id] || 0
            : Math.round((totalAmount * pct) / 100);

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

  if (!isOpen) return null;

  const targetCustomer = customers.find((c) => c.id === selectedCustomerId);

  return (
    <ModalFrame onClose={handleClose} className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
      <div className={`${styles.wizardShell} w-full max-w-4xl rounded-2xl flex flex-col my-auto sm:my-6 overflow-hidden motion-modal max-h-[94dvh]`}>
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
                  ? 'Cheque Details'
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
            { num: 3, label: '3. Cheques' },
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
        <div className={`${styles.wizardBody} p-3 sm:p-4 space-y-3`}>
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
              depositDate={depositDate}
              setDepositDate={handleTermsDepositDateChange}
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
              totalAmount={totalAmount}
              allocatedAmount={allocatedChequeAmount}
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
              setScheduleRows={setScheduleRows}
              selectedCompanies={selectedCompanies}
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
              selectedCompanies={selectedCompanies}
              companyPcts={companyPcts}
              companyManualAmounts={companyManualAmounts}
            />
          )}
        </div>

        {/* Modal Footer Controls */}
        <div className={`${styles.wizardFooter} px-3.5 py-3 sm:px-5 sm:py-3.5 flex flex-nowrap items-center justify-between gap-2 shrink-0`}>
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

          <div className="flex flex-nowrap items-center justify-end gap-2 sm:gap-3 ml-auto shrink-0">
            <button
              type="button"
              onClick={handleClose}
              disabled={isSaving}
              className={`${styles.cancelBtn} px-3.5 py-2 rounded-xl text-xs font-semibold btn-press cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap transition-colors`}
            >
              Cancel
            </button>

            {currentStep < 6 ? (
              <button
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
