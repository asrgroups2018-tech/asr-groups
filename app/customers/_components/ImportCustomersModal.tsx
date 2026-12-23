'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { useApp } from '@/lib/store';
import {
  downloadNewCustomerExcelTemplate,
  parseNewCustomerExcelFile,
  ParsedNewCustomerRow,
  EditableCustomerDraft,
  revalidateImportedCustomerRow,
} from '@/lib/utils/customerImportExcel';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { COUNTRY_CODE_OPTIONS } from './customerFields';
import {
  Upload,
  Download,
  FileSpreadsheet,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  Users,
  Landmark,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  Edit3,
  Trash2,
  Check,
} from 'lucide-react';
import styles from './CustomersListView.module.css';

interface ImportCustomersModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface CustomerPreviewRowEditorProps {
  draft: EditableCustomerDraft;
  setDraft: React.Dispatch<React.SetStateAction<EditableCustomerDraft | null>>;
  onCancel: () => void;
  onSave: () => void;
}

const CustomerPreviewRowEditor: React.FC<CustomerPreviewRowEditorProps> = ({
  draft,
  setDraft,
  onCancel,
  onSave,
}) => {
  return (
    <div className="relative overflow-hidden rounded-xl border border-[#C5A059]/45 bg-[var(--surface)] shadow-[0_12px_32px_rgba(197,160,89,0.12)] p-3.5 sm:p-4 space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400" />

      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#C5A059]/15 border border-[#C5A059]/40 text-[#C5A059]">
            <Edit3 className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-extrabold font-mono uppercase tracking-wider text-[#C5A059]">
            Edit Row #{draft.rowNumber} Customer Details
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className={`${styles.actionBtnSecondary} px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            className={`${styles.actionBtnPrimary} px-3.5 py-1 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>Save &amp; Validate</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="min-w-0">
          <label className={styles.compactLabel}>Client Name *</label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft((d) => (d ? { ...d, name: e.target.value } : d))}
            placeholder="Full borrower name"
            className={`${styles.searchInput} ${styles.compactInput} font-semibold`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Code No</label>
          <input
            type="text"
            value={draft.codeNo}
            onChange={(e) => setDraft((d) => (d ? { ...d, codeNo: e.target.value } : d))}
            placeholder="e.g. TN-101"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Place / City</label>
          <input
            type="text"
            value={draft.place}
            onChange={(e) => setDraft((d) => (d ? { ...d, place: e.target.value } : d))}
            placeholder="e.g. CHENNAI"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Opening Balance (₹)</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={draft.closingBalance}
            onChange={(e) =>
              setDraft((d) =>
                d ? { ...d, closingBalance: Number(e.target.value) || 0 } : d
              )
            }
            placeholder="0"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Mobile Number</label>
          <div className={styles.detailPhoneSplit}>
            <CustomSelect
              value={draft.phoneCountryCode}
              options={COUNTRY_CODE_OPTIONS}
              onChange={(val) =>
                setDraft((d) => (d ? { ...d, phoneCountryCode: val } : d))
              }
              size="sm"
              buttonClassName="h-9 px-2 rounded-[0.625rem] text-xs font-mono"
              menuClassName="min-w-[180px]"
            />
            <input
              type="tel"
              value={draft.phone}
              onChange={(e) => setDraft((d) => (d ? { ...d, phone: e.target.value } : d))}
              placeholder="9876543210"
              className={`${styles.searchInput} ${styles.compactInput} font-mono`}
            />
          </div>
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Aadhaar Number</label>
          <input
            type="text"
            value={draft.aadhaarNumber}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, aadhaarNumber: e.target.value } : d))
            }
            placeholder="1234 5678 9012"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>PAN Card</label>
          <input
            type="text"
            value={draft.panNumber}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, panNumber: e.target.value.toUpperCase() } : d))
            }
            placeholder="ABCDE1234F"
            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Account Holder</label>
          <input
            type="text"
            value={draft.bankAccountName}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, bankAccountName: e.target.value } : d))
            }
            placeholder="Passbook holder name"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Bank Name</label>
          <input
            type="text"
            value={draft.bankName}
            onChange={(e) => setDraft((d) => (d ? { ...d, bankName: e.target.value } : d))}
            placeholder="e.g. HDFC Bank, SBI"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Branch Name</label>
          <input
            type="text"
            value={draft.bankBranch}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, bankBranch: e.target.value } : d))
            }
            placeholder="Branch name"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Bank Account Number</label>
          <input
            type="text"
            value={draft.bankAccountNumber}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, bankAccountNumber: e.target.value } : d))
            }
            placeholder="Account number"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>IFSC Code</label>
          <input
            type="text"
            value={draft.ifscCode}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, ifscCode: e.target.value.toUpperCase() } : d))
            }
            placeholder="HDFC0001234"
            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>MICR Code</label>
          <input
            type="text"
            value={draft.micrCode}
            onChange={(e) => setDraft((d) => (d ? { ...d, micrCode: e.target.value } : d))}
            placeholder="600240002"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>UPI ID</label>
          <input
            type="text"
            value={draft.upiId}
            onChange={(e) => setDraft((d) => (d ? { ...d, upiId: e.target.value } : d))}
            placeholder="client@okicici"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Full Address</label>
          <input
            type="text"
            value={draft.address}
            onChange={(e) => setDraft((d) => (d ? { ...d, address: e.target.value } : d))}
            placeholder="Door no, street, city, PIN"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div className="min-w-0">
          <label className={styles.compactLabel}>Notes</label>
          <input
            type="text"
            value={draft.notes}
            onChange={(e) => setDraft((d) => (d ? { ...d, notes: e.target.value } : d))}
            placeholder="Guarantor or reminders"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>
      </div>
    </div>
  );
};

