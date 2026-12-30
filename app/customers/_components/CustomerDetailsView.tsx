'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp } from '@/lib/store';
import { Customer, Loan } from '@/lib/types';
import {
  Users,
  MapPin,
  ArrowLeft,
  TrendingUp,
  ShieldCheck,
  Wallet,
  FileCheck2,
  Calendar,
  Edit3,
  Save,
  X,
  Phone,
  Landmark,
  FileText,
  CreditCard,
  Loader2,
  Home,
  CheckCircle2,
  Copy,
  Check,
  FileSpreadsheet,
} from 'lucide-react';
import { StatusPill } from '@/components/ui/StatusPill';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { getDerivedLoanStatus } from '@/app/loans/_components/LoansListView';
import { getInstallmentPaidAmount, isPaidStatus } from '@/lib/utils/statusMapping';
import { COUNTRY_CODE_OPTIONS, formatCustomerPhone } from './customerFields';
import styles from './CustomersListView.module.css';

const EditLoanExcelModal = dynamic(
  () => import('@/app/loans/_components/EditLoanExcelModal').then((m) => m.EditLoanExcelModal),
  { ssr: false }
);

function matchCustomerLoan(loan: Loan, customer: Customer): boolean {
  const cid = String(customer.id || '').trim().toLowerCase();
  const cCode = String(customer.codeNo || '').trim().toLowerCase();
  const lCid = String(loan.customerId || '').trim().toLowerCase();
  return Boolean(lCid) && (lCid === cid || (Boolean(cCode) && lCid === cCode));
}

function computeLoanPaidAndBalance(loan: Loan) {
  const insts = loan.installments || [];
  const total =
    Number(loan.totalAmount || 0) ||
    (loan.isOpeningBalanceOnly ? Number(loan.openingBalance || 0) : 0);
  const paid =
    insts.length > 0
      ? insts.reduce(
          (sum, inst) =>
            sum + Math.min(Number(inst.amountDue || 0), Math.max(0, getInstallmentPaidAmount(inst))),
          0
        )
      : isPaidStatus(loan.status)
        ? total
        : Math.min(total, Math.max(0, Number(loan.totalCollected || 0)));
  const balance = Math.max(0, total - paid);
  const paidEmis =
    insts.length > 0
      ? insts.filter((inst) => isPaidStatus(inst.status)).length
      : isPaidStatus(loan.status)
        ? loan.installmentCount || 0
        : 0;
  const totalEmis = insts.length || loan.installmentCount || 0;
  return { total, paid, balance, paidEmis, totalEmis };
}

function getLoanSplitBreakdown(loan: Loan, loanTotal: number) {
  const rawSplits = (loan.splits || [])
    .map((s) => {
      const code = (s.companyCode || s.companyName || '').trim();
      if (!code) return null;
      const amount =
        Number(s.splitAmount) > 0
          ? Number(s.splitAmount)
          : Math.round((loanTotal * Number(s.splitPercent || 0)) / 100);
      return {
        code,
        amount: Math.round(amount),
        rawPercent: Number(s.splitPercent || 0),
      };
    })
    .filter(
      (item): item is { code: string; amount: number; rawPercent: number } =>
        Boolean(item) && (item!.amount > 0 || item!.rawPercent > 0)
    );

  const allocatedTotal = rawSplits.reduce((sum, item) => sum + item.amount, 0);
  return rawSplits.map((item) => ({
    code: item.code,
    amount: item.amount,
    percent:
      allocatedTotal > 0
        ? Math.round((item.amount / allocatedTotal) * 10000) / 100
        : Math.round(item.rawPercent * 100) / 100,
  }));
}

interface CustomerProfileEditorProps {
  customer: Customer;
  onCancel: () => void;
  onSaved: () => void;
}

type EditorSectionFilter = 'all' | 'identity' | 'banking' | 'notes';

async function copyTextValue(text: string): Promise<boolean> {
  if (!text) return false;
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  if (typeof document !== 'undefined') {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    try {
      return document.execCommand('copy');
    } finally {
      document.body.removeChild(el);
    }
  }
  return false;
}

const CopyValueButton: React.FC<{
  value?: string | number | null;
  label: string;
  compact?: boolean;
}> = ({ value, label, compact = true }) => {
  const { showToast } = useApp();
  const [copied, setCopied] = useState(false);
  const text = value === undefined || value === null ? '' : String(value).trim();

  if (!text) return null;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await copyTextValue(text);
    if (ok) {
      setCopied(true);
      showToast('Copied', `${label} copied to clipboard.`, 'success');
      setTimeout(() => setCopied(false), 1600);
    } else {
      showToast('Copy Failed', `Unable to copy ${label}.`, 'warning');
    }
  };

  if (!compact) {
    return (
      <button
        type="button"
        onClick={handleCopy}
        className={`${styles.copySectionBtn} cursor-pointer shrink-0 ${
          copied ? styles.copyIconBtnCopied : ''
        }`}
        title={`Copy ${label}`}
        aria-label={`Copy ${label}`}
      >
        {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`${styles.copyIconBtn} cursor-pointer shrink-0 ${
        copied ? styles.copyIconBtnCopied : ''
      }`}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
    </button>
  );
};

