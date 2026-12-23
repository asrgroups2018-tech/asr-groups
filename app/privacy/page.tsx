'use client';

import React, { useMemo } from 'react';
import {
  FileText,
  Database,
  Eye,
  Lock,
  UserCheck,
  Shield,
  Landmark,
  KeyRound,
} from 'lucide-react';
import { useApp } from '@/lib/store';
import {
  LegalPageView,
  LegalTocSection,
  resolveLegalBrandName,
} from '@/components/layout/LegalPageView';

export default function PrivacyPolicyPage() {
  const { systemSettings } = useApp();
  const profile = systemSettings?.companyProfile;
  const brandName = resolveLegalBrandName(profile?.tradeName || profile?.companyName);

  const sections: LegalTocSection[] = useMemo(
    () => [
      {
        id: 'introduction',
        number: '01',
        label: '1. Introduction',
        icon: <FileText className="h-4 w-4" />,
        accentClass: 'bg-[#701A35]/15 text-[#C5A059] border border-[#C5A059]/30',
        content: (
          <>
            <p>
              At <strong>{brandName}</strong>, protecting borrower records, funding syndicate
              allocations, banking credentials, and operational audit logs is fundamental to our
              platform architecture. This Privacy Policy explains how workspace information is
              collected, processed, stored, and safeguarded.
            </p>
            <p>
              Access to the {brandName} portal is restricted strictly to authenticated
              administrators, operations personnel, customers, and registered syndicate partners
              operating under assigned role permissions.
            </p>
          </>
        ),
      },
      {
        id: 'data-collection',
        number: '02',
        label: '2. Data We Collect',
        icon: <Database className="h-4 w-4" />,
        accentClass: 'bg-indigo-500/15 text-indigo-400 border border-indigo-400/30',
        content: (
          <>
            <p>
              To support accurate loan administration, EMI schedules, cheque clearing, and company
              accounting, the system stores only structured business and verification records:
            </p>

            <div className="space-y-4 pt-1">
              <div className="flex gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#701A35]/12 text-[#C5A059]">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--foreground)]">
                    Borrower &amp; Company Identity
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
                    Registered entity names, short codes, proprietor/contact names, city or region,
                    telephone numbers with country code, addresses, GSTIN, PAN, and optional Aadhaar
                    details entered by authorized users.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-500">
                  <Landmark className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--foreground)]">
                    Financial, Banking &amp; Facility Records
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
                    Principal amounts, opening ledger balances, syndicate capital splits, installment
                    due dates, collection receipts, cheque deposit status, bank account numbers,
                    IFSC/MICR codes, and UPI identifiers.
                  </p>
                </div>
              </div>

              <div className="flex gap-3.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[var(--foreground)]">
                    Session &amp; Audit Telemetry
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500 sm:text-sm">
                    Authentication session tokens scoped per browser tab, assigned role identifiers,
                    maker-checker approval requests, and immutable timestamps for financial edits.
                  </p>
                </div>
              </div>
            </div>
          </>
        ),
      },
      {
        id: 'data-usage',
        number: '03',
        label: '3. How We Use Your Data',
        icon: <Eye className="h-4 w-4" />,
        accentClass: 'bg-purple-500/15 text-purple-400 border border-purple-400/30',
        content: (
          <>
            <p>
              Recorded data is used exclusively to operate {brandName}&apos;s lending, settlement,
              and financial accounting workflows. We never sell or monetize client or partner data.
            </p>
            <ul className="list-disc space-y-2.5 pl-5 marker:text-[#C5A059]">
              <li>
                <strong>Loan &amp; Split Administration:</strong> Issuing facilities, calculating
                installment schedules, and tracking internal vs. outside-party syndicate shares.
              </li>
              <li>
                <strong>Collections &amp; Cheque Clearing:</strong> Recording borrower repayments,
                reconciling cheques, and updating live opening/closing ledger balances.
              </li>
              <li>
                <strong>Statutory &amp; Partner Statements:</strong> Generating Excel/PDF ledgers,
                trial balances, journal books, and scoped syndicate partner reports.
              </li>
              <li>
                <strong>Internal Controls:</strong> Routing sensitive actions through maker-checker
                approvals and maintaining full audit traceability.
              </li>
            </ul>
          </>
        ),
      },
      {
        id: 'data-protection',
        number: '04',
        label: '4. Data Protection',
        icon: <Lock className="h-4 w-4" />,
        accentClass: 'bg-amber-500/15 text-amber-400 border border-amber-400/30',
        content: (
          <>
            <p>
              Every layer of the workspace enforces strict compartmentalization and technical
              safeguards to prevent unauthorized access or unintended cross-account exposure:
            </p>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 pt-1">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-sm font-bold text-[var(--foreground)]">
                  Tab-Isolated Sessions
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Credentials authenticate via secure server verification with tokens isolated in
                  tab session storage so concurrent sessions never bleed across tabs.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-sm font-bold text-[var(--foreground)]">
                  Role-Based Permissions (RBAC)
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Partner accounts only view facilities funded by their assigned company, while
                  staff actions obey granular module permissions and approval queues.
                </p>
              </div>
            </div>
          </>
        ),
      },
      {
        id: 'your-rights',
        number: '05',
        label: '5. Your Rights',
        icon: <UserCheck className="h-4 w-4" />,
        accentClass: 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30',
        content: (
          <>
            <p>
              Authorized borrowers, funding companies, and workspace operators retain clear governance
              rights over their stored records:
            </p>
            <ul className="list-disc space-y-2.5 pl-5 marker:text-[#C5A059]">
              <li>
                <strong>Profile Inspection &amp; Export:</strong> Review stored KYC, bank, and loan
                schedules or export structured Excel and PDF statements at any time.
              </li>
              <li>
                <strong>Correction &amp; Update:</strong> Request updates to contact details, GSTIN,
                bank accounts, or entity metadata through authorized workspace editors.
              </li>
              <li>
                <strong>Access Governance:</strong> Administrators can revoke session credentials,
                adjust role permissions, or review complete modification audit trails.
              </li>
            </ul>
          </>
        ),
      },
      {
        id: 'contact',
        number: '06',
        label: '6. Contact Us',
        icon: <Shield className="h-4 w-4" />,
        accentClass: 'bg-[#701A35]/15 text-[#C5A059] border border-[#C5A059]/30',
        content: (
          <p>
            For questions regarding borrower confidentiality, KYC verification, partner data
            access, or system audit logs, please contact your designated{' '}
            <strong>{brandName}</strong> workspace administrator using the registered channels
            below.
          </p>
        ),
      },
    ],
    [brandName]
  );

  return (
    <LegalPageView
      titleFirst="Privacy"
      titleHighlight="Policy"
      subtitle={`How ${brandName} collects, governs, and safeguards corporate treasury, syndicate partner, KYC, and borrower financial records across the workspace.`}
      heroImageSrc="/privacy-hero.jpg"
      heroImageAlt={`${brandName} team reviewing financial and compliance records`}
      sections={sections}
    />
  );
}
