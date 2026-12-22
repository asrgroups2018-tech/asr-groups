'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';
import React, { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import {
  Users,
  X,
  CreditCard,
  Landmark,
  FileText,
  UserPlus,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { COUNTRY_CODE_OPTIONS } from './customerFields';
import styles from './CustomersListView.module.css';

interface AddCustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialName?: string;
  onSuccess?: (createdCustomer: unknown) => void;
}

type ModalSectionTab = 'all' | 'core' | 'kyc_bank';

export const AddCustomerModal: React.FC<AddCustomerModalProps> = ({
  isOpen,
  onClose,
  initialName = '',
  onSuccess,
}) => {
  const { createCustomer, showToast } = useApp();

  const [activeTab, setActiveTab] = useState<ModalSectionTab>('all');
  const [name, setName] = useState(initialName);
  const [place, setPlace] = useState('');
  const [codeNo, setCodeNo] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [closingBalance, setClosingBalance] = useState('');
  const [notes, setNotes] = useState('');

  const [address, setAddress] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [micrCode, setMicrCode] = useState('');
  const [upiId, setUpiId] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  const filledOptionalCount = useMemo(() => {
    const optionalValues = [
      place,
      codeNo,
      phone,
      closingBalance,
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
    return optionalValues.filter((val) => String(val || '').trim().length > 0).length;
  }, [
    place,
    codeNo,
    phone,
    closingBalance,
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
  ]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!name.trim()) {
      setActiveTab('all');
      showToast('Validation Error', 'Customer Name is required.', 'warning');
      return;
    }

    const parsedBalance = closingBalance === '' ? 0 : Number(closingBalance);
    if (!Number.isFinite(parsedBalance) || parsedBalance < 0) {
      showToast('Validation Error', 'Opening Balance must be zero or a positive number.', 'warning');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createCustomer({
        name: name.trim(),
        place: place.trim() || undefined,
        codeNo: codeNo.trim() || undefined,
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
        notes: notes.trim() || undefined,
        closingBalance: parsedBalance,
      });

      if (created) {
        if (onSuccess) onSuccess(created);
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const showCore = activeTab === 'all' || activeTab === 'core';
  const showExtended = activeTab === 'all' || activeTab === 'kyc_bank';

  const modalTabs: { id: ModalSectionTab; label: string }[] = [
    { id: 'all', label: 'All Fields' },
    { id: 'core', label: 'Identity & Contact' },
    { id: 'kyc_bank', label: 'KYC & Bank' },
  ];

  return (
    <ModalFrame
      onClose={onClose}
      dismissible={!isSubmitting}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className={`${styles.customersSurface} rounded-2xl w-full ${
          activeTab === 'all' ? 'max-w-4xl' : 'max-w-2xl'
        } max-h-[92dvh] overflow-hidden flex flex-col motion-modal transition-[max-width] duration-150`}
      >
        {/* Pinned Luxury Header */}
        <div
          className={`${styles.customersHeader} px-4 py-3 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b ${styles.detailDivider} shrink-0`}
        >
          <div className={styles.headerAccent} />
          <div className="flex items-center justify-between gap-3 pl-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className={`${styles.headerBadge} w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0`}>
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 font-serif leading-tight">
                    Register Customer
                  </h2>
                  <span className={styles.detailBadgeGold}>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Only Name Required</span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                  Fast client onboarding · Saves directly to database
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="sm:hidden text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close Register Customer modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 pl-2 sm:pl-0 shrink-0">
            <div className={styles.detailSectionTabGroup} role="tablist" aria-label="Customer registration sections">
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
              onClick={onClose}
              disabled={isSubmitting}
              className="hidden sm:inline-flex text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 transition-colors cursor-pointer shrink-0"
              aria-label="Close Register Customer modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Compact Bento Body + Pinned Footer */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-3.5 sm:p-4 overflow-y-auto flex-1 min-h-0">
            <div className={activeTab === 'all' ? styles.detailEditorBentoGrid : 'space-y-3'}>
              {/* Left Column: Identity, Contact, Address & KYC */}
              {(showCore || activeTab === 'kyc_bank') && (
                <div className="space-y-3 min-w-0">
                  {showCore && (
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
                              placeholder="ABI ASSOCIATES / K. RAJAN"
                              value={name}
                              onChange={(e) => setName(e.target.value)}
                              required
                              autoFocus
                              className={`${styles.searchInput} ${styles.compactInput} font-semibold`}
                            />
                          </div>

                          <div>
                            <label className={styles.compactLabel}>Code No</label>
                            <input
                              type="text"
                              placeholder="e.g. TN-101"
                              value={codeNo}
                              onChange={(e) => setCodeNo(e.target.value)}
                              className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                            />
                          </div>

                          <div>
                            <label className={styles.compactLabel}>Place / City</label>
                            <input
                              type="text"
                              placeholder="e.g. CHENNAI"
                              value={place}
                              onChange={(e) => setPlace(e.target.value)}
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
                                placeholder="98765 43210"
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                className={`${styles.searchInput} ${styles.compactInput} font-mono`}
                              />
                            </div>
                          </div>

                          <div>
                            <label className={styles.compactLabel}>Opening Balance (₹)</label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="0"
                              value={closingBalance}
                              onChange={(e) => setClosingBalance(e.target.value)}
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
                  )}

                  {showExtended && (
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
                  )}
                </div>
              )}

              {/* Right Column: Bank Account, UPI & Notes */}
              {(showExtended || showCore) && (
                <div className="space-y-3 min-w-0">
                  {showExtended && (
                    <div className={styles.detailSubCard}>
                      <div className={styles.detailSubSectionTitle}>
                        <span className="inline-flex items-center gap-1.5">
                          <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                          <span>Bank Account &amp; UPI Details</span>
                        </span>
                        <span className="text-[9px] font-normal opacity-75 normal-case">Optional</span>
                      </div>

                      <div className="space-y-2.5">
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

                  {showCore && (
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
                        placeholder="Guarantor info, reference notes, collection reminders..."
                        className={`${styles.searchInput} ${styles.compactTextarea}`}
                      />
                    </div>
                  )}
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
                className={`w-2 h-2 rounded-full ${
                  name.trim() ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]' : 'bg-amber-500'
                }`}
              />
              <span>
                {name.trim()
                  ? `Ready to save · ${filledOptionalCount} optional ${filledOptionalCount === 1 ? 'field' : 'fields'} filled`
                  : 'Enter Client Name to register'}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className={`${styles.actionBtnSecondary} flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 justify-center`}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className={`${styles.actionBtnPrimary} flex-[1.5] sm:flex-none px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50`}
              >
                {isSubmitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <UserPlus className="w-3.5 h-3.5" />
                )}
                <span>{isSubmitting ? 'Registering...' : 'Add Customer'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
};
