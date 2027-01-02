'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp } from '@/lib/store';
import { Company, CompanyBankAccount } from '@/lib/types';
import {
  Building2,
  ArrowLeft,
  ArrowUpRight,
  Search,
  X,
  Edit3,
  Save,
  Landmark,
  ShieldCheck,
  Wallet,
  TrendingUp,
  Copy,
  Check,
  Plus,
  Trash2,
  Loader2,
  FileText,
  FileSpreadsheet,
  CreditCard,
  CheckCircle2,
  Calendar,
} from 'lucide-react';
import { StatusPill } from '@/components/ui/StatusPill';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { CustomSelect } from '@/components/ui/CustomSelect';
import {
  buildCompanyExportFilename,
  exportCompaniesToExcel,
  exportCompaniesToPDF,
} from '@/lib/exportUtils';
import { COUNTRY_CODE_OPTIONS } from '@/app/customers/_components/customerFields';
import { buildCompanyExportRow, computeCompanyLoansMetrics } from './companyMetrics';
import styles from './CompaniesListView.module.css';

const EditLoanExcelModal = dynamic(
  () => import('@/app/loans/_components/EditLoanExcelModal').then((module) => module.EditLoanExcelModal),
  { ssr: false }
);

type CompanyEditorTab = 'all' | 'identity' | 'banking' | 'notes';

const OWNERSHIP_OPTIONS = [
  { value: 'internal', label: 'ASR GROUP Internal Entity', triggerLabel: 'ASR GROUP' },
  { value: 'outside', label: 'Outside-Party Syndicate', triggerLabel: 'Outside Party' },
];

const OPENING_TYPE_OPTIONS = [
  { value: 'DEBIT', label: 'Debit (Dr)', triggerLabel: 'Dr' },
  { value: 'CREDIT', label: 'Credit (Cr)', triggerLabel: 'Cr' },
];

function formatCompanyPhone(company: Pick<Company, 'phoneCountryCode' | 'phone'>): string {
  const num = String(company.phone || '').trim();
  if (!num) return '';
  const code = String(company.phoneCountryCode || '').trim();
  if (!code || num.startsWith('+')) return num;
  return `${code} ${num}`;
}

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

interface CompanyProfileEditorProps {
  company: Company;
  onCancel: () => void;
  onSaved: () => void;
}

