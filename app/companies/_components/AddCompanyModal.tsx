'use client';

import React, { useMemo, useState } from 'react';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { useApp } from '@/lib/store';
import { CompanyBankAccount } from '@/lib/types';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { COUNTRY_CODE_OPTIONS } from '@/app/customers/_components/customerFields';
import {
  Building2,
  X,
  Plus,
  Trash2,
  Landmark,
  FileText,
  CreditCard,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import styles from './CompaniesListView.module.css';

interface AddCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type ModalSectionTab = 'all' | 'core' | 'bank_notes';

const OPENING_TYPE_OPTIONS = [
  { value: 'DEBIT', label: 'Debit (Dr)', triggerLabel: 'Dr' },
  { value: 'CREDIT', label: 'Credit (Cr)', triggerLabel: 'Cr' },
];

export const AddCompanyModal: React.FC<AddCompanyModalProps> = ({ isOpen, onClose }) => {
  const { companies, createCompany, showToast } = useApp();

  const [activeTab, setActiveTab] = useState<ModalSectionTab>('all');
  const [name, setName] = useState('');
  const [shortCode, setShortCode] = useState('');
  const [isOutsideParty, setIsOutsideParty] = useState(false);
  const [openingBalance, setOpeningBalance] = useState('');
  const [openingBalanceType, setOpeningBalanceType] = useState<'DEBIT' | 'CREDIT'>('DEBIT');

  // Optional GST, Owner, Contact & KYC
  const [gstNumber, setGstNumber] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');

  // Optional Primary Bank, Extra Banks & Notes
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [micrCode, setMicrCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [extraBanks, setExtraBanks] = useState<CompanyBankAccount[]>([]);
  const [notes, setNotes] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const filledOptionalCount = useMemo(() => {
    const optionalValues = [
      openingBalance,
      gstNumber,
      ownerName,
      phone,
      address,
      aadhaarNumber,
      panNumber,
      bankAccountName,
      bankName,
      bankBranch,
      bankAccountNumber,
      ifscCode,
      micrCode,
      upiId,
      notes,
    ];
    const baseCount = optionalValues.filter((val) => String(val || '').trim().length > 0).length;
    return baseCount + extraBanks.length;
  }, [
    openingBalance,
    gstNumber,
    ownerName,
    phone,
    address,
    aadhaarNumber,
    panNumber,
    bankAccountName,
    bankName,
    bankBranch,
    bankAccountNumber,
    ifscCode,
    micrCode,
    upiId,
    notes,
    extraBanks.length,
  ]);

  if (!isOpen) return null;

  const resetForm = () => {
    setActiveTab('all');
    setName('');
    setShortCode('');
    setIsOutsideParty(false);
    setOpeningBalance('');
    setOpeningBalanceType('DEBIT');
    setGstNumber('');
    setOwnerName('');
    setPhoneCountryCode('+91');
    setPhone('');
    setAddress('');
    setAadhaarNumber('');
    setPanNumber('');
    setBankAccountName('');
    setBankName('');
    setBankBranch('');
    setBankAccountNumber('');
    setIfscCode('');
    setMicrCode('');
    setUpiId('');
    setExtraBanks([]);
    setNotes('');
  };

  const handleClose = () => {
    if (isSubmitting) return;
    resetForm();
    onClose();
  };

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedName = name.trim();
    const trimmedCode = shortCode.trim().toUpperCase();

    if (!trimmedName || !trimmedCode) {
      setActiveTab('all');
      showToast('Required Fields', 'Company Name and Short Code are required.', 'warning');
      return;
    }

    const duplicate = companies.find(
      (c) => c.shortCode.trim().toUpperCase() === trimmedCode
    );
    if (duplicate) {
      setActiveTab('all');
      showToast(
        'Duplicate Short Code',
        `Short Code "${trimmedCode}" is already used by ${duplicate.name}.`,
        'warning'
      );
      return;
    }

    const parsedOpeningBalance = openingBalance.trim() ? Number(openingBalance) : 0;
    if (!Number.isFinite(parsedOpeningBalance) || parsedOpeningBalance < 0) {
      setActiveTab('all');
      showToast('Validation Error', 'Opening Balance must be a valid non-negative amount.', 'warning');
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
        setActiveTab('all');
        showToast(
          'Incomplete Extra Bank',
          `Enter Bank Name, Account No, or UPI ID for Extra Bank #${i + 1}, or remove it.`,
          'warning'
        );
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const created = await createCompany({
        name: trimmedName,
        shortCode: trimmedCode,
        isOutsideParty,
        openingBalance: parsedOpeningBalance,
        openingBalanceType,
        gstNumber: gstNumber.trim().toUpperCase() || undefined,
        ownerName: ownerName.trim() || undefined,
        phoneCountryCode: phone.trim() ? phoneCountryCode : undefined,
        phone: phone.trim() || undefined,
        address: address.trim() || undefined,
        aadhaarNumber: aadhaarNumber.trim() || undefined,
        panNumber: panNumber.trim().toUpperCase() || undefined,
        bankAccountName: bankAccountName.trim() || undefined,
        bankName: bankName.trim() || undefined,
        bankBranch: bankBranch.trim() || undefined,
        bankAccountNumber: bankAccountNumber.trim() || undefined,
        ifscCode: ifscCode.trim().toUpperCase() || undefined,
        micrCode: micrCode.trim() || undefined,
        upiId: upiId.trim() || undefined,
        extraBankAccounts: extraBanks,
        notes: notes.trim() || undefined,
      });

      if (created) {
        resetForm();
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const showCore = activeTab === 'all' || activeTab === 'core';
  const showBankAndKyc = activeTab === 'all' || activeTab === 'bank_notes';

  const modalTabs: { id: ModalSectionTab; label: string }[] = [
    { id: 'all', label: 'All Fields' },
    { id: 'core', label: 'Identity & KYC' },
    { id: 'bank_notes', label: 'Bank & Notes' },
  ];

  const isReadyToSave = name.trim().length > 0 && shortCode.trim().length > 0;

  return (
    <ModalFrame
      onClose={handleClose}
      dismissible={!isSubmitting}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className={`${styles.companiesSurface} relative rounded-2xl w-full ${
          activeTab === 'all' ? 'max-w-4xl' : 'max-w-2xl'
        } max-h-[92dvh] overflow-hidden flex flex-col motion-modal transition-[max-width] duration-150 border border-[#C5A059]/40 shadow-[0_24px_70px_rgba(0,0,0,0.55),0_0_36px_rgba(197,160,89,0.14)]`}
      >
        {/* Pinned Luxury Header with Integrated Tabs */}
        <div
          className={`${styles.companiesHeader} px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b ${styles.detailDivider} shrink-0`}
        >
          <div className={styles.headerAccent} />
          <div className="relative z-10 flex items-center justify-between gap-3 pl-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`${styles.headerBadge} w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0`}>
                <Building2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 font-serif leading-tight">
                    Add Funding Company
                  </h2>
                  <span className={styles.detailBadgeGold}>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Name &amp; Code Required</span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                  Fast entity onboarding · Saves directly to database
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="sm:hidden text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
              aria-label="Close Add Company modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative z-10 flex items-center justify-between sm:justify-end gap-2 pl-2 sm:pl-0 shrink-0">
            <div
              className={`${styles.detailSectionTabGroup} !grid-cols-3 sm:!inline-flex`}
              role="tablist"
              aria-label="Company registration sections"
            >
              {modalTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`${styles.detailSectionTab} cursor-pointer ${
                    activeTab === tab.id ? styles.detailSectionTabActive : ''
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleClose}
              disabled={isSubmitting}
              className="hidden sm:inline-flex text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
              aria-label="Close Add Company modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Compact Bento Body (Zero Horizontal Scroll) + Pinned Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-3.5 sm:p-4 overflow-y-auto overflow-x-hidden flex-1 min-h-0">
            <div className={activeTab === 'all' ? styles.detailEditorBentoGrid : 'space-y-3'}>
              {/* Left Column: Identity, Ownership, GST, Contact & KYC */}
              {showCore && (
                <div className="space-y-3 min-w-0">
                  <div className={styles.detailSubCard}>
                    <div className={styles.detailSubSectionTitle}>
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-[#C5A059]" />
                        <span>Identity, Ownership &amp; GST</span>
                      </span>
                      <span className="text-[9px] font-normal opacity-75 normal-case">Core info</span>
                    </div>

                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.45fr)_minmax(0,0.85fr)] gap-2.5">
                        <div className="min-w-0">
                          <label className={styles.compactLabel}>
                            Company Name <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            placeholder="SHREE GANESH TRADERS"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            required
                            autoFocus
                            className={`${styles.searchInput} ${styles.compactInput} font-semibold`}
                          />
                        </div>

                        <div className="min-w-0">
                          <label className={styles.compactLabel}>
                            Short Code <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. SGT"
                            value={shortCode}
                            onChange={(e) => setShortCode(e.target.value.toUpperCase())}
                            required
                            className={`${styles.searchInput} ${styles.compactInput} font-mono font-bold uppercase`}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] gap-2.5 items-end">
                        <div className="min-w-0">
                          <label className={styles.compactLabel}>Ownership</label>
                          <div className="flex items-center gap-1 min-h-9 p-1 rounded-[0.625rem] border border-[var(--border-strong)] bg-[var(--surface-muted)]">
                            <button
                              type="button"
                              onClick={() => setIsOutsideParty(false)}
                              className={`flex-1 h-7 rounded-md text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap px-2 ${
                                !isOutsideParty
                                  ? 'bg-emerald-500/20 text-emerald-600 border border-emerald-500/45 shadow-[0_0_10px_rgba(16,185,129,0.18)]'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              ASR GROUP
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsOutsideParty(true)}
                              className={`flex-1 h-7 rounded-md text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap px-2 ${
                                isOutsideParty
                                  ? 'bg-purple-500/20 text-purple-500 border border-purple-400/50 shadow-[0_0_10px_rgba(168,85,247,0.18)]'
                                  : 'text-slate-500 hover:text-slate-900'
                              }`}
                            >
                              Outside Party
                            </button>
                          </div>
                        </div>

                        <div className="min-w-0">
                          <label className={styles.compactLabel}>Opening Balance (₹)</label>
                          <div className="grid grid-cols-[minmax(0,1fr)_68px] gap-1.5 items-center">
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="0"
                              value={openingBalance}
                              onChange={(e) => setOpeningBalance(e.target.value)}
                              className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                            />
                            <CustomSelect
                              value={openingBalanceType}
                              options={OPENING_TYPE_OPTIONS}
                              onChange={(val) =>
                                setOpeningBalanceType(val === 'CREDIT' ? 'CREDIT' : 'DEBIT')
                              }
                              size="sm"
                              noTruncate
                              buttonClassName="h-9 px-2 rounded-[0.625rem] text-xs font-mono font-bold"
                              menuClassName="min-w-[130px]"
                              aria-label="Opening balance type"
                            />
                          </div>
                        </div>
                      </div>

                      <div className={styles.detailFormGrid2}>
                        <div className="min-w-0">
                          <label className={styles.compactLabel}>GST Number (GSTIN)</label>
                          <input
                            type="text"
                            value={gstNumber}
                            onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                            placeholder="33AABCA1234F1Z5"
                            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
                          />
                        </div>

                        <div className="min-w-0">
                          <label className={styles.compactLabel}>Owner / Proprietor</label>
                          <input
                            type="text"
                            value={ownerName}
                            onChange={(e) => setOwnerName(e.target.value)}
                            placeholder="Director or owner name"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>
                      </div>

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
                            menuClassName="min-w-[190px]"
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
                        <label className={styles.compactLabel}>Registered Address</label>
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

                  {/* KYC Documents Card */}
                  <div className={styles.detailSubCard}>
                    <div className={styles.detailSubSectionTitle}>
                      <span className="inline-flex items-center gap-1.5">
                        <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                        <span>KYC Documents</span>
                      </span>
                      <span className="text-[9px] font-normal opacity-75 normal-case">Optional</span>
                    </div>

                    <div className={styles.detailFormGrid2}>
                      <div className="min-w-0">
                        <label className={styles.compactLabel}>Owner Aadhaar Number</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={aadhaarNumber}
                          onChange={(e) => setAadhaarNumber(e.target.value)}
                          placeholder="1234 5678 9012"
                          className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                        />
                      </div>

                      <div className="min-w-0">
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

              {/* Right Column: Bank Account, UPI, Extra Banks & Notes */}
              {showBankAndKyc && (
                <div className="space-y-3 min-w-0">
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
                        <span>Add Extra Bank</span>
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <div className={styles.detailFormGrid2}>
                        <div className="min-w-0">
                          <label className={styles.compactLabel}>Account Holder Name</label>
                          <input
                            type="text"
                            value={bankAccountName}
                            onChange={(e) => setBankAccountName(e.target.value)}
                            placeholder="Company passbook name"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>

                        <div className="min-w-0">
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
                        <div className="min-w-0">
                          <label className={styles.compactLabel}>Branch Name</label>
                          <input
                            type="text"
                            value={bankBranch}
                            onChange={(e) => setBankBranch(e.target.value)}
                            placeholder="e.g. T. Nagar Branch"
                            className={`${styles.searchInput} ${styles.compactInput}`}
                          />
                        </div>

                        <div className="min-w-0">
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
                        <div className="min-w-0">
                          <label className={styles.compactLabel}>IFSC Code</label>
                          <input
                            type="text"
                            value={ifscCode}
                            onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                            placeholder="E.G. HDFC0001234"
                            className={`${styles.searchInput} ${styles.compactInput} font-mono uppercase`}
                          />
                        </div>

                        <div className="min-w-0">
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
                          placeholder="e.g. company@okicici or 9876543210@ybl"
                          className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                        />
                      </div>

                      {extraBanks.map((bank, idx) => (
                        <div
                          key={bank.id}
                          className="pt-2.5 border-t border-dashed border-[#C5A059]/35 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono font-extrabold uppercase text-[#C5A059]">
                              Extra Bank Account #{idx + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setExtraBanks((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className={`${styles.rowActionBtn} ${styles.rowActionDelete} !w-6 !h-6 cursor-pointer`}
                              title="Remove extra bank"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>

                          <div className={styles.detailFormGrid2}>
                            <div className="min-w-0">
                              <label className={styles.compactLabel}>Label</label>
                              <input
                                type="text"
                                value={bank.label || ''}
                                onChange={(e) =>
                                  setExtraBanks((prev) =>
                                    prev.map((b, i) =>
                                      i === idx ? { ...b, label: e.target.value } : b
                                    )
                                  )
                                }
                                placeholder="Collection A/c"
                                className={`${styles.searchInput} ${styles.compactInput}`}
                              />
                            </div>
                            <div className="min-w-0">
                              <label className={styles.compactLabel}>Bank Name</label>
                              <input
                                type="text"
                                value={bank.bankName || ''}
                                onChange={(e) =>
                                  setExtraBanks((prev) =>
                                    prev.map((b, i) =>
                                      i === idx ? { ...b, bankName: e.target.value } : b
                                    )
                                  )
                                }
                                placeholder="Bank name"
                                className={`${styles.searchInput} ${styles.compactInput}`}
                              />
                            </div>
                            <div className="min-w-0">
                              <label className={styles.compactLabel}>Account Number</label>
                              <input
                                type="text"
                                value={bank.bankAccountNumber || ''}
                                onChange={(e) =>
                                  setExtraBanks((prev) =>
                                    prev.map((b, i) =>
                                      i === idx ? { ...b, bankAccountNumber: e.target.value } : b
                                    )
                                  )
                                }
                                placeholder="Account no"
                                className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                              />
                            </div>
                            <div className="min-w-0">
                              <label className={styles.compactLabel}>IFSC / UPI</label>
                              <input
                                type="text"
                                value={bank.ifscCode || bank.upiId || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const isUpi = val.includes('@');
                                  setExtraBanks((prev) =>
                                    prev.map((b, i) =>
                                      i === idx
                                        ? {
                                            ...b,
                                            ifscCode: isUpi ? b.ifscCode : val.toUpperCase(),
                                            upiId: isUpi ? val : b.upiId,
                                          }
                                        : b
                                    )
                                  );
                                }}
                                placeholder="IFSC or UPI"
                                className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Notes & Remarks Card */}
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
                      placeholder="Signatory notes, syndicate terms, or settlement preferences..."
                      className={`${styles.searchInput} ${styles.compactTextarea}`}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Pinned Bottom Action Bar */}
          <div
            className={`px-4 py-3 sm:px-5 border-t ${styles.detailDivider} flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0`}
          >
            <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  isReadyToSave
                    ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]'
                    : 'bg-amber-500'
                }`}
              />
              <span>
                {isReadyToSave
                  ? `Ready to save · ${filledOptionalCount} optional ${
                      filledOptionalCount === 1 ? 'field' : 'fields'
                    } filled`
                  : 'Enter Company Name & Short Code to register'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className={`${styles.actionBtnSecondary} flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 justify-center`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`${styles.actionBtnPrimary} flex-[1.5] sm:flex-none px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap`}
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
                )}
                <span>{isSubmitting ? 'Adding...' : 'Add Company'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
};
