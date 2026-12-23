'use client';

import React, { useMemo } from 'react';
import { FileText, AlertCircle, Lock, Shield, HelpCircle } from 'lucide-react';
import { useApp } from '@/lib/store';
import {
  LegalPageView,
  LegalTocSection,
  resolveLegalBrandName,
} from '@/components/layout/LegalPageView';

export default function TermsPage() {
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
              Welcome to the <strong>{brandName}</strong> Financial Operations Portal. By signing
              in or using any module within this workspace, you agree to comply with these Terms &amp;
              Conditions governing internal operations, lending workflows, and partner access.
            </p>
            <p>
              The platform streamlines loan disbursement tracking, syndicate partner capital splits,
              post-dated cheque monitoring, collection posting, and statutory accounting under role
              controls managed by workspace administrators.
            </p>
          </>
        ),
      },
      {
        id: 'financial-governance',
        number: '02',
        label: '2. Financial Governance',
        icon: <AlertCircle className="h-4 w-4" />,
        accentClass: 'bg-amber-500/15 text-amber-500 border border-amber-500/30',
        content: (
          <>
            <div className="rounded-2xl border-l-4 border-[#C5A059] bg-[#C5A059]/10 p-4 sm:p-5">
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#C5A059]">
                Operational Verification Notice
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--foreground)] sm:text-sm">
                All loan balances, syndicate split percentages, interest allocations, and collection
                receipts rely on verified entries approved by authorized workspace personnel.
              </p>
            </div>
            <ul className="list-disc space-y-2.5 pl-5 marker:text-[#C5A059]">
              <li>
                <strong>Dual-Control Approvals:</strong> Sensitive record modifications, deletions,
                and backdated adjustments may queue automatically for administrator approval.
              </li>
              <li>
                <strong>Reconciliation Accuracy:</strong> Operators must verify bank instruments,
                cheque deposit dates, and UTR references before marking installments settled.
              </li>
              <li>
                <strong>Syndicate Transparency:</strong> Partner statements reflect real-time
                capital shares allocated across funded facilities.
              </li>
            </ul>
          </>
        ),
      },
      {
        id: 'privacy-security',
        number: '03',
        label: '3. Privacy & Security',
        icon: <Lock className="h-4 w-4" />,
        accentClass: 'bg-indigo-500/15 text-indigo-400 border border-indigo-400/30',
        content: (
          <>
            <p>
              Safeguarding borrower banking records and corporate ledgers is mandatory for every user
              account. All actions executed within {brandName} are subject to technical and policy
              enforcement:
            </p>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 pt-1">
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-sm font-bold text-[var(--foreground)]">
                  Authenticated Session Isolation
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Every API mutation validates active session credentials server-side before altering
                  any customer, company, loan, or ledger record.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
                <h3 className="text-sm font-bold text-[var(--foreground)]">
                  Audit Log Accountability
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  All creations, updates, Excel bulk imports, and approval decisions are permanently
                  attributed to the executing account.
                </p>
              </div>
            </div>
          </>
        ),
      },
      {
        id: 'user-responsibilities',
        number: '04',
        label: '4. User Responsibilities',
        icon: <Shield className="h-4 w-4" />,
        accentClass: 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30',
        content: (
          <ul className="list-disc space-y-3 pl-5 marker:text-[#C5A059]">
            <li>
              <strong>Accuracy of Entries:</strong> Users importing workbooks or creating customer,
              company, or loan records must verify principals, start dates, and banking numbers.
            </li>
            <li>
              <strong>Credential Confidentiality:</strong> Do not share login credentials or leave
              unlocked sessions unattended on shared workstations.
            </li>
            <li>
              <strong>Appropriate Conduct:</strong> Restrict use strictly to legitimate treasury,
              lending, collection, and financial reporting duties authorized by {brandName}.
            </li>
          </ul>
        ),
      },
      {
        id: 'contact',
        number: '05',
        label: '5. Contact Us',
        icon: <HelpCircle className="h-4 w-4" />,
        accentClass: 'bg-purple-500/15 text-purple-400 border border-purple-400/30',
        content: (
          <p>
            If you need role access updates, ledger assistance, or clarification on operational
            policies, reach out to the <strong>{brandName}</strong> administration team through the
            registered support details below.
          </p>
        ),
      },
    ],
    [brandName]
  );

  return (
    <LegalPageView
      titleFirst="Terms &"
      titleHighlight="Conditions"
      subtitle={`Operational rules, financial governance standards, and security responsibilities governing authorized access to the ${brandName} workspace.`}
      heroImageSrc="/terms-hero.jpg"
      heroImageAlt={`${brandName} financial advisor reviewing treasury figures and agreements`}
      sections={sections}
    />
  );
}
