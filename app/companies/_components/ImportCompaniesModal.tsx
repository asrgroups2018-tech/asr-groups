'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { useApp } from '@/lib/store';
import {
  downloadNewCompanyExcelTemplate,
  parseNewCompanyExcelFile,
  ParsedNewCompanyRow,
  EditableCompanyDraft,
  revalidateImportedCompanyRow,
} from '@/lib/utils/companyImportExcel';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { COUNTRY_CODE_OPTIONS } from '@/app/customers/_components/customerFields';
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
  Building2,
  Landmark,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
  Edit3,
  Trash2,
  Check,
  Plus,
} from 'lucide-react';
import styles from './CompaniesListView.module.css';

interface ImportCompaniesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const OWNERSHIP_OPTIONS = [
  { value: 'internal', label: 'ASR GROUP Internal Entity', triggerLabel: 'ASR GROUP' },
  { value: 'outside', label: 'Outside-Party Syndicate', triggerLabel: 'Outside Party' },
];

const OPENING_TYPE_OPTIONS = [
  { value: 'DEBIT', label: 'Debit (Dr)', triggerLabel: 'Dr' },
  { value: 'CREDIT', label: 'Credit (Cr)', triggerLabel: 'Cr' },
];

interface CompanyPreviewRowEditorProps {
  draft: EditableCompanyDraft;
  setDraft: React.Dispatch<React.SetStateAction<EditableCompanyDraft | null>>;
  onCancel: () => void;
  onSave: () => void;
}

