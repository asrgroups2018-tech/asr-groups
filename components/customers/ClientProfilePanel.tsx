'use client';

import React, { useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  Edit3,
  Home,
  Landmark,
  Loader2,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '@/lib/store';
import { Customer } from '@/lib/types';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { CustomSelect } from '@/components/ui/CustomSelect';
import {
  COUNTRY_CODE_OPTIONS,
  formatCustomerPhone,
} from '@/app/customers/_components/customerFields';
import styles from './ClientProfilePanel.module.css';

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

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`${compact ? styles.copyBtnCompact : styles.copyBtnSection} ${
        copied ? styles.copyBtnCopied : ''
      }`}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      {!compact && <span>{copied ? 'Copied' : 'Copy'}</span>}
    </button>
  );
};

interface ClientProfilePanelProps {
  customer: Customer;
  onUpdated?: (updated: Customer) => void;
}

export const ClientProfilePanel: React.FC<ClientProfilePanelProps> = ({
  customer,
  onUpdated,
}) => {
  const { updateCustomer, showToast } = useApp();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [name, setName] = useState(customer.name || '');
  const [place, setPlace] = useState(customer.place || '');
  const [phoneCountryCode, setPhoneCountryCode] = useState(
    customer.phoneCountryCode || '+91'
  );
  const [phone, setPhone] = useState(customer.phone || '');
  const [closingBalance, setClosingBalance] = useState(
    customer.closingBalance !== undefined ? String(customer.closingBalance) : '0'
  );
  const [address, setAddress] = useState(customer.address || '');

  const [bankAccountName, setBankAccountName] = useState(
    customer.bankAccountName || ''
  );
  const [bankName, setBankName] = useState(customer.bankName || '');
  const [bankBranch, setBankBranch] = useState(customer.bankBranch || '');
  const [bankAccountNumber, setBankAccountNumber] = useState(
    customer.bankAccountNumber || ''
  );
  const [ifscCode, setIfscCode] = useState(customer.ifscCode || '');
  const [micrCode, setMicrCode] = useState(customer.micrCode || '');
  const [upiId, setUpiId] = useState(customer.upiId || '');

  const [aadhaarNumber, setAadhaarNumber] = useState(customer.aadhaarNumber || '');
  const [panNumber, setPanNumber] = useState(customer.panNumber || '');
  const [notes, setNotes] = useState(customer.notes || '');

  const startEditing = () => {
    setName(customer.name || '');
    setPlace(customer.place || '');
    setPhoneCountryCode(customer.phoneCountryCode || '+91');
    setPhone(customer.phone || '');
    setClosingBalance(
      customer.closingBalance !== undefined ? String(customer.closingBalance) : '0'
    );
    setAddress(customer.address || '');
    setBankAccountName(customer.bankAccountName || '');
    setBankName(customer.bankName || '');
    setBankBranch(customer.bankBranch || '');
    setBankAccountNumber(customer.bankAccountNumber || '');
    setIfscCode(customer.ifscCode || '');
    setMicrCode(customer.micrCode || '');
    setUpiId(customer.upiId || '');
    setAadhaarNumber(customer.aadhaarNumber || '');
    setPanNumber(customer.panNumber || '');
    setNotes(customer.notes || '');
    setIsEditing(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Validation Error', 'Client Name is required.', 'warning');
      return;
    }

    const numericClosing = closingBalance.trim() === '' ? 0 : Number(closingBalance);
    if (!Number.isFinite(numericClosing) || numericClosing < 0) {
      showToast(
        'Validation Error',
        'Closing Balance must be zero or a positive amount.',
        'warning'
      );
      return;
    }

    setIsSaving(true);
    try {
      const updated = await updateCustomer(customer.id, {
        name: name.trim(),
        place: place.trim(),
        phoneCountryCode: phone.trim() ? phoneCountryCode : '',
        phone: phone.trim(),
        address: address.trim(),
        closingBalance: numericClosing,
        bankAccountName: bankAccountName.trim(),
        bankName: bankName.trim(),
        bankBranch: bankBranch.trim(),
        bankAccountNumber: bankAccountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        micrCode: micrCode.trim(),
        upiId: upiId.trim(),
        aadhaarNumber: aadhaarNumber.trim(),
        panNumber: panNumber.trim().toUpperCase(),
        notes: notes.trim(),
      });

      if (updated) {
        setIsEditing(false);
        onUpdated?.(updated);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const formattedPhone = formatCustomerPhone(customer);
  const bankBranchCombined = [customer.bankName, customer.bankBranch]
    .filter(Boolean)
    .join(' · ');
  const ifscMicrCombined = [customer.ifscCode, customer.micrCode]
    .filter(Boolean)
    .join(' / ');

  const identityCopyText = [
    customer.name ? `Client Name: ${customer.name}` : '',
    formattedPhone ? `Mobile: ${formattedPhone}` : '',
    customer.place ? `Place: ${customer.place}` : '',
    `Closing Balance: ₹${customer.closingBalance || 0}`,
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

  if (isEditing) {
    return (
      <form onSubmit={handleSave} className={`${styles.panelShell} space-y-3`}>
        <div className={styles.panelHeader}>
          <div className="flex items-center gap-2 flex-wrap">
            <Edit3 className="w-4 h-4 text-[#C5A059]" />
            <h3 className={styles.panelTitle}>Edit Client Profile &amp; Banking Details</h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              disabled={isSaving}
              className={styles.cancelBtnSecondary}
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className={styles.saveBtnPrimary}
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </div>

        <div className={styles.bentoGrid}>
          {/* Identity & Contact Edit */}
          <div className={styles.subCard}>
            <div className={styles.subHeader}>
              <span className="inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[#C5A059]" />
                <span>Identity &amp; Contact</span>
              </span>
            </div>
            <div className={styles.fieldGrid2}>
              <div>
                <label className={styles.fieldLabel}>Client Name *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  className={styles.inputField}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Place / City</label>
                <input
                  type="text"
                  value={place}
                  onChange={(e) => setPlace(e.target.value)}
                  placeholder="e.g. CHENNAI"
                  className={styles.inputField}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={styles.fieldLabel}>Mobile Number</label>
                <div className="flex items-center gap-1.5">
                  <div className="w-[82px] shrink-0">
                    <CustomSelect
                      value={phoneCountryCode}
                      options={COUNTRY_CODE_OPTIONS}
                      onChange={setPhoneCountryCode}
                      size="sm"
                      buttonClassName="h-[2.1rem] px-2 text-xs font-mono"
                      menuClassName="min-w-[190px]"
                    />
                  </div>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98765 43210"
                    className={`${styles.inputField} font-mono`}
                  />
                </div>
              </div>
              <div>
                <label className={styles.fieldLabel}>Closing Balance (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={closingBalance}
                  onChange={(e) => setClosingBalance(e.target.value)}
                  className={`${styles.inputField} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={styles.fieldLabel}>Address</label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Door No, Street, Area, Pincode..."
                  className={styles.textareaField}
                />
              </div>
            </div>
          </div>

          {/* Bank Account & UPI Edit */}
          <div className={styles.subCard}>
            <div className={styles.subHeader}>
              <span className="inline-flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                <span>Bank Account &amp; UPI</span>
              </span>
            </div>
            <div className={styles.fieldGrid2}>
              <div>
                <label className={styles.fieldLabel}>Account Holder</label>
                <input
                  type="text"
                  value={bankAccountName}
                  onChange={(e) => setBankAccountName(e.target.value)}
                  className={styles.inputField}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Bank Name</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className={styles.inputField}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Branch</label>
                <input
                  type="text"
                  value={bankBranch}
                  onChange={(e) => setBankBranch(e.target.value)}
                  className={styles.inputField}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>Account Number</label>
                <input
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  className={`${styles.inputField} font-mono`}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>IFSC Code</label>
                <input
                  type="text"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  className={`${styles.inputField} font-mono uppercase`}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>MICR Code</label>
                <input
                  type="text"
                  value={micrCode}
                  onChange={(e) => setMicrCode(e.target.value)}
                  className={`${styles.inputField} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={styles.fieldLabel}>UPI ID</label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="name@upi"
                  className={`${styles.inputField} font-mono`}
                />
              </div>
            </div>
          </div>

          {/* KYC & Notes Edit */}
          <div className={styles.subCard}>
            <div className={styles.subHeader}>
              <span className="inline-flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
                <span>KYC &amp; Notes</span>
              </span>
            </div>
            <div className={styles.fieldGrid2}>
              <div>
                <label className={styles.fieldLabel}>Aadhaar No</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={aadhaarNumber}
                  onChange={(e) => setAadhaarNumber(e.target.value)}
                  placeholder="1234 5678 9012"
                  className={`${styles.inputField} font-mono`}
                />
              </div>
              <div>
                <label className={styles.fieldLabel}>PAN Card</label>
                <input
                  type="text"
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  placeholder="ABCDE1234F"
                  className={`${styles.inputField} font-mono uppercase`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={styles.fieldLabel}>Notes &amp; Remarks</label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Customer preferences, collateral notes, reminders..."
                  className={styles.textareaField}
                />
              </div>
            </div>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className={`${styles.panelShell} space-y-3`}>
      <div className={styles.panelHeader}>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h3 className={styles.panelTitle}>Client Profile &amp; Banking Details</h3>
          <span className={styles.verifiedTag}>
            <ShieldCheck className="w-3.5 h-3.5" /> Verified
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <CopyValueButton
            value={allProfileCopyText}
            label="All Profile & Banking Details"
            compact={false}
          />
          <button
            type="button"
            onClick={startEditing}
            className={styles.editBtnPrimary}
          >
            <Edit3 className="w-3 h-3" />
            <span>Edit</span>
          </button>
        </div>
      </div>

      <div className={styles.bentoGrid}>
        {/* Column 1: Identity & Contact */}
        <div className={styles.subCard}>
          <div className={styles.subHeader}>
            <span className="inline-flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>Identity &amp; Contact</span>
            </span>
            <CopyValueButton
              value={identityCopyText}
              label="Identity & Contact"
              compact={false}
            />
          </div>

          <div className={styles.fieldGrid2}>
            <div className="min-w-0">
              <span className={styles.fieldLabel}>Client Name</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={styles.fieldValue}>{customer.name}</span>
                <CopyValueButton value={customer.name} label="Client Name" />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>Mobile Number</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} font-mono inline-flex items-start gap-1 min-w-0`}>
                  <Phone className="w-3 h-3 text-[#C5A059] shrink-0 mt-0.5" />
                  <span className="break-all">{formattedPhone || '—'}</span>
                </span>
                <CopyValueButton value={formattedPhone} label="Mobile Number" />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>Place / City</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} inline-flex items-start gap-1 min-w-0`}>
                  <MapPin className="w-3 h-3 text-[#C5A059] shrink-0 mt-0.5" />
                  <span>{customer.place || '—'}</span>
                </span>
                <CopyValueButton value={customer.place} label="Place / City" />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>Closing Balance</span>
              <div className="flex items-center justify-between gap-1.5">
                <MoneyDisplay
                  amount={customer.closingBalance || 0}
                  size="sm"
                  amountClassName={styles.balanceValue}
                />
                <CopyValueButton
                  value={String(customer.closingBalance || 0)}
                  label="Closing Balance"
                />
              </div>
            </div>

            <div className="col-span-full min-w-0">
              <span className={styles.fieldLabel}>Address</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.mutedValue} inline-flex items-start gap-1.5 min-w-0`}>
                  <Home className="w-3 h-3 text-[#C5A059] shrink-0 mt-0.5" />
                  <span className="whitespace-pre-line">{customer.address || '—'}</span>
                </span>
                <CopyValueButton value={customer.address} label="Address" />
              </div>
            </div>
          </div>
        </div>

        {/* Column 2: Bank Account & UPI */}
        <div className={styles.subCard}>
          <div className={styles.subHeader}>
            <span className="inline-flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>Bank Account &amp; UPI</span>
            </span>
            <CopyValueButton
              value={bankingCopyText}
              label="Bank Account & UPI"
              compact={false}
            />
          </div>

          <div className={styles.fieldGrid2}>
            <div className="min-w-0">
              <span className={styles.fieldLabel}>Account Holder</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={styles.fieldValue}>
                  {customer.bankAccountName || '—'}
                </span>
                <CopyValueButton
                  value={customer.bankAccountName}
                  label="Account Holder"
                />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>Bank &amp; Branch</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={styles.fieldValue}>{bankBranchCombined || '—'}</span>
                <CopyValueButton value={bankBranchCombined} label="Bank & Branch" />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>Account Number</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} font-mono`}>
                  {customer.bankAccountNumber || '—'}
                </span>
                <CopyValueButton
                  value={customer.bankAccountNumber}
                  label="Account Number"
                />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>IFSC / MICR</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} font-mono`}>
                  {ifscMicrCombined || '—'}
                </span>
                <CopyValueButton value={ifscMicrCombined} label="IFSC / MICR" />
              </div>
            </div>

            <div className="col-span-full min-w-0">
              <span className={styles.fieldLabel}>UPI ID</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} font-mono`}>
                  {customer.upiId || '—'}
                </span>
                <CopyValueButton value={customer.upiId} label="UPI ID" />
              </div>
            </div>
          </div>
        </div>

        {/* Column 3: KYC & Notes */}
        <div className={`${styles.subCard} md:col-span-2 xl:col-span-1`}>
          <div className={styles.subHeader}>
            <span className="inline-flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-[#C5A059]" />
              <span>KYC &amp; Notes</span>
            </span>
            <CopyValueButton
              value={kycNotesCopyText}
              label="KYC & Notes"
              compact={false}
            />
          </div>

          <div className={styles.fieldGrid2}>
            <div className="min-w-0">
              <span className={styles.fieldLabel}>Aadhaar No</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} font-mono`}>
                  {customer.aadhaarNumber || '—'}
                </span>
                <CopyValueButton value={customer.aadhaarNumber} label="Aadhaar Number" />
              </div>
            </div>

            <div className="min-w-0">
              <span className={styles.fieldLabel}>PAN Card</span>
              <div className="flex items-start justify-between gap-1.5">
                <span className={`${styles.fieldValue} font-mono uppercase`}>
                  {customer.panNumber || '—'}
                </span>
                <CopyValueButton value={customer.panNumber} label="PAN Card" />
              </div>
            </div>

            <div className="col-span-full min-w-0 pt-2 border-t border-slate-300/35">
              <div className="flex items-center justify-between gap-1.5 mb-0.5">
                <span className={styles.fieldLabel}>Notes &amp; Remarks</span>
                <CopyValueButton value={customer.notes} label="Notes" />
              </div>
              <p className={`${styles.mutedValue} whitespace-pre-line`}>
                {customer.notes || 'No notes recorded.'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
