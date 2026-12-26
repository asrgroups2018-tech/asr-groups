'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ShieldCheck, FileText } from 'lucide-react';
import { useApp } from '@/lib/store';
import { resolveLegalBrandName } from './LegalPageView';

export const Footer: React.FC = () => {
  const { systemSettings } = useApp();

  const profile = systemSettings?.companyProfile;
  const brandName = resolveLegalBrandName(profile?.tradeName || profile?.companyName);
  const legalName = resolveLegalBrandName(profile?.legalEntityName || profile?.companyName || brandName);
  const brandLogo = profile?.logoUrl?.trim() || '/groups-finalized.png';
  const currentYear = new Date().getFullYear();

  return (
    <footer className="app-footer relative w-full shrink-0 select-none overflow-hidden border-t border-[#E6DFD1] px-3.5 py-2.5 text-slate-600 sm:px-6 md:px-8 md:py-3">
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-gradient-to-r from-[#701A35]/70 via-[#C5A059] to-[#701A35]/70 opacity-80"
        aria-hidden="true"
      />

      <div className="mx-auto flex w-full flex-col gap-1.5 md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:items-center md:gap-4">
        {/* Mobile Row 1 (Logo Left + Privacy/Terms Right); Splits cleanly on Desktop */}
        <div className="flex w-full items-center justify-between gap-2 md:contents">
          {/* Left: Dynamic Company Logo & Brand Name */}
          <div className="flex min-w-0 items-center justify-start gap-2 md:order-1">
            <div className="relative h-6 w-6 shrink-0 overflow-hidden rounded-full ring-1 ring-[#C5A059]/60 shadow-[0_0_12px_rgba(197,160,89,0.22)]">
              {brandLogo.startsWith('/') ? (
                <Image
                  src={brandLogo}
                  alt={`${brandName} Logo`}
                  fill
                  sizes="24px"
                  className="object-cover"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={brandLogo}
                  alt={`${brandName} Logo`}
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <span className="app-footer-brand truncate font-serif text-xs font-extrabold tracking-wide text-[#521127]">
              {brandName}
            </span>
          </div>

          {/* Right: Privacy & Terms Links */}
          <nav
            aria-label="Legal navigation"
            className="flex shrink-0 items-center justify-end gap-1.5 text-[11px] font-semibold md:order-3 md:gap-2"
          >
            <Link
              href="/privacy"
              className="app-footer-link inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-slate-600 transition-all hover:border-[#C5A059]/40 hover:bg-[#C5A059]/10 hover:text-[#701A35] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059] md:gap-1.5 md:px-2.5"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#C5A059]" />
              <span>Privacy</span>
            </Link>
            <span className="text-slate-300/60" aria-hidden="true">
              ·
            </span>
            <Link
              href="/terms"
              className="app-footer-link inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-1 text-slate-600 transition-all hover:border-[#C5A059]/40 hover:bg-[#C5A059]/10 hover:text-[#701A35] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C5A059] md:gap-1.5 md:px-2.5"
            >
              <FileText className="h-3.5 w-3.5 text-[#C5A059]" />
              <span>Terms</span>
            </Link>
          </nav>
        </div>

        {/* Center: Copyright */}
        <p className="text-center font-mono text-[10px] font-medium tracking-wide text-slate-500 sm:text-[11px] md:order-2">
          © {currentYear} {legalName} · All rights reserved
        </p>
      </div>
    </footer>
  );
};
