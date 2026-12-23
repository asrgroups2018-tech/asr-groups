'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  AlertCircle,
  ChevronRight,
  ArrowLeft,
  Building2,
  Mail,
  Phone,
  MapPin,
} from 'lucide-react';
import { useApp } from '@/lib/store';
import { AppShell } from './AppShell';
import styles from './LegalPageView.module.css';

export interface LegalTocSection {
  id: string;
  number: string;
  label: string;
  icon: React.ReactNode;
  accentClass: string;
  content: React.ReactNode;
}

interface LegalPageViewProps {
  titleFirst: string;
  titleHighlight: string;
  subtitle: string;
  heroImageSrc: string;
  heroImageAlt: string;
  sections: LegalTocSection[];
}

export function resolveLegalBrandName(raw?: string | null): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return 'ASR GROUP';
  const upper = cleaned.toUpperCase();
  if (
    upper === 'ASR GROUP' ||
    upper === 'ASR GROUPS' ||
    upper.includes('MICROFINANCE') ||
    upper.includes('ASR FAMILY') ||
    upper.includes('ASR GROUPS FINANCIAL')
  ) {
    return 'ASR GROUP';
  }
  return upper;
}

export const LegalPageView: React.FC<LegalPageViewProps> = ({
  titleFirst,
  titleHighlight,
  subtitle,
  heroImageSrc,
  heroImageAlt,
  sections,
}) => {
  const { authReady, isAuthenticated, systemSettings } = useApp();
  const [activeSection, setActiveSection] = useState(sections[0]?.id || '');

  const profile = systemSettings?.companyProfile;
  const brandName = resolveLegalBrandName(profile?.tradeName || profile?.companyName);
  const brandLogo = profile?.logoUrl?.trim() || '/groups-finalized.png';
  const currentPeriod = new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  useEffect(() => {
    const scrollContainer = document.getElementById('main-content');
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(entry.target.id);
          }
        });
      },
      {
        root: scrollContainer,
        rootMargin: '-18% 0px -62% 0px',
        threshold: 0,
      }
    );

    sections.forEach(({ id }) => {
      const element = document.getElementById(id);
      if (element) observer.observe(element);
    });

    return () => observer.disconnect();
  }, [sections, isAuthenticated]);

  const scrollToSection = (id: string) => {
    setActiveSection(id);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const pageBody = (
    <div className="min-h-full bg-[var(--background)] text-[var(--foreground)]">
      {/* Standalone Header when visited outside an authenticated session */}
      {authReady && !isAuthenticated && (
        <nav className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--surface)]/92 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <Link href="/login" className="flex min-w-0 items-center gap-2.5">
              <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full ring-1 ring-[#C5A059]/60">
                <Image
                  src={brandLogo}
                  alt={`${brandName} Logo`}
                  width={32}
                  height={32}
                  unoptimized
                  className="h-full w-full object-cover"
                />
              </div>
              <span className="truncate font-serif text-base font-extrabold tracking-wide text-[var(--foreground)]">
                {brandName}
              </span>
            </Link>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C5A059]/60 bg-gradient-to-r from-[#d8b36a] to-[#c5a059] px-4 py-2 text-xs font-extrabold text-[#1a0a13] shadow-xs transition hover:brightness-105"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Sign In</span>
            </Link>
          </div>
        </nav>
      )}

      {/* Hero Section */}
      <header className={`${styles.legalHeroShell} relative overflow-hidden py-6 sm:py-8 lg:py-10`}>
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-[#701A35]"
          aria-hidden="true"
        />

        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center gap-7 lg:flex-row lg:gap-12">
            {/* Left: Heading & Overview */}
            <div className="order-2 w-full lg:order-1 lg:w-1/2">
              <div className={`${styles.legalBadge} mb-3.5 font-mono text-[10px] font-bold uppercase tracking-wider`}>
                <Building2 className="h-3 w-3 shrink-0" />
                <span>{brandName} Governance</span>
              </div>

              <h1 className="mb-3.5 font-serif text-3xl font-extrabold leading-tight tracking-tight text-[var(--foreground)] sm:text-5xl">
                {titleFirst}{' '}
                <span className={styles.legalHighlightText}>{titleHighlight}</span>
              </h1>

              <p className="mb-5 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
                {subtitle}
              </p>

              <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 font-mono text-xs font-medium text-slate-500 shadow-xs">
                <AlertCircle className="h-4 w-4 text-[#C5A059]" />
                <span>Effective: {currentPeriod}</span>
              </div>
            </div>

            {/* Right: Direct Static Human Corporate Photograph */}
            <div className="order-1 w-full lg:order-2 lg:w-1/2">
              <div
                className={styles.legalHeroFrame}
                style={{ backgroundImage: `url('${heroImageSrc}')` }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={heroImageSrc}
                  alt={heroImageAlt}
                  className={styles.legalHeroImg}
                />
                <div className={styles.legalHeroOverlay} aria-hidden="true" />
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content + Responsive Sticky Table of Contents */}
      <div className="mx-auto max-w-7xl px-4 py-7 sm:px-6 sm:py-11 lg:px-8">
        <div className="flex flex-col gap-7 lg:flex-row lg:gap-12">
          {/* Table of Contents (Horizontal Pill Bar on Mobile, Sticky Sidebar on Desktop) */}
          <aside className="relative w-full lg:w-1/4">
            <div className="sticky top-0 z-20 -mx-4 flex gap-2 overflow-x-auto border-b border-[var(--border)] bg-[var(--background)]/95 px-4 py-3 backdrop-blur-sm lg:top-6 lg:mx-0 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:border-0 lg:bg-transparent lg:p-0">
              <p className="mb-1.5 hidden px-3 font-mono text-[11px] font-bold uppercase tracking-wider text-slate-400 lg:block">
                Table of Contents
              </p>

              {sections.map((section) => {
                const isActive = activeSection === section.id;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => scrollToSection(section.id)}
                    className={`flex shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs transition-all lg:w-full lg:rounded-xl lg:px-4 lg:py-2.5 lg:text-sm ${
                      isActive
                        ? `${styles.legalTocBtnActive} shadow-xs`
                        : 'border border-[var(--border)] bg-[var(--surface)] font-medium text-slate-500 hover:border-[#C5A059]/40 hover:text-[var(--foreground)] lg:border-transparent lg:bg-transparent'
                    }`}
                  >
                    <span className={isActive ? 'text-[#C5A059]' : 'text-slate-400'}>
                      {section.icon}
                    </span>
                    <span>{section.label}</span>
                    {isActive && (
                      <ChevronRight className="ml-auto hidden h-4 w-4 text-[#C5A059] lg:block" />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Sections Content Area */}
          <div className="w-full space-y-10 lg:w-3/4 lg:space-y-12">
            {sections.map((section) => (
              <section key={section.id} id={section.id} className="scroll-mt-24">
                <div className="mb-4 flex items-center gap-3">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-extrabold ${section.accentClass}`}
                  >
                    {section.number}
                  </span>
                  <h2 className="font-serif text-xl font-bold text-[var(--foreground)] sm:text-2xl">
                    {section.label.replace(/^\d+\.\s*/, '')}
                  </h2>
                </div>

                <div className="space-y-3.5 text-sm leading-relaxed text-slate-600 sm:text-[15px]">
                  {section.content}
                </div>
              </section>
            ))}

            {/* Dynamic Contact Card Footer Block from Settings */}
            {(profile?.supportEmail || profile?.supportPhone || profile?.registeredAddress) && (
              <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
                {profile?.supportEmail && (
                  <div className={`${styles.legalSectionCard} flex items-start gap-3.5 rounded-2xl p-5`}>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C5A059]/35 bg-[#701A35]/12 text-[#C5A059]">
                      <Mail className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-serif text-sm font-bold text-[var(--foreground)]">
                        Compliance &amp; Support Email
                      </h3>
                      <p className="mt-0.5 text-xs text-slate-500">
                        For account, treasury, or policy inquiries
                      </p>
                      <a
                        href={`mailto:${profile.supportEmail}`}
                        className="mt-1.5 inline-block break-all font-mono text-xs font-bold text-[#C5A059] hover:underline"
                      >
                        {profile.supportEmail}
                      </a>
                    </div>
                  </div>
                )}

                {(profile?.supportPhone || profile?.registeredAddress) && (
                  <div className={`${styles.legalSectionCard} flex items-start gap-3.5 rounded-2xl p-5`}>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#C5A059]/35 bg-[#C5A059]/12 text-[#C5A059]">
                      {profile?.supportPhone ? (
                        <Phone className="h-5 w-5" />
                      ) : (
                        <MapPin className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-serif text-sm font-bold text-[var(--foreground)]">
                        Registered Operations Office
                      </h3>
                      {profile?.supportPhone && (
                        <p className="font-mono text-xs font-bold text-[var(--foreground)]">
                          {profile.supportPhone}
                        </p>
                      )}
                      {profile?.registeredAddress && (
                        <p className="text-xs text-slate-500">{profile.registeredAddress}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  if (authReady && isAuthenticated) {
    return <AppShell>{pageBody}</AppShell>;
  }

  return pageBody;
};