const CustomerProfileEditor: React.FC<CustomerProfileEditorProps> = ({
  customer,
  onCancel,
  onSaved,
}) => {
  const { updateCustomer, showToast } = useApp();

  const [activeSection, setActiveSection] = useState<EditorSectionFilter>('all');
  const [name, setName] = useState(customer.name || '');
  const [place, setPlace] = useState(customer.place || '');
  const [codeNo, setCodeNo] = useState(customer.codeNo || '');
  const [phoneCountryCode, setPhoneCountryCode] = useState(customer.phoneCountryCode || '+91');
  const [phone, setPhone] = useState(customer.phone || '');
  const [address, setAddress] = useState(customer.address || '');
  const [closingBalance, setClosingBalance] = useState(
    customer.closingBalance !== undefined ? String(customer.closingBalance) : '0'
  );

  const [aadhaarNumber, setAadhaarNumber] = useState(customer.aadhaarNumber || '');
  const [panNumber, setPanNumber] = useState(customer.panNumber || '');

  const [bankAccountName, setBankAccountName] = useState(customer.bankAccountName || '');
  const [bankName, setBankName] = useState(customer.bankName || '');
  const [bankBranch, setBankBranch] = useState(customer.bankBranch || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(customer.bankAccountNumber || '');
  const [ifscCode, setIfscCode] = useState(customer.ifscCode || '');
  const [micrCode, setMicrCode] = useState(customer.micrCode || '');
  const [upiId, setUpiId] = useState(customer.upiId || '');
  const [notes, setNotes] = useState(customer.notes || '');
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Validation Error', 'Customer / Client Name is required.', 'warning');
      return;
    }

    const numericClosing = closingBalance.trim() === '' ? 0 : Number(closingBalance);
    if (!Number.isFinite(numericClosing) || numericClosing < 0) {
      showToast('Validation Error', 'Closing Balance must be zero or a positive number.', 'warning');
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateCustomer(customer.id, {
        name: name.trim(),
        place: place.trim(),
        codeNo: codeNo.trim(),
        phoneCountryCode: phone.trim() ? phoneCountryCode : '',
        phone: phone.trim(),
        address: address.trim(),
        closingBalance: numericClosing,
        aadhaarNumber: aadhaarNumber.trim(),
        panNumber: panNumber.trim().toUpperCase(),
        bankAccountName: bankAccountName.trim(),
        bankName: bankName.trim(),
        bankBranch: bankBranch.trim(),
        bankAccountNumber: bankAccountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        micrCode: micrCode.trim(),
        upiId: upiId.trim(),
        notes: notes.trim(),
      });

      if (updated) {
        onSaved();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const showIdentity = activeSection === 'all' || activeSection === 'identity';
  const showBanking = activeSection === 'all' || activeSection === 'banking';
  const showNotes = activeSection === 'all' || activeSection === 'notes';

  const sectionTabs: { id: EditorSectionFilter; label: string }[] = [
    { id: 'all', label: 'All Fields' },
    { id: 'identity', label: 'Identity & KYC' },
    { id: 'banking', label: 'Bank & UPI' },
    { id: 'notes', label: 'Notes' },
  ];

  return (
    <form
      onSubmit={handleSubmit}
      className={`${styles.customersSurface} rounded-2xl p-3.5 sm:p-5 space-y-3.5 animate-in fade-in duration-150`}
    >
      {/* Compact Workspace Toolbar */}
      <div className={`flex flex-col md:flex-row md:items-center justify-between gap-2.5 pb-3 border-b ${styles.detailDivider}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-slate-950 font-serif flex items-center gap-1.5">
              <Edit3 className="w-4 h-4 text-[#C5A059] shrink-0" />
              <span>Edit Customer Profile</span>
            </h2>
            <span className={styles.detailBadgeGold}>
              <CheckCircle2 className="w-3 h-3" />
              <span>Only Name Required</span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Fast entry layout — fill only what you need and save directly to the database.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0">
          <div className={styles.detailSectionTabGroup} role="tablist" aria-label="Filter editor sections">
            {sectionTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeSection === tab.id}
                onClick={() => setActiveSection(tab.id)}
                className={`${styles.detailSectionTab} cursor-pointer ${
                  activeSection === tab.id ? styles.detailSectionTabActive : ''
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSaving}
              className={`${styles.actionBtnSecondary} px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className={`${styles.actionBtnPrimary} px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50`}
            >
              {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{isSaving ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Two-Column Bento Grid on Desktop / Clean Stacked Sub-Cards on Mobile */}
      <div className={activeSection === 'all' ? styles.detailEditorBentoGrid : 'space-y-3'}>
        {/* Left Column: Identity & Address + KYC */}
        {(showIdentity || activeSection === 'banking') && showIdentity && (
          <div className="space-y-3 min-w-0">
            {/* Identity & Contact Sub-Card */}
            <div className={styles.detailSubCard}>
              <div className={styles.detailSubSectionTitle}>
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>Identity, Mobile &amp; Address</span>
                </span>
                <span className="text-[9px] font-normal opacity-75 normal-case">Core info</span>
              </div>

              <div className="space-y-2.5">
                <div className={styles.detailFormGrid3}>
                  <div>
                    <label className={styles.compactLabel}>
                      Client Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      placeholder="Borrower or company"
                      className={`${styles.searchInput} ${styles.compactInput} font-semibold`}
                    />
                  </div>

                  <div>
                    <label className={styles.compactLabel}>Code No</label>
                    <input
                      type="text"
                      value={codeNo}
                      onChange={(e) => setCodeNo(e.target.value)}
                      placeholder="e.g. TN-101"
                      className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                    />
                  </div>

                  <div>
                    <label className={styles.compactLabel}>Place / City</label>
                    <input
                      type="text"
                      value={place}
                      onChange={(e) => setPlace(e.target.value)}
                      placeholder="e.g. CHENNAI"
                      className={`${styles.searchInput} ${styles.compactInput}`}
                    />
                  </div>
                </div>

                <div className={styles.detailRowContact}>
                  <div>
                    <label className={styles.compactLabel}>Mobile Number</label>
                    <div className={styles.detailPhoneSplit}>
                      <CustomSelect
                        value={phoneCountryCode}
                        options={COUNTRY_CODE_OPTIONS}
                        onChange={setPhoneCountryCode}
                        size="sm"
                        className="w-full"
                        buttonClassName="h-9 px-2 rounded-[0.625rem] text-xs font-mono"
                        menuClassName="min-w-[195px]"
                        aria-label="Country code"
                      />
                      <input
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="98765 43210"
                        className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={styles.compactLabel}>Closing Balance (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={closingBalance}
                      onChange={(e) => setClosingBalance(e.target.value)}
                      placeholder="0"
                      className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                    />
                  </div>
                </div>

                <div>
                  <label className={styles.compactLabel}>Full Address</label>
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Door No, Street, Area, Landmark, Pincode..."
                    className={`${styles.searchInput} ${styles.compactTextarea}`}
                  />
                </div>
              </div>
            </div>

            {/* KYC Sub-Card */}
            <div className={styles.detailSubCard}>
              <div className={styles.detailSubSectionTitle}>
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>KYC Documents</span>
                </span>
                <span className="text-[9px] font-normal opacity-75 normal-case">Optional</span>
              </div>

              <div className={styles.detailFormGrid2}>
                <div>
                  <label className={styles.compactLabel}>Aadhaar Number</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={aadhaarNumber}
                    onChange={(e) => setAadhaarNumber(e.target.value)}
                    placeholder="1234 5678 9012"
                    className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                  />
                </div>

                <div>
                  <label className={styles.compactLabel}>PAN Card Number</label>
                  <input
                    type="text"
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                    placeholder="ABCDE1234F"
                    className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Right Column: Bank & UPI + Notes */}
        {(showBanking || showNotes) && (
          <div className="space-y-3 min-w-0">
            {showBanking && (
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Bank Account &amp; UPI Details</span>
                  </span>
                  <span className="text-[9px] font-normal opacity-75 normal-case">Optional</span>
                </div>

                <div className="space-y-3">
                  <div className={styles.detailFormGrid2}>
                    <div>
                      <label className={styles.compactLabel}>Account Holder Name</label>
                      <input
                        type="text"
                        value={bankAccountName}
                        onChange={(e) => setBankAccountName(e.target.value)}
                        placeholder="Name on bank passbook"
                        className={`${styles.searchInput} ${styles.compactInput}`}
                      />
                    </div>

                    <div>
                      <label className={styles.compactLabel}>Bank Name</label>
                      <input
                        type="text"
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. HDFC Bank, SBI"
                        className={`${styles.searchInput} ${styles.compactInput}`}
                      />
                    </div>
                  </div>

                  <div className={styles.detailFormGrid2}>
                    <div>
                      <label className={styles.compactLabel}>Branch Name</label>
                      <input
                        type="text"
                        value={bankBranch}
                        onChange={(e) => setBankBranch(e.target.value)}
                        placeholder="e.g. T. Nagar Branch"
                        className={`${styles.searchInput} ${styles.compactInput}`}
                      />
                    </div>

                    <div>
                      <label className={styles.compactLabel}>Bank Account Number</label>
                      <input
                        type="text"
                        value={bankAccountNumber}
                        onChange={(e) => setBankAccountNumber(e.target.value)}
                        placeholder="Account number"
                        className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                      />
                    </div>
                  </div>

                  <div className={styles.detailFormGrid2}>
                    <div>
                      <label className={styles.compactLabel}>IFSC Code</label>
                      <input
                        type="text"
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                        placeholder="e.g. HDFC0001234"
                        className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
                      />
                    </div>

                    <div>
                      <label className={styles.compactLabel}>MICR Code</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={micrCode}
                        onChange={(e) => setMicrCode(e.target.value)}
                        placeholder="e.g. 600240002"
                        className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={styles.compactLabel}>UPI ID</label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="e.g. customer@okicici or 9876543210@ybl"
                      className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                    />
                  </div>
                </div>
              </div>
            )}

            {showNotes && (
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Notes &amp; Remarks</span>
                  </span>
                  <span className="text-[9px] font-normal opacity-75 normal-case">Optional</span>
                </div>

                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Guarantor info, collection reminders, reference notes..."
                  className={`${styles.searchInput} ${styles.compactTextarea}`}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Crisp Footer Save Bar (Sticky on Mobile for 1-Tap Saving) */}
      <div className={styles.detailStickyFooter}>
        <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
          Changes persist directly to database upon saving.
        </span>
        <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className={`${styles.actionBtnSecondary} flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 justify-center`}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className={`${styles.actionBtnPrimary} flex-[1.5] sm:flex-none px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50`}
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isSaving ? 'Saving...' : 'Save & Update Profile'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};

export const CustomerDetailsView: React.FC<{ customerId?: string }> = ({ customerId: routeCustomerId }) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    customers,
    selectedCustomerId,
    setSelectedCustomerId,
    loans,
    isLoading,
  } = useApp();

  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);

  const [manualEditState, setManualEditState] = useState<boolean | null>(null);
  const queryWantsEdit = searchParams.get('edit') === '1';
  const isEditing = manualEditState !== null ? manualEditState : queryWantsEdit;

  const rawCustomerId = routeCustomerId ?? selectedCustomerId ?? '';
  let decodedCustomerId = String(rawCustomerId);
  try {
    decodedCustomerId = decodeURIComponent(decodedCustomerId);
  } catch {
    // Keep original value if malformed percent escape is in route.
  }
  const cleanSelectedId = decodedCustomerId.trim().toLowerCase();
  const customer = customers.find(
    (c) =>
      c.id.trim().toLowerCase() === cleanSelectedId ||
      c.name.trim().toLowerCase() === cleanSelectedId ||
      (c.codeNo && c.codeNo.trim().toLowerCase() === cleanSelectedId)
  );

  const customerLoans = useMemo(
    () => (customer ? loans.filter((l) => matchCustomerLoan(l, customer)) : []),
    [loans, customer]
  );

  const loanRows = useMemo(() => {
    return customerLoans.map((loan) => {
      const fin = computeLoanPaidAndBalance(loan);
      const splits = getLoanSplitBreakdown(loan, fin.total);
      const derivedStatus = getDerivedLoanStatus(loan);
      return { loan, ...fin, splits, derivedStatus };
    });
  }, [customerLoans]);

  const customerCompanySplits = useMemo(() => {
    const map = new Map<string, number>();
    loanRows.forEach((r) => {
      r.splits.forEach((sp) => {
        map.set(sp.code, (map.get(sp.code) || 0) + sp.amount);
      });
    });
    const grand = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .map(([code, amount]) => ({
        code,
        amount: Math.round(amount),
        percent: grand > 0 ? Math.round((amount / grand) * 10000) / 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [loanRows]);

  const selectedEditLoan = useMemo(
    () => (editingLoanId ? customerLoans.find((l) => l.id === editingLoanId) || null : null),
    [editingLoanId, customerLoans]
  );

  if (!customer) {
    if (isLoading) {
      return (
        <div className="space-y-4">
          <div className={`${styles.shimmerBlock} h-20 rounded-2xl w-full`} />
          <div className={styles.detailKpiGrid}>
            <div className={`${styles.shimmerBlock} h-20 rounded-2xl`} />
            <div className={`${styles.shimmerBlock} h-20 rounded-2xl`} />
            <div className={`${styles.shimmerBlock} h-20 rounded-2xl`} />
          </div>
          <div className={`${styles.shimmerBlock} h-64 rounded-2xl w-full`} />
        </div>
      );
    }
    return (
      <div className={`${styles.customersSurface} p-8 text-center rounded-2xl`}>
        <Users className="w-10 h-10 text-slate-400 mx-auto mb-2" />
        <h3 className="text-sm font-bold text-slate-900">Customer Not Found</h3>
        <button
          type="button"
          onClick={() => {
            setSelectedCustomerId(null);
            router.push('/customers');
          }}
          className={`${styles.actionBtnPrimary} mt-3 px-4 py-2 text-xs font-extrabold rounded-xl cursor-pointer`}
        >
          Return to Customers
        </button>
      </div>
    );
  }

  const totalBorrowed =
    loanRows.reduce((sum, r) => sum + r.total, 0) ||
    (customerLoans.length === 0 ? customer.totalBorrowed || 0 : 0);
  const totalPaid = loanRows.reduce((sum, r) => sum + r.paid, 0);
  const totalBalance =
    customerLoans.length > 0
      ? Math.max(0, totalBorrowed - totalPaid)
      : customer.closingBalance || 0;
  const totalEmis = loanRows.reduce((sum, r) => sum + r.totalEmis, 0);
  const paidEmis = loanRows.reduce((sum, r) => sum + r.paidEmis, 0);
  const activeLoansCount = loanRows.filter((r) => r.derivedStatus !== 'Closed').length;
  const closedLoansCount = loanRows.length - activeLoansCount;
  const isAllClosed =
    loanRows.length > 0 && activeLoansCount === 0 && totalBalance <= 0;

  const formattedPhone = formatCustomerPhone(customer);
  const bankBranchCombined = [customer.bankName, customer.bankBranch].filter(Boolean).join(' · ');
  const ifscMicrCombined = [customer.ifscCode, customer.micrCode].filter(Boolean).join(' / ');

  const identityCopyText = [
    `Client Name: ${customer.name}`,
    customer.codeNo ? `Code No: ${customer.codeNo}` : '',
    formattedPhone ? `Mobile: ${formattedPhone}` : '',
    customer.place ? `Place: ${customer.place}` : '',
    `Total Bought: ₹${totalBorrowed}`,
    `Amount Paid: ₹${totalPaid}`,
    `Balance Due: ₹${totalBalance}`,
    customer.address ? `Address: ${customer.address}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const bankingCopyText = [
    customer.bankAccountName ? `Account Holder: ${customer.bankAccountName}` : '',
    customer.bankName ? `Bank Name: ${customer.bankName}` : '',
    customer.bankBranch ? `Branch: ${customer.bankBranch}` : '',
    customer.bankAccountNumber ? `Account Number: ${customer.bankAccountNumber}` : '',
    customer.ifscCode ? `IFSC: ${customer.ifscCode}` : '',
    customer.micrCode ? `MICR: ${customer.micrCode}` : '',
    customer.upiId ? `UPI ID: ${customer.upiId}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const kycNotesCopyText = [
    customer.aadhaarNumber ? `Aadhaar No: ${customer.aadhaarNumber}` : '',
    customer.panNumber ? `PAN Card: ${customer.panNumber}` : '',
    customer.notes ? `Notes: ${customer.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const allProfileCopyText = [identityCopyText, bankingCopyText, kycNotesCopyText]
    .filter(Boolean)
    .join('\n\n');

  const handleOpenLoan = (loanId: string) => {
    setEditingLoanId(loanId);
  };

  const exitEditMode = () => {
    setManualEditState(false);
    if (queryWantsEdit) {
      router.replace(`/customers/${customer.id}`);
    }
  };

  return (
    <div className={`${styles.customersPage} space-y-3 sm:space-y-4`}>
      {/* ─── Compact Executive Header ─── */}
      <div className={`${styles.customersHeader} p-3 sm:px-5 sm:py-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3`}>
        <div className={styles.headerAccent} />
        <div className="flex items-center gap-2.5 sm:gap-3 pl-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setSelectedCustomerId(null);
              router.push('/customers');
            }}
            className={`${styles.actionBtnSecondary} p-2 rounded-xl cursor-pointer shrink-0`}
            title="Back to Customers List"
            aria-label="Back to Customers List"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold text-slate-950 font-serif break-words leading-tight">
                {customer.name}
              </h1>
              {customer.codeNo && (
                <span className="text-[10px] sm:text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 font-bold">
                  {customer.codeNo}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5 flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3 h-3 text-[#C5A059]" />
                <strong className="text-slate-800">{customer.place || 'CHENNAI'}</strong>
              </span>
              {formattedPhone && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Phone className="w-3 h-3 text-[#C5A059]" />
                    <strong className="text-slate-800">{formattedPhone}</strong>
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 pl-2 sm:pl-0 shrink-0 flex-wrap">
          {!isEditing && (
            <button
              type="button"
              onClick={() => setManualEditState(true)}
              className={`${styles.actionBtnPrimary} px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Profile</span>
            </button>
          )}
          {loanRows.length === 0 ? (
            <span className="text-[10px] sm:text-[11px] font-mono font-bold text-slate-600 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-full">
              No Loans
            </span>
          ) : isAllClosed ? (
            <span className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-mono font-bold text-slate-700 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-full">
              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              Closed · Settled
            </span>
          ) : (
            <span className="text-[10px] sm:text-[11px] font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 px-2.5 py-1 rounded-full">
              Active Client
            </span>
          )}
        </div>
      </div>

      {/* ─── Clear 4-Card Loan Financial Summary (Bought / Paid / Balance Due / Status) ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#701A35] font-mono leading-tight">
              Total Bought
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-[#701A35]/10 text-[#701A35] items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalBorrowed}
            size="lg"
            amountClassName="text-[#701A35] font-black text-sm sm:text-xl leading-none tracking-tight"
          />
          <div className={`${styles.kpiFooter} text-[10px] text-slate-600 font-medium`}>
            Across {loanRows.length} {loanRows.length === 1 ? 'loan' : 'loans'}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-900 font-mono leading-tight">
              Amount Paid
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalPaid}
            size="lg"
            amountClassName="text-emerald-700 font-black text-sm sm:text-xl leading-none tracking-tight"
          />
          <div className={`${styles.kpiFooter} text-[10px] text-emerald-800 font-semibold`}>
            {paidEmis} / {totalEmis} EMIs paid
          </div>
        </div>

        <div className={`${styles.kpiCard} ${totalBalance > 0 ? styles.kpiMaroon : styles.kpiEmerald} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider font-mono leading-tight ${totalBalance > 0 ? 'text-rose-900' : 'text-emerald-900'}`}>
              Balance Due
            </span>
            <div className={`hidden sm:flex w-6 h-6 rounded-lg items-center justify-center shrink-0 ${totalBalance > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
              <Calendar className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalBalance}
            size="lg"
            amountClassName={`font-black text-sm sm:text-xl leading-none tracking-tight ${totalBalance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}
          />
          <div className={`${styles.kpiFooter} text-[10px] font-semibold ${totalBalance > 0 ? 'text-rose-800' : 'text-emerald-800'}`}>
            {totalBalance > 0 ? 'Remaining to collect' : 'Fully settled'}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiGold} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-900 font-mono leading-tight">
              Loan Status
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-amber-100 text-amber-800 items-center justify-center shrink-0">
              <FileCheck2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 flex-wrap">
            {activeLoansCount > 0 && (
              <span className="text-sm sm:text-lg font-black text-amber-800 font-mono leading-none tracking-tight tabular-nums">
                {activeLoansCount} Active
              </span>
            )}
            {closedLoansCount > 0 && (
              <span className="text-xs sm:text-sm font-extrabold text-emerald-700 font-mono leading-none tabular-nums">
                {activeLoansCount > 0 ? '· ' : ''}{closedLoansCount} Closed
              </span>
            )}
            {loanRows.length === 0 && (
              <span className="text-sm sm:text-lg font-black text-slate-600 font-mono leading-none">
                0 Loans
              </span>
            )}
          </div>
          <div className={`${styles.kpiFooter} text-[10px] text-amber-800 font-semibold`}>
            {totalEmis} total EMIs scheduled
          </div>
        </div>
      </div>

      {/* ─── Main Workspace: Inline Compact Editor OR Left-to-Right Profile Bento + Full-Width Loans Portfolio ─── */}
      {isEditing ? (
        <CustomerProfileEditor
          key={`edit-${customer.id}`}
          customer={customer}
          onCancel={exitEditMode}
          onSaved={exitEditMode}
        />
      ) : (
        <div className={styles.detailViewGrid}>
          {/* Full-Width Left-to-Right Client Profile, KYC, Bank & Notes Bento */}
          <div className={`${styles.customersSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
            <div className={`flex flex-wrap items-center justify-between pb-2.5 border-b ${styles.detailDivider} gap-2`}>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h2 className="text-[11px] sm:text-xs font-bold text-slate-900 uppercase tracking-wider font-mono leading-snug">
                  Client Profile &amp; Banking Details
                </h2>
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 font-bold shrink-0">
                  <ShieldCheck className="w-3 h-3" /> Verified
                </span>
              </div>
              <CopyValueButton
                value={allProfileCopyText}
                label="All Profile & Banking Details"
                compact={false}
              />
            </div>

            <div className={styles.detailProfileBento3}>
              {/* Column 1: Identity & Contact */}
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Identity &amp; Contact</span>
                  </span>
                  <CopyValueButton value={identityCopyText} label="Identity & Contact" compact={false} />
                </div>

                <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Client Name</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-slate-900 font-bold text-xs sm:text-sm break-words min-w-0">
                        {customer.name}
                      </span>
                      <CopyValueButton value={customer.name} label="Client Name" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Mobile Number</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-slate-800 font-mono font-semibold flex items-start gap-1 min-w-0">
                        <Phone className="w-3 h-3 text-[#C5A059] shrink-0 mt-0.5" />
                        <span className="break-all">{formattedPhone || '—'}</span>
                      </span>
                      <CopyValueButton value={formattedPhone} label="Mobile Number" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Place / City</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="flex items-start gap-1 text-slate-800 font-medium min-w-0">
                        <MapPin className="w-3 h-3 text-[#C5A059] shrink-0 mt-0.5" />
                        <span className="break-words">{customer.place || '—'}</span>
                      </div>
                      <CopyValueButton value={customer.place} label="Place / City" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Balance Due</span>
                    <div className="flex items-center justify-between gap-1.5">
                      <MoneyDisplay
                        amount={totalBalance}
                        size="sm"
                        amountClassName={totalBalance > 0 ? 'text-rose-700 font-bold block' : 'text-emerald-700 font-bold block'}
                      />
                      <CopyValueButton
                        value={String(totalBalance)}
                        label="Balance Due"
                      />
                    </div>
                  </div>

                  <div className="col-span-2 min-w-0">
                    <span className={styles.compactLabel}>Address</span>
                    <div className="flex items-start justify-between gap-1.5 text-slate-700 leading-snug">
                      <div className="flex items-start gap-1.5 min-w-0">
                        <Home className="w-3 h-3 text-[#C5A059] shrink-0 mt-0.5" />
                        <span className="whitespace-pre-line break-words">{customer.address || '—'}</span>
                      </div>
                      <CopyValueButton value={customer.address} label="Address" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Column 2: Bank Account & UPI */}
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Bank Account &amp; UPI</span>
                  </span>
                  <CopyValueButton value={bankingCopyText} label="Bank Account & UPI" compact={false} />
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Account Holder</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-semibold text-slate-900 break-words min-w-0">
                        {customer.bankAccountName || '—'}
                      </span>
                      <CopyValueButton value={customer.bankAccountName} label="Account Holder" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Bank &amp; Branch</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-semibold text-slate-900 break-words min-w-0">
                        {bankBranchCombined || '—'}
                      </span>
                      <CopyValueButton value={bankBranchCombined} label="Bank & Branch" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Account Number</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 break-all min-w-0">
                        {customer.bankAccountNumber || '—'}
                      </span>
                      <CopyValueButton value={customer.bankAccountNumber} label="Account Number" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>IFSC / MICR</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 break-words min-w-0">
                        {ifscMicrCombined || '—'}
                      </span>
                      <CopyValueButton value={ifscMicrCombined} label="IFSC / MICR" />
                    </div>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <span className={styles.compactLabel}>UPI ID</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 break-all min-w-0">
                        {customer.upiId || '—'}
                      </span>
                      <CopyValueButton value={customer.upiId} label="UPI ID" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Column 3: KYC Identity & Notes */}
              <div className={`${styles.detailSubCard} sm:col-span-2 lg:col-span-1 flex flex-col justify-between gap-2.5`}>
                <div>
                  <div className={styles.detailSubSectionTitle}>
                    <span className="inline-flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                      <span>KYC &amp; Notes</span>
                    </span>
                    <CopyValueButton value={kycNotesCopyText} label="KYC & Notes" compact={false} />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs mb-2.5">
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Aadhaar No</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono font-semibold text-slate-900 break-all min-w-0">
                          {customer.aadhaarNumber || '—'}
                        </span>
                        <CopyValueButton value={customer.aadhaarNumber} label="Aadhaar Number" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>PAN Card</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono font-semibold text-slate-900 uppercase min-w-0 break-all">
                          {customer.panNumber || '—'}
                        </span>
                        <CopyValueButton value={customer.panNumber} label="PAN Card" />
                      </div>
                    </div>
                  </div>
                  <div className={`min-w-0 pt-2 border-t ${styles.detailDivider}`}>
                    <div className="flex items-center justify-between gap-1.5 mb-0.5">
                      <span className={styles.compactLabel}>Notes &amp; Remarks</span>
                      <CopyValueButton value={customer.notes} label="Notes" />
                    </div>
                    <p className="text-xs text-slate-700 whitespace-pre-line leading-snug break-words">
                      {customer.notes || 'No notes recorded.'}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width Loans Portfolio Below */}
          <div className={`${styles.customersSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
            <div className={`flex items-center justify-between pb-2 border-b ${styles.detailDivider} gap-2`}>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-sm sm:text-base font-bold text-slate-950 font-serif">
                  Loans Portfolio
                </h2>
                <span className="text-[11px] text-slate-500 font-medium hidden sm:inline">
                  · All facilities associated with {customer.name}
                </span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                <span className="text-[11px] font-mono font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200 shrink-0">
                  {loanRows.length} {loanRows.length === 1 ? 'Loan' : 'Loans'}
                </span>
              </div>
            </div>

            {loanRows.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs">
                <TrendingUp className="w-8 h-8 mx-auto mb-2 opacity-60" />
                <p>No loan records found for this client.</p>
              </div>
            ) : (
              <>
                <div className="sm:hidden flex items-center justify-end pb-1">
                  <span className="text-[10px] font-mono text-slate-400">← Swipe table →</span>
                </div>

                {/* Unified Excel Box Grid Table (Mobile Side-Scroll & Desktop Full Width) */}
                <div className={styles.boxGridContainer}>
                  <table className={styles.excelTable}>
                    <colgroup>
                      <col style={{ width: '8.5%' }} />
                      <col style={{ width: '9.5%' }} />
                      <col style={{ width: '25%' }} />
                      <col style={{ width: '11%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '11%' }} />
                      <col style={{ width: '6.5%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '8.5%' }} />
                    </colgroup>
                    <thead>
                      <tr className={`${styles.excelHeaderRow} text-[10px] font-mono font-bold uppercase tracking-wider`}>
                        <th className={`${styles.excelTh} text-left whitespace-nowrap`}>Loan Code</th>
                        <th className={`${styles.excelTh} text-left whitespace-nowrap`}>Start Date</th>
                        <th className={`${styles.excelTh} text-left whitespace-nowrap`}>Company Split</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Bought (₹)</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Paid (₹)</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Balance Due</th>
                        <th className={`${styles.excelTh} text-center whitespace-nowrap`}>EMIs</th>
                        <th className={`${styles.excelTh} text-center whitespace-nowrap`}>Status</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Excel</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loanRows.map(({ loan: l, total, paid, balance, paidEmis: lPaidEmis, totalEmis: lTotalEmis, splits, derivedStatus }) => (
                        <tr
                          key={l.id}
                          onClick={() => handleOpenLoan(l.id)}
                          className={`${styles.excelRow} cursor-pointer`}
                        >
                          <td className={`${styles.excelTd} ${styles.excelRowFirstTd} font-mono font-bold text-[#701A35] text-xs whitespace-nowrap`}>
                            {l.codeNo || l.id}
                          </td>
                          <td className={`${styles.excelTd} font-mono text-slate-600 text-xs whitespace-nowrap`}>
                            {l.startDate}
                          </td>
                          <td className={styles.excelTd}>
                            {splits.length > 0 ? (
                              <div className={styles.splitMiniList}>
                                {splits.map((sp) => (
                                  <div key={sp.code} className={styles.splitMiniRow}>
                                    <span className={styles.splitCodeTag}>{sp.code}</span>
                                    <span className={styles.splitPctCell}>{sp.percent}%</span>
                                    <span className={styles.splitAmtCell}>₹{sp.amount.toLocaleString('en-IN')}</span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 font-mono text-[11px]">—</span>
                            )}
                          </td>
                          <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                            <MoneyDisplay
                              amount={total}
                              size="sm"
                              amountClassName="text-slate-900 font-bold block text-right"
                            />
                          </td>
                          <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                            <MoneyDisplay
                              amount={paid}
                              size="sm"
                              amountClassName="text-emerald-600 font-bold block text-right"
                            />
                          </td>
                          <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                            <MoneyDisplay
                              amount={balance}
                              size="sm"
                              amountClassName={balance > 0 ? 'text-rose-500 font-extrabold block text-right' : 'text-emerald-600 font-extrabold block text-right'}
                            />
                          </td>
                          <td className={`${styles.excelTd} text-center font-mono font-bold text-slate-700 text-xs whitespace-nowrap`}>
                            {lPaidEmis} / {lTotalEmis}
                          </td>
                          <td className={`${styles.excelTd} text-center whitespace-nowrap`}>
                            <StatusPill status={derivedStatus} size="xs" />
                          </td>
                          <td className={`${styles.excelTd} text-right whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleOpenLoan(l.id)}
                              className={`${styles.actionBtnSecondary} px-2.5 py-1 text-xs font-bold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap`}
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 text-[#701A35]" />
                              <span>View</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-mono text-xs font-extrabold">
                        <td className={`${styles.excelFootTd} text-[#701A35] uppercase whitespace-nowrap`} colSpan={2}>
                          TOTAL ({loanRows.length} {loanRows.length === 1 ? 'Loan' : 'Loans'})
                        </td>
                        <td className={styles.excelFootTd}>
                          {customerCompanySplits.length > 0 ? (
                            <div className={`${styles.splitMiniList} ${styles.splitMiniListTotal}`}>
                              {customerCompanySplits.map((sp) => (
                                <div key={sp.code} className={styles.splitMiniRow}>
                                  <span className={styles.splitCodeTag}>{sp.code}</span>
                                  <span className={styles.splitPctCell}>{sp.percent}%</span>
                                  <span className={styles.splitAmtCell}>₹{sp.amount.toLocaleString('en-IN')}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className={`${styles.excelFootTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay amount={totalBorrowed} size="sm" amountClassName="text-slate-900 font-black block text-right" />
                        </td>
                        <td className={`${styles.excelFootTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay amount={totalPaid} size="sm" amountClassName="text-emerald-600 font-black block text-right" />
                        </td>
                        <td className={`${styles.excelFootTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay
                            amount={totalBalance}
                            size="sm"
                            amountClassName={totalBalance > 0 ? 'text-rose-500 font-black block text-right' : 'text-emerald-600 font-black block text-right'}
                          />
                        </td>
                        <td className={`${styles.excelFootTd} text-center text-slate-700 whitespace-nowrap`}>
                          {paidEmis} / {totalEmis}
                        </td>
                        <td className={`${styles.excelFootTd} text-center whitespace-nowrap`} colSpan={2}>
                          {isAllClosed ? (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                              All Settled
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                              {activeLoansCount} Active
                            </span>
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {selectedEditLoan && (
        <EditLoanExcelModal
          isOpen={!!selectedEditLoan}
          onClose={() => setEditingLoanId(null)}
          loan={selectedEditLoan}
        />
      )}
    </div>
  );
};