const CompanyPreviewRowEditor: React.FC<CompanyPreviewRowEditorProps> = ({
  draft,
  setDraft,
  onCancel,
  onSave,
}) => {
  const handleAddExtraBank = () => {
    setDraft((d) =>
      d
        ? {
            ...d,
            extraBankAccounts: [
              ...d.extraBankAccounts,
              {
                id: `bank-${Date.now()}-${d.extraBankAccounts.length + 1}`,
                label: '',
                bankAccountName: '',
                bankName: '',
                bankBranch: '',
                bankAccountNumber: '',
                ifscCode: '',
                micrCode: '',
                upiId: '',
              },
            ],
          }
        : d
    );
  };

  return (
    <div className="relative overflow-hidden rounded-xl border border-[#C5A059]/45 bg-[var(--surface)] shadow-[0_12px_32px_rgba(197,160,89,0.12)] p-3.5 sm:p-4 space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400" />

      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#C5A059]/15 border border-[#C5A059]/40 text-[#C5A059]">
            <Edit3 className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-extrabold font-mono uppercase tracking-wider text-[#C5A059]">
            Edit Row #{draft.rowNumber} Company Details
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
        <div>
          <label className={styles.compactLabel}>Company Name *</label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft((d) => (d ? { ...d, name: e.target.value } : d))}
            placeholder="Full entity name"
            className={`${styles.searchInput} ${styles.compactInput} font-semibold`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Short Code *</label>
          <input
            type="text"
            value={draft.shortCode}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, shortCode: e.target.value.toUpperCase() } : d))
            }
            placeholder="e.g. AS"
            className={`${styles.searchInput} ${styles.compactInput} font-mono font-bold uppercase`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Ownership</label>
          <CustomSelect
            value={draft.isOutsideParty ? 'outside' : 'internal'}
            options={OWNERSHIP_OPTIONS}
            onChange={(val) =>
              setDraft((d) => (d ? { ...d, isOutsideParty: val === 'outside' } : d))
            }
            size="sm"
            noTruncate
            buttonClassName="h-9 rounded-[0.625rem] text-xs font-semibold"
            menuClassName="min-w-[210px]"
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Opening Balance (₹)</label>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="0"
              value={draft.openingBalance}
              onChange={(e) =>
                setDraft((d) => (d ? { ...d, openingBalance: Number(e.target.value) || 0 } : d))
              }
              className={`${styles.searchInput} ${styles.compactInput} font-mono flex-1 min-w-0`}
            />
            <div className="w-[68px] shrink-0">
              <CustomSelect
                value={draft.openingBalanceType}
                options={OPENING_TYPE_OPTIONS}
                onChange={(val) =>
                  setDraft((d) =>
                    d ? { ...d, openingBalanceType: val === 'CREDIT' ? 'CREDIT' : 'DEBIT' } : d
                  )
                }
                size="sm"
                noTruncate
                buttonClassName="h-9 rounded-[0.625rem] text-xs font-mono font-bold"
                menuClassName="min-w-[130px]"
              />
            </div>
          </div>
        </div>

        <div>
          <label className={styles.compactLabel}>GST Number</label>
          <input
            type="text"
            value={draft.gstNumber}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, gstNumber: e.target.value.toUpperCase() } : d))
            }
            placeholder="e.g. 33AABCA1234F1Z5"
            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Owner / Proprietor</label>
          <input
            type="text"
            value={draft.ownerName}
            onChange={(e) => setDraft((d) => (d ? { ...d, ownerName: e.target.value } : d))}
            placeholder="Director or owner name"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Contact Number</label>
          <div className={styles.detailPhoneSplit}>
            <CustomSelect
              value={draft.phoneCountryCode}
              options={COUNTRY_CODE_OPTIONS}
              onChange={(val) =>
                setDraft((d) => (d ? { ...d, phoneCountryCode: val } : d))
              }
              size="sm"
              buttonClassName="h-9 rounded-[0.625rem] text-xs font-mono"
              menuClassName="min-w-[190px]"
            />
            <input
              type="tel"
              value={draft.phone}
              onChange={(e) => setDraft((d) => (d ? { ...d, phone: e.target.value } : d))}
              placeholder="98765 43210"
              className={`${styles.searchInput} ${styles.compactInput} font-mono flex-1 min-w-0`}
            />
          </div>
        </div>

        <div>
          <label className={styles.compactLabel}>PAN Card Number</label>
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

        <div>
          <label className={styles.compactLabel}>Owner Aadhaar</label>
          <input
            type="text"
            value={draft.aadhaarNumber}
            onChange={(e) => setDraft((d) => (d ? { ...d, aadhaarNumber: e.target.value } : d))}
            placeholder="1234 5678 9012"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Primary Bank Name</label>
          <input
            type="text"
            value={draft.bankName}
            onChange={(e) => setDraft((d) => (d ? { ...d, bankName: e.target.value } : d))}
            placeholder="e.g. HDFC Bank"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Account Number</label>
          <input
            type="text"
            value={draft.bankAccountNumber}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, bankAccountNumber: e.target.value } : d))
            }
            placeholder="Account digits"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>IFSC Code</label>
          <input
            type="text"
            value={draft.ifscCode}
            onChange={(e) =>
              setDraft((d) => (d ? { ...d, ifscCode: e.target.value.toUpperCase() } : d))
            }
            placeholder="e.g. HDFC0001234"
            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>UPI ID</label>
          <input
            type="text"
            value={draft.upiId}
            onChange={(e) => setDraft((d) => (d ? { ...d, upiId: e.target.value } : d))}
            placeholder="e.g. company@hdfc"
            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
          />
        </div>

        <div className="sm:col-span-2">
          <label className={styles.compactLabel}>Registered Address</label>
          <input
            type="text"
            value={draft.address}
            onChange={(e) => setDraft((d) => (d ? { ...d, address: e.target.value } : d))}
            placeholder="Door No, Street, City, PIN"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>

        <div>
          <label className={styles.compactLabel}>Notes</label>
          <input
            type="text"
            value={draft.notes}
            onChange={(e) => setDraft((d) => (d ? { ...d, notes: e.target.value } : d))}
            placeholder="Optional remarks"
            className={`${styles.searchInput} ${styles.compactInput}`}
          />
        </div>
      </div>

      {/* Extra Bank Accounts inside Inline Row Editor */}
      <div className="pt-2 border-t border-[var(--border)] space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono font-bold uppercase text-slate-500">
            Extra Bank Accounts ({draft.extraBankAccounts.length})
          </span>
          <button
            type="button"
            onClick={handleAddExtraBank}
            className={`${styles.copySectionBtn} cursor-pointer normal-case whitespace-nowrap`}
          >
            <Plus className="w-3 h-3" />
            <span>Add Extra Bank</span>
          </button>
        </div>

        {draft.extraBankAccounts.map((bank, idx) => (
          <div
            key={bank.id}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 p-2.5 rounded-xl border border-[#C5A059]/30 bg-[#C5A059]/5 items-end"
          >
            <div>
              <label className={styles.compactLabel}>Label</label>
              <input
                type="text"
                value={bank.label || ''}
                onChange={(e) =>
                  setDraft((d) =>
                    d
                      ? {
                          ...d,
                          extraBankAccounts: d.extraBankAccounts.map((b, i) =>
                            i === idx ? { ...b, label: e.target.value } : b
                          ),
                        }
                      : d
                  )
                }
                placeholder="Collection A/c"
                className={`${styles.searchInput} ${styles.compactInput}`}
              />
            </div>
            <div>
              <label className={styles.compactLabel}>Bank Name</label>
              <input
                type="text"
                value={bank.bankName || ''}
                onChange={(e) =>
                  setDraft((d) =>
                    d
                      ? {
                          ...d,
                          extraBankAccounts: d.extraBankAccounts.map((b, i) =>
                            i === idx ? { ...b, bankName: e.target.value } : b
                          ),
                        }
                      : d
                  )
                }
                placeholder="Bank name"
                className={`${styles.searchInput} ${styles.compactInput}`}
              />
            </div>
            <div>
              <label className={styles.compactLabel}>Account Number</label>
              <input
                type="text"
                value={bank.bankAccountNumber || ''}
                onChange={(e) =>
                  setDraft((d) =>
                    d
                      ? {
                          ...d,
                          extraBankAccounts: d.extraBankAccounts.map((b, i) =>
                            i === idx ? { ...b, bankAccountNumber: e.target.value } : b
                          ),
                        }
                      : d
                  )
                }
                placeholder="Account no"
                className={`${styles.searchInput} ${styles.compactInput} font-mono`}
              />
            </div>
            <div>
              <label className={styles.compactLabel}>IFSC / UPI</label>
              <input
                type="text"
                value={bank.ifscCode || bank.upiId || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  const isUpi = val.includes('@');
                  setDraft((d) =>
                    d
                      ? {
                          ...d,
                          extraBankAccounts: d.extraBankAccounts.map((b, i) =>
                            i === idx
                              ? {
                                  ...b,
                                  ifscCode: isUpi ? b.ifscCode : val.toUpperCase(),
                                  upiId: isUpi ? val : b.upiId,
                                }
                              : b
                          ),
                        }
                      : d
                  );
                }}
                placeholder="IFSC or UPI"
                className={`${styles.searchInput} ${styles.compactInput} font-mono`}
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setDraft((d) =>
                    d
                      ? {
                          ...d,
                          extraBankAccounts: d.extraBankAccounts.filter((_, i) => i !== idx),
                        }
                      : d
                  )
                }
                className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                title="Remove extra bank"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

const CompanyPreviewDropdown: React.FC<{
  row: ParsedNewCompanyRow;
}> = ({ row }) => (
  <div className="relative overflow-hidden rounded-xl border border-[#C5A059]/35 bg-[var(--surface)] p-3 sm:p-4 space-y-2.5 animate-in fade-in slide-in-from-top-1 duration-200">
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400" />
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-mono font-extrabold uppercase tracking-wider text-[#C5A059]">
        Row #{row.rowNumber} Preview · KYC &amp; Banking Details
      </span>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/45 p-2.5 space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase text-slate-400">
          GST, Owner &amp; Contact
        </div>
        <div>
          <strong className="text-slate-900">GST:</strong>{' '}
          <span className="font-mono">{row.gstNumber || '-'}</span>
        </div>
        <div>
          <strong className="text-slate-900">Owner:</strong> {row.ownerName || '-'}
        </div>
        <div>
          <strong className="text-slate-900">Phone:</strong>{' '}
          <span className="font-mono">
            {row.phone ? `${row.phoneCountryCode || ''} ${row.phone}`.trim() : '-'}
          </span>
        </div>
        <div>
          <strong className="text-slate-900">Address:</strong> {row.address || '-'}
        </div>
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/45 p-2.5 space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase text-slate-400">
          Primary Bank &amp; UPI
        </div>
        <div>
          <strong className="text-slate-900">Bank:</strong>{' '}
          {[row.bankName, row.bankBranch].filter(Boolean).join(' · ') || '-'}
        </div>
        <div>
          <strong className="text-slate-900">A/c No:</strong>{' '}
          <span className="font-mono">{row.bankAccountNumber || '-'}</span>
        </div>
        <div>
          <strong className="text-slate-900">IFSC / MICR:</strong>{' '}
          <span className="font-mono">
            {[row.ifscCode, row.micrCode].filter(Boolean).join(' / ') || '-'}
          </span>
        </div>
        <div>
          <strong className="text-slate-900">UPI:</strong>{' '}
          <span className="font-mono">{row.upiId || '-'}</span>
        </div>
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/45 p-2.5 space-y-1">
        <div className="text-[10px] font-mono font-bold uppercase text-slate-400">
          KYC &amp; Extra Banks ({row.extraBankAccounts.length})
        </div>
        <div>
          <strong className="text-slate-900">PAN:</strong>{' '}
          <span className="font-mono">{row.panNumber || '-'}</span>
        </div>
        <div>
          <strong className="text-slate-900">Aadhaar:</strong>{' '}
          <span className="font-mono">{row.aadhaarNumber || '-'}</span>
        </div>
        {row.extraBankAccounts.map((eb, i) => (
          <div key={eb.id} className="pt-1 border-t border-dashed border-[var(--border)] text-[11px]">
            <span className="font-mono font-bold text-[#C5A059]">
              {eb.label || `Extra #${i + 1}`}:
            </span>{' '}
            {[eb.bankName, eb.bankAccountNumber, eb.ifscCode, eb.upiId].filter(Boolean).join(' · ') ||
              '-'}
          </div>
        ))}
        {row.notes && (
          <div>
            <strong className="text-slate-900">Notes:</strong> {row.notes}
          </div>
        )}
      </div>
    </div>
  </div>
);

export const ImportCompaniesModal: React.FC<ImportCompaniesModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { companies, createCompany, showToast } = useApp();
  const fileInputId = useId();
  const isImportingRef = useRef(false);
  const selectAllValidRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'UPLOAD' | 'REVIEW' | 'IMPORTING' | 'DONE'>('UPLOAD');
  const [fileName, setFileName] = useState('');
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isClosingSmoothly, setIsClosingSmoothly] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedNewCompanyRow[]>([]);
  const [selectedRowNumbers, setSelectedRowNumbers] = useState<Set<number>>(new Set());
  const [expandedRowNumbers, setExpandedRowNumbers] = useState<Set<number>>(new Set());
  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditableCompanyDraft | null>(null);
  const [progressCount, setProgressCount] = useState({ current: 0, total: 0 });
  const [importSummary, setImportSummary] = useState({ created: 0, failed: 0 });

  const validRows = useMemo(() => parsedRows.filter((r) => r.isValid), [parsedRows]);
  const invalidRows = useMemo(() => parsedRows.filter((r) => !r.isValid), [parsedRows]);
  const selectedValidRows = useMemo(
    () => validRows.filter((r) => selectedRowNumbers.has(r.rowNumber)),
    [validRows, selectedRowNumbers]
  );

  const allValidSelected = validRows.length > 0 && selectedValidRows.length === validRows.length;
  const someValidSelected =
    selectedValidRows.length > 0 && selectedValidRows.length < validRows.length;

  useEffect(() => {
    if (selectAllValidRef.current) {
      selectAllValidRef.current.indeterminate = someValidSelected;
    }
  }, [someValidSelected]);

  if (!isOpen) return null;

  const resetState = () => {
    setStep('UPLOAD');
    setFileName('');
    setIsParsing(false);
    setIsDragActive(false);
    setIsClosingSmoothly(false);
    setParsedRows([]);
    setSelectedRowNumbers(new Set());
    setExpandedRowNumbers(new Set());
    setEditingRowNumber(null);
    setEditDraft(null);
    setProgressCount({ current: 0, total: 0 });
    setImportSummary({ created: 0, failed: 0 });
  };

  const handleClose = () => {
    if (step === 'IMPORTING' || isClosingSmoothly) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    if (isDownloadingTemplate) return;
    setIsDownloadingTemplate(true);
    try {
      await downloadNewCompanyExcelTemplate(companies);
      showToast(
        'Template Downloaded',
        `Includes simple guides and ${companies.length} existing company references.`,
        'success'
      );
    } catch {
      showToast('Download Failed', 'Unable to generate the Excel template.', 'error');
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const processExcelFile = async (file: File) => {
    if (!/\.(xlsx|xls)$/i.test(file.name)) {
      showToast(
        'Invalid File Type',
        'Please upload an Excel workbook (.xlsx or .xls) using our template.',
        'warning'
      );
      return;
    }

    setIsParsing(true);
    try {
      const rows = await parseNewCompanyExcelFile(file, companies);
      if (rows.length === 0) {
        showToast(
          'No Company Entries Found',
          'Fill at least one company below the sample rows, then upload again.',
          'warning'
        );
        return;
      }
      setFileName(file.name);
      setParsedRows(rows);
      setSelectedRowNumbers(new Set(rows.filter((r) => r.isValid).map((r) => r.rowNumber)));
      setExpandedRowNumbers(new Set());
      setEditingRowNumber(null);
      setEditDraft(null);
      setStep('REVIEW');
    } catch (err) {
      showToast(
        'Read Failed',
        err instanceof Error ? err.message : 'Unable to read the uploaded Excel file.',
        'error'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processExcelFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processExcelFile(file);
  };

  const toggleRowSelection = (row: ParsedNewCompanyRow) => {
    if (!row.isValid) return;
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(row.rowNumber)) next.delete(row.rowNumber);
      else next.add(row.rowNumber);
      return next;
    });
  };

  const toggleAllValidRows = () => {
    if (allValidSelected) setSelectedRowNumbers(new Set());
    else setSelectedRowNumbers(new Set(validRows.map((r) => r.rowNumber)));
  };

  const toggleExpandRow = (rowNumber: number) => {
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const startEditingRow = (row: ParsedNewCompanyRow) => {
    if (editingRowNumber === row.rowNumber) {
      setEditingRowNumber(null);
      setEditDraft(null);
      return;
    }
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(row.rowNumber);
      return next;
    });
    setEditingRowNumber(row.rowNumber);
    setEditDraft({
      rowNumber: row.rowNumber,
      name: row.name,
      shortCode: row.shortCode,
      isOutsideParty: row.isOutsideParty,
      openingBalance: row.openingBalance,
      openingBalanceType: row.openingBalanceType,
      gstNumber: row.gstNumber || '',
      ownerName: row.ownerName || '',
      phoneCountryCode: row.phoneCountryCode || '+91',
      phone: row.phone || '',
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
      extraBankAccounts: row.extraBankAccounts || [],
      notes: row.notes || '',
    });
  };

  const handleSaveRowEdit = () => {
    if (!editDraft) return;
    const otherCodes = new Set(
      parsedRows
        .filter((r) => r.rowNumber !== editDraft.rowNumber && r.shortCode)
        .map((r) => r.shortCode.trim().toUpperCase())
    );
    const rebuilt = revalidateImportedCompanyRow(editDraft, companies, otherCodes);

    setParsedRows((prev) =>
      prev.map((r) => (r.rowNumber === rebuilt.rowNumber ? rebuilt : r))
    );
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      if (rebuilt.isValid) next.add(rebuilt.rowNumber);
      else next.delete(rebuilt.rowNumber);
      return next;
    });
    setEditingRowNumber(null);
    setEditDraft(null);
    if (rebuilt.isValid) {
      showToast('Row Updated', `${rebuilt.name} (${rebuilt.shortCode}) is ready to import.`, 'success');
    } else {
      showToast('Validation Needed', rebuilt.errors[0] || 'Check row errors.', 'warning');
    }
  };

  const handleDeletePreviewRow = (rowNumber: number) => {
    const remaining = parsedRows.filter((r) => r.rowNumber !== rowNumber);
    // Revalidate remaining rows in case deleting a duplicate row makes a later row valid
    const seenCodes = new Set<string>();
    const revalidated = remaining.map((row) => {
      const draft: EditableCompanyDraft = {
        rowNumber: row.rowNumber,
        name: row.name,
        shortCode: row.shortCode,
        isOutsideParty: row.isOutsideParty,
        openingBalance: row.openingBalance,
        openingBalanceType: row.openingBalanceType,
        gstNumber: row.gstNumber || '',
        ownerName: row.ownerName || '',
        phoneCountryCode: row.phoneCountryCode || '+91',
        phone: row.phone || '',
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
        extraBankAccounts: row.extraBankAccounts || [],
        notes: row.notes || '',
      };
      const checked = revalidateImportedCompanyRow(draft, companies, seenCodes);
      if (checked.shortCode) seenCodes.add(checked.shortCode);
      return checked;
    });

    setParsedRows(revalidated);
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(rowNumber);
      revalidated.forEach((r) => {
        if (!r.isValid) next.delete(r.rowNumber);
      });
      return next;
    });
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(rowNumber);
      return next;
    });
    if (editingRowNumber === rowNumber) {
      setEditingRowNumber(null);
      setEditDraft(null);
    }
    showToast('Row Removed', `Removed row #${rowNumber} from import preview.`, 'info');
  };

  const handleCommitImport = async () => {
    if (isImportingRef.current || selectedValidRows.length === 0) return;
    isImportingRef.current = true;
    setStep('IMPORTING');
    setProgressCount({ current: 0, total: selectedValidRows.length });

    let created = 0;
    let failed = 0;

    try {
      for (let i = 0; i < selectedValidRows.length; i++) {
        const row = selectedValidRows[i];
        setProgressCount({ current: i + 1, total: selectedValidRows.length });

        const saved = await createCompany({
          name: row.name,
          shortCode: row.shortCode,
          isOutsideParty: row.isOutsideParty,
          openingBalance: row.openingBalance,
          openingBalanceType: row.openingBalanceType,
          gstNumber: row.gstNumber,
          ownerName: row.ownerName,
          phoneCountryCode: row.phoneCountryCode,
          phone: row.phone,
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
          extraBankAccounts: row.extraBankAccounts,
          notes: row.notes,
        });

        if (saved) created += 1;
        else failed += 1;
      }

      setImportSummary({ created, failed });
      if (created > 0) {
        showToast(
          'Companies Imported',
          `Created ${created} funding ${created === 1 ? 'company' : 'companies'} in the database${
            failed > 0 ? ` (${failed} failed)` : ''
          }.`,
          'success'
        );
        setStep('DONE');
        setIsClosingSmoothly(true);
        isImportingRef.current = false;
        window.setTimeout(() => {
          resetState();
          onClose();
        }, 420);
        return;
      }

      showToast(
        'Import Failed',
        'Unable to save the selected companies. Please verify rows and retry.',
        'error'
      );
      setStep('REVIEW');
    } finally {
      isImportingRef.current = false;
    }
  };

  return (
    <ModalFrame
      onClose={handleClose}
      dismissible={step !== 'IMPORTING' && !isClosingSmoothly}
      className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-xs transition-opacity duration-300 ${
        isClosingSmoothly ? 'opacity-0 pointer-events-none' : 'animate-in fade-in duration-150'
      }`}
    >
      <div
        className={`${styles.companiesSurface} relative rounded-2xl w-full max-w-6xl max-h-[92dvh] overflow-hidden flex flex-col motion-modal border border-[#C5A059]/35 shadow-[0_24px_70px_rgba(0,0,0,0.55),0_0_38px_rgba(197,160,89,0.12)] transition-all duration-300 ${
          isClosingSmoothly ? 'opacity-0 scale-95 translate-y-2' : 'opacity-100 scale-100'
        }`}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />

        {/* Modal Header */}
        <div className={`${styles.companiesHeader} px-4 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 border-b border-slate-200/20 shrink-0`}>
          <div className={styles.headerAccent} />
          <div className="relative z-10 flex items-center gap-3 pl-2 min-w-0">
            <div className={`${styles.headerBadge} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-950 font-serif leading-tight">
                Import Companies from Excel (.xlsx / .xls)
              </h2>
              <p className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                Simple guided template · Preview KYC &amp; bank details, edit or delete before saving
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={step === 'IMPORTING'}
            className="relative z-10 text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
            aria-label="Close company Excel import modal"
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
                    <span>Step 1 · Download Easy Company Excel Template</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Includes plain-English guides and <strong className="text-slate-900">{companies.length} registered company</strong> references so short codes never conflict.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={isDownloadingTemplate}
                  className={`${styles.exportExcelBtn} px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer hover:shadow-[0_0_22px_rgba(16,185,129,0.35)] hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-50`}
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
                  type="file"
                  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  onChange={handleFileInputChange}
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

              {/* 3 Feature Cards with Hover Glow (Clean, zero badge pills) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C5A059]/65 hover:shadow-[0_0_22px_rgba(197,160,89,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C5A059] to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#C5A059]">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35">
                      <Building2 className="w-3 h-3" />
                    </span>
                    <span>1. Identity &amp; Ownership</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Sets ASR GROUP vs Outside Party, opening balance (Dr/Cr), GST, and owner details cleanly.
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
                    Tick rows to import, fix duplicate codes or mistakes inline, or delete rows before saving.
                  </p>
                </div>

                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400/65 hover:shadow-[0_0_22px_rgba(16,185,129,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-500/35">
                      <Landmark className="w-3 h-3" />
                    </span>
                    <span>3. Bank &amp; Extra Accounts</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Imports primary bank account, extra bank account, IFSC/MICR, UPI, PAN, and Aadhaar.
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
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '24%' }} />
                        <col style={{ width: '14%' }} />
                        <col style={{ width: '15%' }} />
                        <col style={{ width: '22%' }} />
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
                              aria-label="Select all valid companies to import"
                              className={styles.excelCheckbox}
                            />
                          </th>
                          <th className={`${styles.excelTh} text-center`}>Short Code</th>
                          <th className={`${styles.excelTh} text-left`}>Company Name</th>
                          <th className={`${styles.excelTh} text-center`}>Ownership</th>
                          <th className={`${styles.excelTh} text-right`}>Opening Balance</th>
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
                                  <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-amber-500/12 border border-amber-500/28 text-[#701A35] inline-block">
                                    {row.shortCode || '—'}
                                  </span>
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
                                        {row.gstNumber ? ` · ${row.gstNumber}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className={`${styles.excelTd} text-center`}>
                                  <span
                                    className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border inline-block whitespace-nowrap ${
                                      row.isOutsideParty
                                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    }`}
                                  >
                                    {row.isOutsideParty ? 'Outside Party' : 'ASR GROUP'}
                                  </span>
                                </td>

                                <td className={`${styles.excelTd} text-right font-mono text-xs font-bold`}>
                                  {row.openingBalance > 0
                                    ? `${row.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'} ₹${row.openingBalance.toLocaleString('en-IN')}`
                                    : '₹0'}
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
                                      <CompanyPreviewRowEditor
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
                                      <CompanyPreviewDropdown row={row} />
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
                  Saving Selected Companies to Database ({progressCount.current} of {progressCount.total})
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Creating company ledgers, owner KYC, and bank accounts...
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
                  Companies Imported Successfully
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Saved <strong className="text-slate-900">{importSummary.created}</strong> funding{' '}
                  {importSummary.created === 1 ? 'company' : 'companies'}.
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
              : 'All companies save directly into the database.'}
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
                      {selectedValidRows.length === 1 ? 'Selected Company' : 'Selected Companies'}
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