const CompanyProfileEditor: React.FC<CompanyProfileEditorProps> = ({
  company,
  onCancel,
  onSaved,
}) => {
  const { updateCompany, showToast } = useApp();
  const [activeSection, setActiveSection] = useState<CompanyEditorTab>('all');
  const [isSaving, setIsSaving] = useState(false);

  const [name, setName] = useState(company.name || '');
  const [shortCode, setShortCode] = useState(company.shortCode || '');
  const [isOutsideParty, setIsOutsideParty] = useState(Boolean(company.isOutsideParty));
  const [openingBalance, setOpeningBalance] = useState(
    company.openingBalance !== undefined ? String(company.openingBalance) : '0'
  );
  const [openingBalanceType, setOpeningBalanceType] = useState<'DEBIT' | 'CREDIT'>(
    company.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT'
  );
  const [gstNumber, setGstNumber] = useState(company.gstNumber || '');
  const [ownerName, setOwnerName] = useState(company.ownerName || '');
  const [phoneCountryCode, setPhoneCountryCode] = useState(company.phoneCountryCode || '+91');
  const [phone, setPhone] = useState(company.phone || '');
  const [address, setAddress] = useState(company.address || '');
  const [aadhaarNumber, setAadhaarNumber] = useState(company.aadhaarNumber || '');
  const [panNumber, setPanNumber] = useState(company.panNumber || '');

  // Primary bank
  const [bankAccountName, setBankAccountName] = useState(company.bankAccountName || '');
  const [bankName, setBankName] = useState(company.bankName || '');
  const [bankBranch, setBankBranch] = useState(company.bankBranch || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(company.bankAccountNumber || '');
  const [ifscCode, setIfscCode] = useState(company.ifscCode || '');
  const [micrCode, setMicrCode] = useState(company.micrCode || '');
  const [upiId, setUpiId] = useState(company.upiId || '');

  // Dynamic extra bank accounts
  const [extraBanks, setExtraBanks] = useState<CompanyBankAccount[]>(
    company.extraBankAccounts || []
  );
  const [notes, setNotes] = useState(company.notes || '');

  const showIdentity = activeSection === 'all' || activeSection === 'identity';
  const showBanking = activeSection === 'all' || activeSection === 'banking';
  const showNotes = activeSection === 'all' || activeSection === 'notes';

  const sectionTabs: { id: CompanyEditorTab; mobileLabel: string; label: string }[] = [
    { id: 'all', mobileLabel: 'All', label: 'All Fields' },
    { id: 'identity', mobileLabel: 'Identity', label: 'Identity & KYC' },
    { id: 'banking', mobileLabel: `Bank (${1 + extraBanks.length})`, label: `Bank (${1 + extraBanks.length})` },
    { id: 'notes', mobileLabel: 'Notes', label: 'Notes' },
  ];

  const handleAddExtraBank = () => {
    setExtraBanks((prev) => [
      ...prev,
      {
        id: `bank-${Date.now()}-${prev.length + 1}`,
        label: '',
        bankAccountName: '',
        bankName: '',
        bankBranch: '',
        bankAccountNumber: '',
        ifscCode: '',
        micrCode: '',
        upiId: '',
      },
    ]);
  };

  const handleUpdateExtraBank = (idx: number, patch: Partial<CompanyBankAccount>) => {
    setExtraBanks((prev) => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleRemoveExtraBank = (idx: number) => {
    setExtraBanks((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !shortCode.trim()) {
      showToast('Validation Error', 'Company Name and Short Code are required.', 'warning');
      return;
    }

    const numericOpening = openingBalance.trim() === '' ? 0 : Number(openingBalance);
    if (!Number.isFinite(numericOpening) || numericOpening < 0) {
      showToast('Validation Error', 'Opening Balance must be zero or a positive number.', 'warning');
      return;
    }

    for (let i = 0; i < extraBanks.length; i++) {
      const b = extraBanks[i];
      const hasAnyValue = Boolean(
        b.label?.trim() ||
          b.bankAccountName?.trim() ||
          b.bankName?.trim() ||
          b.bankBranch?.trim() ||
          b.bankAccountNumber?.trim() ||
          b.ifscCode?.trim() ||
          b.micrCode?.trim() ||
          b.upiId?.trim()
      );
      if (!hasAnyValue) {
        showToast(
          'Incomplete Extra Bank',
          `Enter Bank Name, Account No, or UPI ID for Extra Bank #${i + 1}, or click delete to remove it.`,
          'warning'
        );
        return;
      }
    }

    setIsSaving(true);
    try {
      const updated = await updateCompany(company.id, {
        name: name.trim(),
        shortCode: shortCode.trim().toUpperCase(),
        isOutsideParty,
        openingBalance: numericOpening,
        openingBalanceType,
        gstNumber: gstNumber.trim().toUpperCase(),
        ownerName: ownerName.trim(),
        phoneCountryCode: phone.trim() ? phoneCountryCode : '',
        phone: phone.trim(),
        address: address.trim(),
        aadhaarNumber: aadhaarNumber.trim(),
        panNumber: panNumber.trim().toUpperCase(),
        bankAccountName: bankAccountName.trim(),
        bankName: bankName.trim(),
        bankBranch: bankBranch.trim(),
        bankAccountNumber: bankAccountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        micrCode: micrCode.trim(),
        upiId: upiId.trim(),
        extraBankAccounts: extraBanks,
        notes: notes.trim(),
      });
      if (updated) {
        onSaved();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={`${styles.companiesSurface} rounded-2xl p-3.5 sm:p-5 space-y-3.5 animate-in fade-in duration-150`}
    >
      {/* Compact Workspace Toolbar matching Customer Editor */}
      <div className={`flex flex-col md:flex-row md:items-center justify-between gap-2.5 pb-3 border-b ${styles.detailDivider}`}>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm sm:text-base font-bold text-slate-950 font-serif flex items-center gap-1.5">
              <Edit3 className="w-4 h-4 text-[#C5A059] shrink-0" />
              <span>Edit Company Profile</span>
            </h2>
            <span className={styles.detailBadgeGold}>
              <CheckCircle2 className="w-3 h-3" />
              <span>Name &amp; Code Required</span>
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Fast entry layout — fill only what you need and save directly to the database.
          </p>
        </div>

        <div className="w-full md:w-auto flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0">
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
                <span className="sm:hidden">{tab.mobileLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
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

      {/* Compact Two-Column Left-to-Right Bento Grid */}
      <div className={activeSection === 'all' ? styles.detailEditorBentoGrid : 'space-y-3'}>
        {/* Left Column: Entity Identity, Contact, Address & Owner KYC */}
        {showIdentity && (
          <div className="space-y-3 min-w-0">
            <div className={styles.detailSubCard}>
              <div className={styles.detailSubSectionTitle}>
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>Identity, GST, Contact &amp; Address</span>
                </span>
                <span className="text-[9px] font-normal opacity-75 normal-case">Core info</span>
              </div>

              <div className="space-y-2.5">
                <div className={styles.detailFormGrid3}>
                  <div>
                    <label className={styles.compactLabel}>
                      Company Name <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      placeholder="Full entity name"
                      className={`${styles.searchInput} ${styles.compactInput} font-semibold`}
                    />
                  </div>

                  <div>
                    <label className={styles.compactLabel}>
                      Short Code <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={shortCode}
                      onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                      required
                      placeholder="e.g. ABC"
                      className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase font-bold`}
                    />
                  </div>

                  <div>
                    <label className={styles.compactLabel}>Ownership</label>
                    <CustomSelect
                      value={isOutsideParty ? 'outside' : 'internal'}
                      options={OWNERSHIP_OPTIONS}
                      onChange={(val) => setIsOutsideParty(val === 'outside')}
                      size="sm"
                      noTruncate
                      buttonClassName="h-9 px-2.5 rounded-[0.625rem] text-xs font-semibold"
                      menuClassName="min-w-[210px]"
                    />
                  </div>
                </div>

                <div className={styles.detailFormGrid2}>
                  <div>
                    <label className={styles.compactLabel}>GST Number (GSTIN)</label>
                    <input
                      type="text"
                      value={gstNumber}
                      onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. 33AABCA1234F1Z5"
                      className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
                    />
                  </div>

                  <div>
                    <label className={styles.compactLabel}>Owner / Proprietor Name</label>
                    <input
                      type="text"
                      value={ownerName}
                      onChange={(e) => setOwnerName(e.target.value)}
                      placeholder="Director or proprietor"
                      className={`${styles.searchInput} ${styles.compactInput}`}
                    />
                  </div>
                </div>

                <div className={styles.detailRowContact}>
                  <div>
                    <label className={styles.compactLabel}>Contact Number</label>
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
                    <label className={styles.compactLabel}>Opening Balance (₹)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={openingBalance}
                        onChange={(e) => setOpeningBalance(e.target.value)}
                        placeholder="0"
                        className={`${styles.searchInput} ${styles.compactInput} font-mono flex-1 min-w-0`}
                      />
                      <div className="w-[68px] shrink-0">
                        <CustomSelect
                          value={openingBalanceType}
                          options={OPENING_TYPE_OPTIONS}
                          onChange={(val) =>
                            setOpeningBalanceType(val === 'CREDIT' ? 'CREDIT' : 'DEBIT')
                          }
                          size="sm"
                          noTruncate
                          buttonClassName="h-9 px-2 rounded-[0.625rem] text-xs font-bold font-mono"
                          menuClassName="min-w-[130px]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <label className={styles.compactLabel}>Registered / Office Address</label>
                  <textarea
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Door No, Street, Area, City, Pincode..."
                    className={`${styles.searchInput} ${styles.compactTextarea}`}
                  />
                </div>
              </div>
            </div>

            {/* KYC Documents Sub-Card */}
            <div className={styles.detailSubCard}>
              <div className={styles.detailSubSectionTitle}>
                <span className="inline-flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                  <span>Owner KYC Documents</span>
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

        {/* Right Column: Primary & Extra Bank Accounts + Notes */}
        {(showBanking || showNotes) && (
          <div className="space-y-3 min-w-0">
            {showBanking && (
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Bank Account &amp; UPI Details</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleAddExtraBank}
                    className={`${styles.copySectionBtn} cursor-pointer normal-case whitespace-nowrap`}
                  >
                    <Plus className="w-3 h-3 shrink-0" />
                    <span className="sm:hidden">Extra Bank</span>
                    <span className="hidden sm:inline">Add Extra Bank</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className={styles.detailFormGrid2}>
                    <div>
                      <label className={styles.compactLabel}>Account Holder Name</label>
                      <input
                        type="text"
                        value={bankAccountName}
                        onChange={(e) => setBankAccountName(e.target.value)}
                        placeholder="Account holder / company"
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
                      placeholder="e.g. company@hdfcbank"
                      className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                    />
                  </div>

                  {/* Additional Extra Bank Accounts */}
                  {extraBanks.map((bank, idx) => (
                    <div
                      key={bank.id}
                      className="mt-2 pt-2.5 border-t border-dashed border-[#C5A059]/35 space-y-2 animate-in fade-in duration-150"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-[#C5A059]">
                          Extra Bank Account #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraBank(idx)}
                          className={`${styles.rowActionBtn} ${styles.rowActionDelete} !w-6 !h-6 cursor-pointer`}
                          title="Remove extra bank account"
                          aria-label={`Remove extra bank ${idx + 1}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div className={styles.detailFormGrid2}>
                        <div>
                          <label className={styles.compactLabel}>Account Label</label>
                          <input
                            type="text"
                            value={bank.label || ''}
                            onChange={(e) => handleUpdateExtraBank(idx, { label: e.target.value })}
                            placeholder="e.g. Collection A/c, OD A/c"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>Account Holder</label>
                          <input
                            type="text"
                            value={bank.bankAccountName || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, { bankAccountName: e.target.value })
                            }
                            placeholder="Holder name"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>Bank Name</label>
                          <input
                            type="text"
                            value={bank.bankName || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, { bankName: e.target.value })
                            }
                            placeholder="Bank name"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>Branch Name</label>
                          <input
                            type="text"
                            value={bank.bankBranch || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, { bankBranch: e.target.value })
                            }
                            placeholder="Branch name"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>Account Number</label>
                          <input
                            type="text"
                            value={bank.bankAccountNumber || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, { bankAccountNumber: e.target.value })
                            }
                            placeholder="Account no"
                            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>IFSC Code</label>
                          <input
                            type="text"
                            value={bank.ifscCode || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, {
                                ifscCode: e.target.value.toUpperCase(),
                              })
                            }
                            placeholder="IFSC"
                            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>MICR Code</label>
                          <input
                            type="text"
                            value={bank.micrCode || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, { micrCode: e.target.value })
                            }
                            placeholder="MICR"
                            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                          />
                        </div>
                        <div>
                          <label className={styles.compactLabel}>UPI ID</label>
                          <input
                            type="text"
                            value={bank.upiId || ''}
                            onChange={(e) =>
                              handleUpdateExtraBank(idx, { upiId: e.target.value })
                            }
                            placeholder="UPI ID"
                            className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                          />
                        </div>
                      </div>
                    </div>
                  ))}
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
                  placeholder="Syndicate instructions, authorized signatories, or settlement preferences..."
                  className={`${styles.searchInput} ${styles.compactTextarea}`}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* Crisp Footer Save Bar */}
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
            className={`${styles.actionBtnPrimary} flex-[1.5] sm:flex-none px-4 sm:px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50`}
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : <Save className="w-3.5 h-3.5 shrink-0" />}
            <span>
              {isSaving ? (
                'Saving...'
              ) : (
                <>
                  <span className="sm:hidden">Save &amp; Update</span>
                  <span className="hidden sm:inline">Save &amp; Update Profile</span>
                </>
              )}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
};