interface CustomerPreviewDropdownProps {
  row: ParsedNewCustomerRow;
}

const CustomerPreviewDropdown: React.FC<CustomerPreviewDropdownProps> = ({ row }) => {
  return (
    <div className="relative overflow-hidden rounded-xl border border-[#C5A059]/35 bg-[var(--surface)] shadow-[0_8px_24px_rgba(15,23,42,0.08)] p-3.5 space-y-3 animate-in fade-in slide-in-from-top-1 duration-150">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400 opacity-75" />

      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
        <span className="text-[11px] font-mono font-extrabold uppercase tracking-wider text-[#C5A059]">
          Row #{row.rowNumber} Complete Preview · Contact, KYC &amp; Bank
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/45 p-2.5 space-y-1">
          <div className="text-[10px] font-mono font-bold uppercase text-slate-400">
            Contact &amp; Address
          </div>
          <div>
            <span className="text-slate-400">Mobile:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">
              {row.phone ? `${row.phoneCountryCode || '+91'} ${row.phone}` : '-'}
            </span>
          </div>
          <div>
            <span className="text-slate-400">Place / City:</span>{' '}
            <span className="font-semibold text-slate-900">{row.place || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400">Code No:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">{row.codeNo || '-'}</span>
          </div>
          <div className="break-words">
            <span className="text-slate-400">Address:</span>{' '}
            <span className="text-slate-700">{row.address || '-'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/45 p-2.5 space-y-1">
          <div className="text-[10px] font-mono font-bold uppercase text-slate-400">
            Bank Account &amp; UPI
          </div>
          <div>
            <span className="text-slate-400">Holder:</span>{' '}
            <span className="font-semibold text-slate-900">{row.bankAccountName || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400">Bank:</span>{' '}
            <span className="font-semibold text-slate-900">
              {[row.bankName, row.bankBranch].filter(Boolean).join(' · ') || '-'}
            </span>
          </div>
          <div>
            <span className="text-slate-400">A/c No:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">{row.bankAccountNumber || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400">IFSC / MICR:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">
              {[row.ifscCode, row.micrCode].filter(Boolean).join(' / ') || '-'}
            </span>
          </div>
          <div>
            <span className="text-slate-400">UPI:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">{row.upiId || '-'}</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/45 p-2.5 space-y-1">
          <div className="text-[10px] font-mono font-bold uppercase text-slate-400">
            KYC &amp; Notes
          </div>
          <div>
            <span className="text-slate-400">Aadhaar:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">{row.aadhaarNumber || '-'}</span>
          </div>
          <div>
            <span className="text-slate-400">PAN Card:</span>{' '}
            <span className="font-mono font-semibold text-slate-900">{row.panNumber || '-'}</span>
          </div>
          <div className="break-words">
            <span className="text-slate-400">Notes:</span>{' '}
            <span className="text-slate-700">{row.notes || '-'}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export const ImportCustomersModal: React.FC<ImportCustomersModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { customers, createCustomer, showToast } = useApp();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const selectAllValidRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'UPLOAD' | 'REVIEW' | 'IMPORTING' | 'DONE'>('UPLOAD');
  const [fileName, setFileName] = useState('');
  const [isDragActive, setIsDragActive] = useState(false);
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [isParsing, setIsParsing] = useState(false);

  const [parsedRows, setParsedRows] = useState<ParsedNewCustomerRow[]>([]);
  const [selectedRowNumbers, setSelectedRowNumbers] = useState<Set<number>>(new Set());
  const [expandedRowNumbers, setExpandedRowNumbers] = useState<Set<number>>(new Set());
  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditableCustomerDraft | null>(null);

  const [progressCount, setProgressCount] = useState({ current: 0, total: 0 });
  const [importSummary, setImportSummary] = useState({ created: 0 });

  const resetState = () => {
    setStep('UPLOAD');
    setFileName('');
    setParsedRows([]);
    setSelectedRowNumbers(new Set());
    setExpandedRowNumbers(new Set());
    setEditingRowNumber(null);
    setEditDraft(null);
    setProgressCount({ current: 0, total: 0 });
    setImportSummary({ created: 0 });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (step === 'IMPORTING') return;
    resetState();
    onClose();
  };

  const revalidateBatch = (
    rows: ParsedNewCustomerRow[],
    preferredSelected?: Set<number>
  ): { nextRows: ParsedNewCustomerRow[]; nextSelected: Set<number> } => {
    const seenNames = new Set<string>();
    const seenCodes = new Set<string>();
    const nextRows = rows.map((row) => {
      const draft: EditableCustomerDraft = {
        rowNumber: row.rowNumber,
        name: row.name,
        codeNo: row.codeNo || '',
        place: row.place || '',
        phoneCountryCode: row.phoneCountryCode || '+91',
        phone: row.phone || '',
        closingBalance: row.closingBalance,
        address: row.address || '',
        aadhaarNumber: row.aadhaarNumber || '',
        panNumber: row.panNumber || '',
        bankAccountName: row.bankAccountName || '',
        bankName: row.bankName || '',
        bankBranch: row.bankBranch || '',
        bankAccountNumber: row.bankAccountNumber || '',
        ifscCode: row.ifscCode || '',
        micrCode: row.micrCode || '',
        upiId: row.upiId || '',
        notes: row.notes || '',
      };
      const updated = revalidateImportedCustomerRow(draft, customers, seenNames, seenCodes);
      if (updated.name) seenNames.add(updated.name.toUpperCase());
      if (updated.codeNo) seenCodes.add(updated.codeNo.toUpperCase());
      return updated;
    });

    const baseSelected = preferredSelected ?? selectedRowNumbers;
    const nextSelected = new Set<number>();
    nextRows.forEach((r) => {
      if (r.isValid && baseSelected.has(r.rowNumber)) {
        nextSelected.add(r.rowNumber);
      }
    });

    return { nextRows, nextSelected };
  };

  const validRows = useMemo(() => parsedRows.filter((r) => r.isValid), [parsedRows]);
  const invalidRows = useMemo(() => parsedRows.filter((r) => !r.isValid), [parsedRows]);
  const selectedValidRows = useMemo(
    () => validRows.filter((r) => selectedRowNumbers.has(r.rowNumber)),
    [validRows, selectedRowNumbers]
  );

  const allValidSelected =
    validRows.length > 0 && validRows.every((r) => selectedRowNumbers.has(r.rowNumber));
  const someValidSelected =
    validRows.some((r) => selectedRowNumbers.has(r.rowNumber)) && !allValidSelected;

  useEffect(() => {
    if (selectAllValidRef.current) {
      selectAllValidRef.current.indeterminate = someValidSelected;
    }
  }, [someValidSelected]);

  useEffect(() => {
    if (step !== 'DONE') return;
    const timer = window.setTimeout(() => {
      resetState();
      onClose();
    }, 1100);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (!isOpen) return null;

  const handleDownloadTemplate = async () => {
    if (isDownloadingTemplate) return;
    setIsDownloadingTemplate(true);
    try {
      await downloadNewCustomerExcelTemplate(customers);
      showToast(
        'Template Downloaded',
        'Includes 2 live borrower examples & guide for easy entry.',
        'success'
      );
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const processExcelFile = async (file: File) => {
    setIsParsing(true);
    setFileName(file.name);
    try {
      const rows = await parseNewCustomerExcelFile(file, customers);
      if (rows.length === 0) {
        showToast(
          'No Customer Rows Found',
          'Download the template first, fill new rows under the green line, and upload.',
          'warning'
        );
        return;
      }
      setParsedRows(rows);
      setSelectedRowNumbers(new Set(rows.filter((r) => r.isValid).map((r) => r.rowNumber)));
      setStep('REVIEW');
    } catch (err) {
      showToast(
        'Upload Failed',
        err instanceof Error ? err.message : 'Unable to read this Excel file.',
        'error'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processExcelFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) await processExcelFile(file);
  };

  const toggleAllValidRows = () => {
    if (allValidSelected) {
      setSelectedRowNumbers(new Set());
    } else {
      setSelectedRowNumbers(new Set(validRows.map((r) => r.rowNumber)));
    }
  };

  const toggleRowSelection = (row: ParsedNewCustomerRow) => {
    if (!row.isValid) return;
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(row.rowNumber)) next.delete(row.rowNumber);
      else next.add(row.rowNumber);
      return next;
    });
  };

  const toggleExpandRow = (rowNumber: number) => {
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const startEditingRow = (row: ParsedNewCustomerRow) => {
    setEditingRowNumber(row.rowNumber);
    setEditDraft({
      rowNumber: row.rowNumber,
      name: row.name,
      codeNo: row.codeNo || '',
      place: row.place || '',
      phoneCountryCode: row.phoneCountryCode || '+91',
      phone: row.phone || '',
      closingBalance: row.closingBalance,
      address: row.address || '',
      aadhaarNumber: row.aadhaarNumber || '',
      panNumber: row.panNumber || '',
      bankAccountName: row.bankAccountName || '',
      bankName: row.bankName || '',
      bankBranch: row.bankBranch || '',
      bankAccountNumber: row.bankAccountNumber || '',
      ifscCode: row.ifscCode || '',
      micrCode: row.micrCode || '',
      upiId: row.upiId || '',
      notes: row.notes || '',
    });
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(row.rowNumber);
      return next;
    });
  };

  const handleSaveRowEdit = () => {
    if (!editDraft) return;
    const replaced = parsedRows.map((r) =>
      r.rowNumber === editDraft.rowNumber
        ? revalidateImportedCustomerRow(editDraft, customers)
        : r
    );
    const desired = new Set(selectedRowNumbers);
    desired.add(editDraft.rowNumber);
    const { nextRows, nextSelected } = revalidateBatch(replaced, desired);
    setParsedRows(nextRows);
    setSelectedRowNumbers(nextSelected);
    setEditingRowNumber(null);
    setEditDraft(null);
  };

  const handleDeletePreviewRow = (rowNumber: number) => {
    const remaining = parsedRows.filter((r) => r.rowNumber !== rowNumber);
    const { nextRows, nextSelected } = revalidateBatch(remaining);
    setParsedRows(nextRows);
    setSelectedRowNumbers(nextSelected);
    if (editingRowNumber === rowNumber) {
      setEditingRowNumber(null);
      setEditDraft(null);
    }
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(rowNumber);
      return next;
    });
  };

  const handleCommitImport = async () => {
    if (selectedValidRows.length === 0) {
      showToast('Nothing Selected', 'Select at least 1 valid customer row to import.', 'warning');
      return;
    }

    setStep('IMPORTING');
    setProgressCount({ current: 0, total: selectedValidRows.length });

    let createdCount = 0;
    for (let i = 0; i < selectedValidRows.length; i++) {
      const row = selectedValidRows[i];
      setProgressCount({ current: i + 1, total: selectedValidRows.length });
      const created = await createCustomer({
        name: row.name,
        codeNo: row.codeNo,
        place: row.place,
        phoneCountryCode: row.phoneCountryCode,
        phone: row.phone,
        closingBalance: row.closingBalance,
        address: row.address,
        aadhaarNumber: row.aadhaarNumber,
        panNumber: row.panNumber,
        bankAccountName: row.bankAccountName,
        bankName: row.bankName,
        bankBranch: row.bankBranch,
        bankAccountNumber: row.bankAccountNumber,
        ifscCode: row.ifscCode,
        micrCode: row.micrCode,
        upiId: row.upiId,
        notes: row.notes,
      });
      if (created) createdCount += 1;
    }

    setImportSummary({ created: createdCount });
    setStep('DONE');
  };

  return (
    <ModalFrame
      onClose={handleClose}
      dismissible={step !== 'IMPORTING'}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className={`${styles.customersSurface} relative rounded-2xl w-full max-w-5xl max-h-[92dvh] overflow-hidden flex flex-col motion-modal border border-[#C5A059]/40 shadow-[0_24px_70px_rgba(0,0,0,0.55),0_0_36px_rgba(197,160,89,0.14)]`}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />

        {/* Header */}
        <div className={`${styles.customersHeader} px-4 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 border-b border-slate-200/20 shrink-0`}>
          <div className={styles.headerAccent} />
          <div className="relative z-10 flex items-center gap-3 pl-2 min-w-0">
            <div className={`${styles.headerBadge} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-950 font-serif truncate">
                Import Customers from Excel (.xlsx / .xls)
              </h2>
              <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                Simple guided template · Preview KYC &amp; bank details, edit or delete before saving
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={step === 'IMPORTING'}
            className="relative z-10 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
            aria-label="Close Excel Customer Import"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto overflow-x-hidden flex-1 min-h-0 space-y-3">
          {step === 'UPLOAD' && (
            <div className="space-y-3">
              {/* Step 1 Hero Card */}
              <div className="group relative overflow-hidden rounded-2xl border border-[#C5A059]/40 bg-gradient-to-r from-[#701A35]/12 via-[#C5A059]/8 to-emerald-500/8 px-3.5 py-3 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-300 hover:border-[#C5A059]/75 hover:shadow-[0_0_28px_rgba(197,160,89,0.18)]">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400 opacity-85" />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#C5A059]">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35">
                      <Sparkles className="w-3 h-3 text-[#C5A059]" />
                    </span>
                    <span>Step 1 · Download Easy Customer Excel Template</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Includes plain-English guides and <strong className="text-slate-900">{customers.length} registered borrower</strong> references so names never conflict.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={isDownloadingTemplate}
                  className={`${styles.exportExcelBtn} px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer hover:shadow-[0_0_22px_rgba(16,185,129,0.35)] hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-50 whitespace-nowrap`}
                >
                  {isDownloadingTemplate ? (
                    <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 text-emerald-500" />
                  )}
                  <span>{isDownloadingTemplate ? 'Generating...' : 'Download Excel Template'}</span>
                </button>
              </div>

              {/* Step 2 Interactive Dropzone */}
              <label
                htmlFor={fileInputId}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragActive(true);
                }}
                onDragLeave={() => setIsDragActive(false)}
                onDrop={handleDrop}
                className={`group relative overflow-hidden block rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center cursor-pointer transition-all duration-300 ${
                  isDragActive
                    ? 'scale-[1.01] border-[#C5A059] bg-amber-500/12 shadow-[0_0_38px_rgba(197,160,89,0.28)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-muted)]/35 hover:border-[#C5A059]/80 hover:bg-amber-500/6 hover:shadow-[0_0_30px_rgba(197,160,89,0.16)]'
                }`}
              >
                <div className="pointer-events-none absolute -top-14 left-1/2 -translate-x-1/2 w-60 h-28 rounded-full bg-[#C5A059]/10 blur-2xl opacity-60 group-hover:opacity-100 transition-opacity duration-300" />
                <input
                  id={fileInputId}
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  onChange={handleFileChange}
                  className="sr-only"
                />
                <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-[#701A35]/20 to-[#C5A059]/15 border border-[#C5A059]/45 text-[#C5A059] shadow-[0_0_18px_rgba(197,160,89,0.18)] group-hover:scale-110 group-hover:shadow-[0_0_26px_rgba(197,160,89,0.34)] flex items-center justify-center mx-auto mb-2.5 transition-all duration-300">
                  {isParsing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </div>
                <p className="relative text-sm font-bold text-slate-900 font-serif">
                  {isParsing ? 'Reading Excel workbook...' : 'Step 2 · Click or Drop Filled Excel File'}
                </p>
                <p className="relative text-[11px] font-mono text-slate-500 mt-1">
                  Accepts .xlsx and .xls workbooks · Review, tick, edit, or delete before saving
                </p>
              </label>

              {/* Highlight Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C5A059]/65 hover:shadow-[0_0_22px_rgba(197,160,89,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C5A059] to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#C5A059]">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35">
                      <Users className="w-3 h-3" />
                    </span>
                    <span>1. Identity &amp; Balance</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Sets Client Name, optional Code No, Place / City, and Opening Balance cleanly.
                  </p>
                </div>

                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-400/65 hover:shadow-[0_0_22px_rgba(99,102,241,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-indigo-400 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-indigo-400">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-indigo-500/15 border border-indigo-400/35">
                      <ShieldCheck className="w-3 h-3" />
                    </span>
                    <span>2. Tickbox, Edit &amp; Delete</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Tick rows to import, fix duplicate names/codes inline, or delete rows before saving.
                  </p>
                </div>

                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400/65 hover:shadow-[0_0_22px_rgba(16,185,129,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-500/35">
                      <Landmark className="w-3 h-3" />
                    </span>
                    <span>3. Bank, KYC &amp; Notes</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Imports Mobile, Address, Aadhaar, PAN, Bank Account, IFSC, MICR, UPI, and Notes.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 'REVIEW' && (
            <div className="space-y-3">
              {/* Summary Strip */}
              <div className="relative overflow-hidden flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-2xl border border-[#C5A059]/40 bg-gradient-to-r from-[#701A35]/10 via-[#C5A059]/8 to-transparent">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400 opacity-80" />
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-500/10 border border-slate-400/25 font-bold text-slate-800">
                    {fileName}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 font-bold">
                    {selectedValidRows.length} / {validRows.length} Selected
                  </span>
                  {invalidRows.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 font-bold">
                      {invalidRows.length} Wrong Entry
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="md:hidden text-[10px] font-mono text-slate-400">
                    ← Swipe table →
                  </span>
                  <button
                    type="button"
                    onClick={resetState}
                    className={`${styles.actionBtnSecondary} px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>New File</span>
                  </button>
                </div>
              </div>

              {parsedRows.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border)] p-10 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-900">All preview rows were removed</p>
                  <button
                    type="button"
                    onClick={resetState}
                    className={`${styles.actionBtnPrimary} px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer`}
                  >
                    Upload Another Excel File
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Unified Excel Box-Grid Preview Table (Desktop & Mobile) */}
                  <div className={styles.boxGridContainer}>
                    <table className={styles.excelTable}>
                      <colgroup>
                        <col style={{ width: '4%' }} />
                        <col style={{ width: '12%' }} />
                        <col style={{ width: '25%' }} />
                        <col style={{ width: '14%' }} />
                        <col style={{ width: '14%' }} />
                        <col style={{ width: '21%' }} />
                        <col style={{ width: '10%' }} />
                      </colgroup>
                      <thead>
                        <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider select-none`}>
                          <th
                            onClick={validRows.length > 0 ? toggleAllValidRows : undefined}
                            className={`${styles.excelTh} ${styles.excelCheckboxTh} ${
                              validRows.length > 0 ? `${styles.excelThSortable} cursor-pointer` : ''
                            }`}
                          >
                            <input
                              ref={selectAllValidRef}
                              type="checkbox"
                              checked={allValidSelected}
                              disabled={validRows.length === 0}
                              onChange={toggleAllValidRows}
                              onClick={(e) => e.stopPropagation()}
                              aria-label="Select all valid customers to import"
                              className={styles.excelCheckbox}
                            />
                          </th>
                          <th className={`${styles.excelTh} text-center`}>Code No</th>
                          <th className={`${styles.excelTh} text-left`}>Customer Name</th>
                          <th className={`${styles.excelTh} text-left`}>Place / City</th>
                          <th className={`${styles.excelTh} text-right`}>Opening Bal</th>
                          <th className={`${styles.excelTh} text-left`}>Status</th>
                          <th className={`${styles.excelTh} text-center`}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedRows.map((row) => {
                          const isChecked = row.isValid && selectedRowNumbers.has(row.rowNumber);
                          const isExpanded = expandedRowNumbers.has(row.rowNumber);
                          const isEditingRow =
                            editingRowNumber === row.rowNumber && editDraft !== null;

                          return (
                            <React.Fragment key={row.rowNumber}>
                              <tr
                                onClick={() => toggleExpandRow(row.rowNumber)}
                                className={`${styles.excelRow} ${
                                  isChecked ? styles.excelRowSelected : ''
                                } ${row.isValid ? '' : 'opacity-90'} cursor-pointer`}
                              >
                                <td
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleRowSelection(row);
                                  }}
                                  className={`${styles.excelTd} ${styles.excelRowFirstTd} ${styles.excelCheckboxTd} ${
                                    row.isValid ? 'cursor-pointer' : 'cursor-not-allowed'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={!row.isValid}
                                    onChange={() => toggleRowSelection(row)}
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label={`Select row ${row.rowNumber}`}
                                    className={styles.excelCheckbox}
                                  />
                                </td>

                                <td className={`${styles.excelTd} text-center`}>
                                  {row.codeNo ? (
                                    <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-amber-500/12 border border-amber-500/28 text-[#701A35] inline-block">
                                      {row.codeNo}
                                    </span>
                                  ) : (
                                    <span className="text-xs font-mono text-slate-400">—</span>
                                  )}
                                </td>

                                <td className={styles.excelTd}>
                                  <div className="flex items-start gap-1.5 min-w-0">
                                    <span
                                      className={`p-0.5 text-slate-400 transition-transform duration-200 shrink-0 mt-0.5 ${
                                        isExpanded ? 'rotate-90 text-[#C5A059]' : ''
                                      }`}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      ) : (
                                        <ChevronRight className="w-3.5 h-3.5" />
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-bold text-xs text-slate-900 break-words">
                                        {row.name || '—'}
                                      </div>
                                      <div className="text-[10px] font-mono text-slate-400">
                                        Row #{row.rowNumber}
                                        {row.panNumber ? ` · PAN ${row.panNumber}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className={`${styles.excelTd} text-xs font-medium text-slate-700`}>
                                  {row.place || '—'}
                                </td>

                                <td className={`${styles.excelTd} text-right font-mono text-xs font-bold`}>
                                  ₹{row.closingBalance.toLocaleString('en-IN')}
                                </td>

                                <td className={styles.excelTd}>
                                  {row.isValid ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      <span>{isChecked ? 'Valid · Selected' : 'Valid · Skipped'}</span>
                                    </span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      {row.errors.map((err, idx) => (
                                        <div
                                          key={idx}
                                          className="inline-flex items-start gap-1 text-[11px] text-rose-500 font-medium"
                                        >
                                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                          <span>{err}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>

                                <td
                                  className={`${styles.excelTd} text-center`}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => startEditingRow(row)}
                                      className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer`}
                                      title="Edit Row & Fix Mistakes"
                                      aria-label={`Edit row ${row.rowNumber}`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePreviewRow(row.rowNumber)}
                                      className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                                      title="Delete Row from Import"
                                      aria-label={`Delete row ${row.rowNumber}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {isEditingRow && editDraft && (
                                <tr>
                                  <td colSpan={7} className="p-2 sm:p-3 bg-[var(--surface-muted)]/55">
                                    <div className="sticky left-2 w-[calc(100vw-4.5rem)] md:static md:w-full">
                                      <CustomerPreviewRowEditor
                                        draft={editDraft}
                                        setDraft={setEditDraft}
                                        onCancel={() => {
                                          setEditingRowNumber(null);
                                          setEditDraft(null);
                                        }}
                                        onSave={handleSaveRowEdit}
                                      />
                                    </div>
                                  </td>
                                </tr>
                              )}

                              {isExpanded && !isEditingRow && (
                                <tr>
                                  <td colSpan={7} className="p-2 sm:p-3 bg-[var(--surface-muted)]/55">
                                    <div className="sticky left-2 w-[calc(100vw-4.5rem)] md:static md:w-full">
                                      <CustomerPreviewDropdown row={row} />
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'IMPORTING' && (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-10 h-10 text-[#C5A059] animate-spin mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Saving Selected Customers to Database ({progressCount.current} of {progressCount.total})
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Creating borrower profiles, contact KYC, and bank accounts...
                </p>
              </div>
            </div>
          )}

          {step === 'DONE' && (
            <div className="py-10 text-center space-y-3 animate-in zoom-in-95 duration-200">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 shadow-[0_0_24px_rgba(16,185,129,0.28)] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 font-serif">
                  Customers Imported Successfully
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Saved <strong className="text-slate-900">{importSummary.created}</strong> borrower{' '}
                  {importSummary.created === 1 ? 'profile' : 'profiles'}.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 border-t border-slate-200/20 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
            {step === 'REVIEW'
              ? 'Click any row to inspect KYC & bank info; tick rows you want to import.'
              : 'All customers save directly into the database.'}
          </span>

          <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
            {step === 'DONE' ? (
              <button
                type="button"
                onClick={handleClose}
                className={`${styles.actionBtnPrimary} px-5 py-2 rounded-xl text-xs font-extrabold cursor-pointer`}
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={step === 'IMPORTING'}
                  className={`${styles.actionBtnSecondary} px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-45`}
                >
                  Cancel
                </button>
                {step === 'REVIEW' && (
                  <button
                    type="button"
                    onClick={handleCommitImport}
                    disabled={selectedValidRows.length === 0}
                    className={`${styles.actionBtnPrimary} px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      Import {selectedValidRows.length}{' '}
                      {selectedValidRows.length === 1 ? 'Selected Customer' : 'Selected Customers'}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
};