export const CompanyDetailsView: React.FC<{ companyId?: string }> = ({
  companyId: routeCompanyId,
}) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    companies,
    selectedCompanyId,
    setSelectedCompanyId,
    loans,
    showToast,
    isLoading,
  } = useApp();

  const [loanSearchQuery, setLoanSearchQuery] = useState('');
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);
  const [manualEditState, setManualEditState] = useState<boolean | null>(null);
  const [exportFormatActive, setExportFormatActive] = useState<'excel' | 'pdf' | null>(null);
  const queryWantsEdit = searchParams.get('edit') === '1';
  const isEditing = manualEditState !== null ? manualEditState : queryWantsEdit;

  const editingLoan = useMemo(
    () => (editingLoanId ? loans.find((l) => l.id === editingLoanId) || null : null),
    [loans, editingLoanId]
  );

  const rawCompanyId = routeCompanyId ?? selectedCompanyId ?? '';
  let decodedCompanyId = String(rawCompanyId);
  try {
    decodedCompanyId = decodeURIComponent(decodedCompanyId);
  } catch {
    // Keep raw value if malformed URI sequence
  }
  const cleanSelectedId = decodedCompanyId.trim().toLowerCase();

  const company = companies.find(
    (c) =>
      c.id.trim().toLowerCase() === cleanSelectedId ||
      c.shortCode.trim().toLowerCase() === cleanSelectedId ||
      c.name.trim().toLowerCase() === cleanSelectedId
  );

  const portfolioMetrics = useMemo(
    () => (company ? computeCompanyLoansMetrics(company, loans) : null),
    [company, loans]
  );

  if (!company || !portfolioMetrics) {
    if (isLoading || !cleanSelectedId) {
      return (
        <div className="space-y-4">
          <div className={`${styles.shimmerBlock} h-20 rounded-2xl w-full`} />
          <div className={styles.detailKpiGrid}>
            <div className={`${styles.shimmerBlock} h-20 rounded-2xl`} />
            <div className={`${styles.shimmerBlock} h-20 rounded-2xl`} />
            <div className={`${styles.shimmerBlock} h-20 rounded-2xl`} />
          </div>
          <div className={`${styles.shimmerBlock} h-72 rounded-2xl w-full`} />
        </div>
      );
    }
    return (
      <div className={`${styles.companiesSurface} rounded-2xl p-10 text-center space-y-3`}>
        <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
        <h2 className="text-base font-bold text-slate-900 font-serif">Company Not Found</h2>
        <button
          type="button"
          onClick={() => {
            setSelectedCompanyId(null);
            router.push('/companies');
          }}
          className={`${styles.actionBtnPrimary} px-4 py-2 text-xs font-extrabold rounded-xl cursor-pointer`}
        >
          Back to Companies List
        </button>
      </div>
    );
  }

  const {
    totalFunded,
    totalPrincipal,
    totalInterest,
    totalCollected,
    totalBalanceDue,
    loansCount,
    activeLoansCount,
    closedLoansCount,
    paidEmis,
    totalEmis,
    loanRows,
  } = portfolioMetrics;

  const interestYieldPercent =
    totalFunded > 0 ? ((totalInterest / totalFunded) * 100).toFixed(1) : '0.0';

  const recoveryPercent =
    totalFunded > 0 ? Math.round((totalCollected / totalFunded) * 100) : 0;

  const normalizedLoanSearchQuery = loanSearchQuery.trim().toLowerCase();
  const filteredLoanRows = loanRows.filter((row) => {
    if (!normalizedLoanSearchQuery) return true;
    const l = row.loan;
    return [
      l.id,
      l.customerName,
      l.codeNo,
      l.place,
      l.startDate,
      l.status,
      row.derivedStatus,
      row.companyFundedAmount,
      row.companyFundedAmount.toLocaleString('en-IN'),
      row.companyCollectedAmount,
      row.companyBalanceAmount,
      row.splitPercent,
    ].some((value) =>
      String(value ?? '').toLowerCase().includes(normalizedLoanSearchQuery)
    );
  });

  const handleExportSingleCompany = async (format: 'excel' | 'pdf') => {
    if (exportFormatActive) return;
    setExportFormatActive(format);
    try {
      const exportRow = buildCompanyExportRow(company, loans);
      const filenamePrefix = buildCompanyExportFilename([exportRow], true);
      if (format === 'excel') {
        await exportCompaniesToExcel([exportRow], filenamePrefix, `${company.shortCode} · ${company.name}`);
      } else {
        await exportCompaniesToPDF([exportRow], filenamePrefix, `${company.shortCode} · ${company.name}`);
      }
      showToast(
        format === 'excel' ? 'Excel Downloaded' : 'PDF Downloaded',
        `Saved ${filenamePrefix}.${format === 'excel' ? 'xlsx' : 'pdf'}`,
        'success'
      );
    } finally {
      setExportFormatActive(null);
    }
  };

  const formattedPhone = formatCompanyPhone(company);
  const extraBanks = company.extraBankAccounts || [];
  const bankBranchCombined = [company.bankName, company.bankBranch].filter(Boolean).join(' · ');
  const ifscMicrCombined = [company.ifscCode, company.micrCode].filter(Boolean).join(' / ');

  const identityCopyText = [
    `Company Name: ${company.name}`,
    `Short Code: ${company.shortCode}`,
    `Ownership: ${company.isOutsideParty ? 'Outside Party Entity' : 'ASR GROUP Internal Entity'}`,
    company.gstNumber ? `GSTIN: ${company.gstNumber}` : '',
    company.ownerName ? `Owner Name: ${company.ownerName}` : '',
    formattedPhone ? `Contact: ${formattedPhone}` : '',
    company.openingBalance
      ? `Opening Balance: ${company.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'} ₹${company.openingBalance.toLocaleString('en-IN')}`
      : '',
    company.address ? `Address: ${company.address}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const formatBankCopy = (b: {
    label?: string;
    bankAccountName?: string;
    bankName?: string;
    bankBranch?: string;
    bankAccountNumber?: string;
    ifscCode?: string;
    micrCode?: string;
    upiId?: string;
  }) =>
    [
      b.label ? `Label: ${b.label}` : '',
      b.bankAccountName ? `Account Holder: ${b.bankAccountName}` : '',
      b.bankName ? `Bank: ${b.bankName}` : '',
      b.bankBranch ? `Branch: ${b.bankBranch}` : '',
      b.bankAccountNumber ? `Account No: ${b.bankAccountNumber}` : '',
      b.ifscCode ? `IFSC: ${b.ifscCode}` : '',
      b.micrCode ? `MICR: ${b.micrCode}` : '',
      b.upiId ? `UPI ID: ${b.upiId}` : '',
    ]
      .filter(Boolean)
      .join('\n');

  const kycNotesCopyText = [
    company.panNumber ? `PAN Card: ${company.panNumber}` : '',
    company.aadhaarNumber ? `Owner Aadhaar: ${company.aadhaarNumber}` : '',
    company.notes ? `Notes: ${company.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const allProfileCopyText = [
    identityCopyText,
    formatBankCopy(company),
    ...extraBanks.map((b) => formatBankCopy(b)),
    kycNotesCopyText,
  ]
    .filter(Boolean)
    .join('\n\n');

  const exitEditMode = () => {
    setManualEditState(false);
    if (queryWantsEdit) {
      router.replace(`/companies/${company.id}`);
    }
  };

  return (
    <div className={`${styles.companiesPage} space-y-3 sm:space-y-4`}>
      {/* ─── Compact Executive Header Bar with Glow Effect ─── */}
      <div className={`${styles.companiesHeader} p-3 sm:px-5 sm:py-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3`}>
        <div className={styles.headerAccent} />
        <div className="relative z-10 flex items-center gap-2.5 sm:gap-3 pl-2 min-w-0">
          <button
            type="button"
            onClick={() => {
              setSelectedCompanyId(null);
              router.push('/companies');
            }}
            className={`${styles.actionBtnSecondary} p-2 rounded-xl cursor-pointer shrink-0`}
            title="Back to All Companies"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className={`${styles.headerBadge} w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0`}>
            <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-xl font-bold text-slate-950 font-serif break-words">
                {company.name}
              </h1>
              <span className="font-mono text-[10px] font-extrabold px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[#701A35]">
                {company.shortCode}
              </span>
              <span
                className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                  company.isOutsideParty
                    ? 'bg-purple-50 text-purple-700 border-purple-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {company.isOutsideParty ? 'Outside Party' : 'ASR GROUP Own'}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5 truncate">
              {company.isOutsideParty ? 'Outside Party Entity' : 'ASR GROUP Internal Entity'}
              {company.gstNumber ? ` · GST: ${company.gstNumber}` : ''}
              {company.ownerName ? ` · Owner: ${company.ownerName}` : ''}
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto pl-2 sm:pl-0">
          <button
            type="button"
            onClick={() => handleExportSingleCompany('excel')}
            disabled={exportFormatActive !== null}
            className={`${styles.exportExcelBtn} px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45`}
            title={`Export ${company.shortCode} Report to Excel`}
          >
            {exportFormatActive === 'excel' ? (
              <Loader2 className="w-3.5 h-3.5 text-emerald-500 animate-spin shrink-0" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            )}
            <span>Excel</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportSingleCompany('pdf')}
            disabled={exportFormatActive !== null}
            className={`${styles.exportPdfBtn} px-3 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45`}
            title={`Export ${company.shortCode} Report to PDF`}
          >
            {exportFormatActive === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 text-[#C5A059] animate-spin shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
            )}
            <span>PDF</span>
          </button>

          {isEditing ? (
            <button
              type="button"
              onClick={exitEditMode}
              className={`${styles.actionBtnSecondary} flex-1 sm:flex-none px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
              <span>View Profile</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setManualEditState(true)}
              className={`${styles.actionBtnPrimary} flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Company</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Clear 5-Card Company Financial Summary (Capital / Interest / Collected / Balance Due / Loans) ─── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#701A35] font-mono leading-tight whitespace-nowrap">
              Capital Funded
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-[#701A35]/10 text-[#701A35] items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalFunded}
            size="lg"
            amountClassName="text-[#701A35] font-black text-sm sm:text-xl leading-none tracking-tight"
          />
          <div className={`${styles.kpiFooter} text-[10px] text-slate-600 font-medium tabular-nums`}>
            {totalInterest > 0
              ? `Prin: ₹${totalPrincipal.toLocaleString('en-IN')} · ${loansCount} ${loansCount === 1 ? 'loan' : 'loans'}`
              : `Across ${loansCount} ${loansCount === 1 ? 'loan' : 'loans'}`}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiAmber} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-900 font-mono leading-tight whitespace-nowrap">
              Interest Earned
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-amber-100 text-amber-800 items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalInterest}
            size="lg"
            amountClassName="text-[#701A35] font-black text-sm sm:text-xl leading-none tracking-tight"
          />
          <div className={`${styles.kpiFooter} text-[10px] font-semibold tabular-nums ${
            company.isOutsideParty ? 'text-purple-700 dark:text-purple-300' : 'text-emerald-700 dark:text-emerald-300'
          }`}>
            {interestYieldPercent}% yield · {company.isOutsideParty ? 'Outside share' : 'ASR profit'}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-emerald-900 font-mono leading-tight whitespace-nowrap">
              Collected Back
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalCollected}
            size="lg"
            amountClassName="text-emerald-700 font-black text-sm sm:text-xl leading-none tracking-tight"
          />
          <div className={`${styles.kpiFooter} text-[10px] text-emerald-800 font-semibold`}>
            {recoveryPercent}% recovered
          </div>
        </div>

        <div className={`${styles.kpiCard} ${totalBalanceDue > 0 ? styles.kpiMaroon : styles.kpiEmerald} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider font-mono leading-tight whitespace-nowrap ${totalBalanceDue > 0 ? 'text-rose-900' : 'text-emerald-900'}`}>
              Balance Due
            </span>
            <div className={`hidden sm:flex w-6 h-6 rounded-lg items-center justify-center shrink-0 ${totalBalanceDue > 0 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
              <Calendar className="w-3.5 h-3.5" />
            </div>
          </div>
          <MoneyDisplay
            amount={totalBalanceDue}
            size="lg"
            amountClassName={`font-black text-sm sm:text-xl leading-none tracking-tight ${totalBalanceDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}
          />
          <div className={`${styles.kpiFooter} text-[10px] font-semibold ${totalBalanceDue > 0 ? 'text-rose-800' : 'text-emerald-800'}`}>
            {totalBalanceDue > 0 ? 'Pending from borrowers' : 'All dues settled'}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiPurple} ${styles.detailKpiCompact}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-purple-900 font-mono leading-tight whitespace-nowrap">
              Funded Loans
            </span>
            <div className="hidden sm:flex w-6 h-6 rounded-lg bg-purple-100 text-purple-700 items-center justify-center shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 flex-wrap">
            {activeLoansCount > 0 && (
              <span className="text-sm sm:text-lg font-black text-purple-700 font-mono leading-none tracking-tight tabular-nums">
                {activeLoansCount} Active
              </span>
            )}
            {closedLoansCount > 0 && (
              <span className="text-xs sm:text-sm font-extrabold text-emerald-700 font-mono leading-none tabular-nums">
                {activeLoansCount > 0 ? '· ' : ''}{closedLoansCount} Closed
              </span>
            )}
            {loansCount === 0 && (
              <span className="text-sm sm:text-lg font-black text-slate-600 font-mono leading-none">
                0 Loans
              </span>
            )}
          </div>
          <div className={`${styles.kpiFooter} text-[10px] text-purple-800 font-semibold`}>
            {paidEmis}/{totalEmis} EMIs paid · {company.isOutsideParty ? 'Outside party' : 'ASR own'}
          </div>
        </div>
      </div>

      {/* ─── Main Workspace: Inline Compact Editor OR Left-to-Right Profile Bento + Full-Width Funded Portfolio ─── */}
      {isEditing ? (
        <CompanyProfileEditor
          key={`edit-${company.id}`}
          company={company}
          onCancel={exitEditMode}
          onSaved={exitEditMode}
        />
      ) : (
        <div className={styles.detailViewGrid}>
          {/* Full-Width Left-to-Right Company Profile, Bank Accounts & KYC Bento */}
          <div className={`${styles.companiesSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
            <div className={`flex items-center justify-between pb-2.5 border-b ${styles.detailDivider} gap-2`}>
              <h2 className="text-[11px] sm:text-xs font-bold text-slate-900 uppercase tracking-wider font-mono leading-snug min-w-0">
                <span className="sm:hidden">Profile &amp; Banking</span>
                <span className="hidden sm:inline">Company Profile, KYC &amp; Banking Details</span>
              </h2>
              <CopyValueButton value={allProfileCopyText} label="Full company profile" compact={false} />
            </div>

            <div className={styles.detailProfileBento3}>
              {/* 1. Identity, GST, Contact & Address */}
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Identity &amp; GST</span>
                  </span>
                  <CopyValueButton value={identityCopyText} label="Identity details" compact={false} />
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Company Name</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-slate-900 font-semibold break-words min-w-0">{company.name}</span>
                        <CopyValueButton value={company.name} label="Company Name" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Short Code</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono font-bold text-slate-800 break-words min-w-0">{company.shortCode}</span>
                        <CopyValueButton value={company.shortCode} label="Short Code" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>GST Number</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-slate-900 font-semibold break-all min-w-0">
                          {company.gstNumber || '-'}
                        </span>
                        <CopyValueButton value={company.gstNumber} label="GST Number" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Owner / Proprietor</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-slate-900 font-semibold break-words min-w-0">
                          {company.ownerName || '-'}
                        </span>
                        <CopyValueButton value={company.ownerName} label="Owner Name" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Contact No</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-slate-900 font-semibold break-all min-w-0">
                          {formattedPhone || '-'}
                        </span>
                        <CopyValueButton value={formattedPhone} label="Contact number" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Opening Balance</span>
                      <span
                        className={`font-mono font-bold block ${
                          company.openingBalanceType === 'CREDIT' ? 'text-emerald-600' : 'text-[#701A35]'
                        }`}
                      >
                        {company.openingBalance
                          ? `${company.openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'} ₹${company.openingBalance.toLocaleString('en-IN')}`
                          : '₹0'}
                      </span>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Address</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-slate-800 whitespace-pre-line break-words min-w-0">
                        {company.address || '-'}
                      </span>
                      <CopyValueButton value={company.address} label="Address" />
                    </div>
                  </div>
                </div>
              </div>

              {/* 2. Bank Accounts & Extra Banks */}
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>Bank Accounts ({1 + extraBanks.length})</span>
                  </span>
                  <CopyValueButton value={formatBankCopy(company)} label="Primary bank details" compact={false} />
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Account Holder</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-slate-900 font-semibold break-words min-w-0">
                          {company.bankAccountName || '-'}
                        </span>
                        <CopyValueButton value={company.bankAccountName} label="Account holder" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Bank &amp; Branch</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-slate-900 font-semibold break-words min-w-0">
                          {bankBranchCombined || '-'}
                        </span>
                        <CopyValueButton value={bankBranchCombined} label="Bank and branch" />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>Account Number</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono font-bold text-slate-900 break-all min-w-0">
                          {company.bankAccountNumber || '-'}
                        </span>
                        <CopyValueButton value={company.bankAccountNumber} label="Account number" />
                      </div>
                    </div>
                    <div className="min-w-0">
                      <span className={styles.compactLabel}>IFSC / MICR</span>
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-slate-900 font-semibold break-all min-w-0">
                          {ifscMicrCombined || '-'}
                        </span>
                        <CopyValueButton value={ifscMicrCombined} label="IFSC / MICR" />
                      </div>
                    </div>
                  </div>

                  <div className="min-w-0">
                    <span className={styles.compactLabel}>UPI ID</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 break-all min-w-0">
                        {company.upiId || '-'}
                      </span>
                      <CopyValueButton value={company.upiId} label="UPI ID" />
                    </div>
                  </div>

                  {extraBanks.map((bank, idx) => (
                    <div
                      key={bank.id}
                      className="pt-2 border-t border-dashed border-[#C5A059]/35 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-extrabold uppercase text-[#C5A059]">
                          {bank.label || `Extra Bank #${idx + 1}`}
                        </span>
                        <CopyValueButton
                          value={formatBankCopy(bank)}
                          label={bank.label || `Extra Bank #${idx + 1}`}
                          compact={false}
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-900 break-words block">
                            {[bank.bankName, bank.bankBranch].filter(Boolean).join(' · ') ||
                              bank.bankAccountName ||
                              '-'}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-1 min-w-0">
                          <span className="font-mono font-bold text-slate-900 break-all">
                            {bank.bankAccountNumber || bank.upiId || '-'}
                          </span>
                          <CopyValueButton
                            value={bank.bankAccountNumber || bank.upiId}
                            label="Extra Account No"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* 3. Owner KYC & Notes */}
              <div className={styles.detailSubCard}>
                <div className={styles.detailSubSectionTitle}>
                  <span className="inline-flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                    <span>KYC &amp; Notes</span>
                  </span>
                  <CopyValueButton value={kycNotesCopyText} label="KYC & notes" compact={false} />
                </div>

                <div className="space-y-2 text-xs">
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Owner Aadhaar</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 break-all min-w-0">
                        {company.aadhaarNumber || '-'}
                      </span>
                      <CopyValueButton value={company.aadhaarNumber} label="Aadhaar number" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>PAN Card</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono font-semibold text-slate-900 uppercase break-all min-w-0">
                        {company.panNumber || '-'}
                      </span>
                      <CopyValueButton value={company.panNumber} label="PAN Card" />
                    </div>
                  </div>
                  <div className="min-w-0">
                    <span className={styles.compactLabel}>Notes</span>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-slate-700 whitespace-pre-line break-words min-w-0">
                        {company.notes || '-'}
                      </span>
                      <CopyValueButton value={company.notes} label="Notes" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-Width Funded Loans Portfolio */}
          <div className={`${styles.companiesSurface} rounded-2xl p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-bold text-slate-950 font-serif">
                  Funded Loans Portfolio
                </h2>
                <p className="mt-0.5 text-xs font-medium text-slate-600">
                  All facilities where {company.name} provided syndicate capital
                </p>
              </div>
              <div className="flex w-full sm:w-auto items-center gap-2">
                <label className={`${styles.searchInputWrap} relative flex-1 sm:w-64`}>
                  <span className="sr-only">Search funded loans</span>
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={loanSearchQuery}
                    onChange={(event) => setLoanSearchQuery(event.target.value)}
                    placeholder="Search funded loans..."
                    className={`${styles.searchInput} h-9 w-full rounded-xl pl-8 ${
                      loanSearchQuery ? 'pr-8' : 'pr-3'
                    } text-xs font-medium`}
                  />
                  {loanSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setLoanSearchQuery('')}
                      aria-label="Clear funded loan search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </label>
                <span className="inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)] px-2.5 text-xs font-mono font-bold text-slate-700">
                  {normalizedLoanSearchQuery
                    ? `${filteredLoanRows.length} of ${loanRows.length}`
                    : loanRows.length}{' '}
                  {loanRows.length === 1 ? 'Loan' : 'Loans'}
                </span>
              </div>
            </div>

            {loanRows.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                <Building2 className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p>No loan syndications on record for this company.</p>
              </div>
            ) : filteredLoanRows.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p>No funded loans match “{loanSearchQuery.trim()}”.</p>
              </div>
            ) : (
              <>
                <div className="sm:hidden flex items-center justify-end pb-1">
                  <span className="text-[10px] font-mono text-slate-400">← Swipe table →</span>
                </div>
                <div className={styles.boxGridContainer}>
                  <table className={styles.portfolioTable}>
                    <colgroup>
                      <col style={{ width: '18.5%' }} />
                      <col style={{ width: '8.5%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '6.5%' }} />
                      <col style={{ width: '11%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '9.5%' }} />
                      <col style={{ width: '10%' }} />
                      <col style={{ width: '8.5%' }} />
                      <col style={{ width: '7.5%' }} />
                    </colgroup>
                    <thead>
                      <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider`}>
                        <th className={`${styles.excelTh} text-left`}>Client / Borrower</th>
                        <th className={`${styles.excelTh} text-center whitespace-nowrap`}>Start Date</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Loan Total (₹)</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Split %</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>{company.shortCode} Funded</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Interest (₹)</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Collected (₹)</th>
                        <th className={`${styles.excelTh} text-right whitespace-nowrap`}>Balance Due</th>
                        <th className={`${styles.excelTh} text-center whitespace-nowrap`}>Status</th>
                        <th className={`${styles.excelTh} text-center whitespace-nowrap`}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLoanRows.map((row) => {
                        const l = row.loan;
                        return (
                          <tr
                            key={l.id}
                            onClick={() => setEditingLoanId(l.id)}
                            className={`${styles.excelRow} cursor-pointer group`}
                          >
                            <td className={`${styles.excelTd} ${styles.excelRowFirstTd}`}>
                              <div className="font-bold text-xs text-[#701A35] group-hover:underline break-words">
                                {l.customerName || l.id}
                              </div>
                              {l.codeNo && (
                                <span className="text-[10px] font-mono text-slate-500">{l.codeNo}</span>
                              )}
                            </td>
                            <td className={`${styles.excelTd} text-center font-mono text-xs text-slate-600 whitespace-nowrap`}>
                              {l.startDate}
                            </td>
                            <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                              <MoneyDisplay
                                amount={row.loanTotalAmount}
                                size="sm"
                                amountClassName="text-slate-600 font-semibold block text-right"
                              />
                            </td>
                            <td className={`${styles.excelTd} font-mono text-slate-700 text-right font-bold text-xs whitespace-nowrap tabular-nums`}>
                              {row.splitPercent}%
                            </td>
                            <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                              <MoneyDisplay
                                amount={row.companyFundedAmount}
                                size="sm"
                                amountClassName="text-slate-900 font-bold block text-right"
                              />
                              {row.companyInterestAmount > 0 && (
                                <span className="text-[9.5px] text-slate-500 font-semibold block mt-0.5 tabular-nums">
                                  Prin: ₹{row.companyPrincipalAmount.toLocaleString('en-IN')}
                                </span>
                              )}
                            </td>
                            <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                              {row.companyInterestAmount > 0 ? (
                                <div className="flex flex-col items-end gap-0.5">
                                  <span className="inline-block px-1.5 py-0.5 rounded-md bg-amber-100/90 text-amber-950 border border-amber-300/80 font-mono text-[11px] font-bold">
                                    ₹{row.companyInterestAmount.toLocaleString('en-IN')}
                                  </span>
                                  <span className={`text-[9px] font-bold leading-tight ${
                                    company.isOutsideParty ? 'text-purple-700 dark:text-purple-300' : 'text-emerald-700 dark:text-emerald-300'
                                  }`}>
                                    {company.isOutsideParty ? 'Outside' : 'ASR Own'}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-slate-400 font-mono text-xs font-bold">—</span>
                              )}
                            </td>
                            <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                              <MoneyDisplay
                                amount={row.companyCollectedAmount}
                                size="sm"
                                amountClassName="text-emerald-600 font-bold block text-right"
                              />
                            </td>
                            <td className={`${styles.excelTd} font-mono text-right whitespace-nowrap`}>
                              {row.companyBalanceAmount === 0 ? (
                                <span className="font-mono text-xs font-extrabold text-emerald-600 block text-right">
                                  ₹0 ✓
                                </span>
                              ) : (
                                <MoneyDisplay
                                  amount={row.companyBalanceAmount}
                                  size="sm"
                                  amountClassName="text-rose-500 font-extrabold block text-right"
                                />
                              )}
                            </td>
                            <td className={`${styles.excelTd} text-center whitespace-nowrap`}>
                              <StatusPill status={row.derivedStatus} size="xs" />
                            </td>
                            <td className={`${styles.excelTd} text-center whitespace-nowrap`} onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => setEditingLoanId(l.id)}
                                className={`${styles.actionBtnSecondary} px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer hover:border-[#C5A059] whitespace-nowrap`}
                              >
                                <span>View</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className={`${styles.excelFooterRow} text-xs font-mono font-bold`}>
                        <td colSpan={2} className={`${styles.excelTd} text-left text-[#701A35] uppercase tracking-wider text-[11px]`}>
                          Total · {filteredLoanRows.length} {filteredLoanRows.length === 1 ? 'Loan' : 'Loans'}
                        </td>
                        <td className={`${styles.excelTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay
                            amount={filteredLoanRows.reduce((s, r) => s + r.loanTotalAmount, 0)}
                            size="sm"
                            amountClassName="text-slate-700 font-bold block text-right"
                          />
                        </td>
                        <td className={`${styles.excelTd} text-right text-slate-500`}>—</td>
                        <td className={`${styles.excelTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay
                            amount={filteredLoanRows.reduce((s, r) => s + r.companyFundedAmount, 0)}
                            size="sm"
                            amountClassName="text-[#701A35] font-black block text-right"
                          />
                        </td>
                        <td className={`${styles.excelTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay
                            amount={filteredLoanRows.reduce((s, r) => s + r.companyInterestAmount, 0)}
                            size="sm"
                            amountClassName="text-amber-700 dark:text-amber-300 font-black block text-right"
                          />
                        </td>
                        <td className={`${styles.excelTd} text-right whitespace-nowrap`}>
                          <MoneyDisplay
                            amount={filteredLoanRows.reduce((s, r) => s + r.companyCollectedAmount, 0)}
                            size="sm"
                            amountClassName="text-emerald-600 font-black block text-right"
                          />
                        </td>
                        <td className={`${styles.excelTd} text-right whitespace-nowrap`}>
                          {(() => {
                            const sumBal = filteredLoanRows.reduce((s, r) => s + r.companyBalanceAmount, 0);
                            return (
                              <MoneyDisplay
                                amount={sumBal}
                                size="sm"
                                amountClassName={`${sumBal > 0 ? 'text-rose-500' : 'text-emerald-600'} font-black block text-right`}
                              />
                            );
                          })()}
                        </td>
                        <td colSpan={2} className={styles.excelTd} />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Spreadsheet Loan & Schedule Editor Modal */}
      <EditLoanExcelModal
        isOpen={Boolean(editingLoan)}
        onClose={() => setEditingLoanId(null)}
        loan={editingLoan}
      />
    </div>
  );
};
