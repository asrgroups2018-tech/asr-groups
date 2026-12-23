'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import styles from './AppShell.module.css';
import { Sidebar } from './Sidebar';
import { Footer } from './Footer';
import { ToastContainer } from '@/components/ui/Toast';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useApp } from '@/lib/store';
import { Menu } from 'lucide-react';

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const router = useRouter();
  const pathname = usePathname();
  const { authReady, isAuthenticated, isLoading, currentActor, systemSettings } = useApp();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [hasBootstrapped, setHasBootstrapped] = useState(
    () => authReady && isAuthenticated && !isLoading
  );
  const brandName = 'ASR GROUP';
  const brandLogo = systemSettings?.companyProfile?.logoUrl?.trim() || '/groups-finalized.png';

  useEffect(() => {
    if (authReady && !isAuthenticated) router.replace('/login');
    if (authReady && isAuthenticated && currentActor.partnerCompanyId) {
      const partnerRoutes =
        pathname === '/partner' ||
        pathname === '/privacy' ||
        pathname === '/terms' ||
        pathname === '/reports' ||
        pathname.startsWith('/reports/') ||
        pathname === '/schedule' ||
        pathname.startsWith('/schedule/');
      if (!partnerRoutes) router.replace('/partner');
    }
  }, [authReady, currentActor.partnerCompanyId, isAuthenticated, pathname, router]);

  // Keep one unified shimmer across auth check + initial data fetch so pages
  // never flash two different loading screens back-to-back.
  useEffect(() => {
    const ready = authReady && isAuthenticated && !isLoading;
    const rafId = requestAnimationFrame(() => {
      setHasBootstrapped((prev) => {
        if (!authReady || !isAuthenticated) return false;
        if (ready) return true;
        return prev;
      });
    });
    return () => cancelAnimationFrame(rafId);
  }, [authReady, isAuthenticated, isLoading]);

  const isWorkspaceReady = hasBootstrapped || (authReady && isAuthenticated && !isLoading);

  if (!authReady || !isAuthenticated || !isWorkspaceReady) {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading workspace"
        className={`${styles.skeletonPage} flex h-dvh w-full overflow-hidden select-none`}
      >
        {/* Desktop Sidebar Skeleton */}
        <aside className={`${styles.skeletonSidebar} hidden md:flex w-60 shrink-0 flex-col justify-between p-3`}>
          <div className="space-y-4">
            <div className="flex items-center gap-3 px-0.5 pb-3 border-b border-white/10">
              <div className="relative h-9 w-9 shrink-0 overflow-hidden rounded-full ring-1 ring-[#EED8A1]/35">
                {brandLogo.startsWith('/') ? (
                  <Image
                    src={brandLogo}
                    alt={`${brandName} Logo`}
                    fill
                    sizes="36px"
                    className="object-cover"
                    priority
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={brandLogo} alt={`${brandName} Logo`} className="h-full w-full object-cover" />
                )}
              </div>
              <span className="font-serif text-sm font-bold tracking-wide text-[#EED8A1] truncate">
                {brandName}
              </span>
            </div>

            <div className="space-y-1.5">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className={`${styles.shimmerDark} h-8 rounded-lg`}
                  style={{ opacity: Math.max(0.45, 1 - idx * 0.06) }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-white/10">
            <div className="flex items-center justify-between">
              <div className={`${styles.shimmerDark} h-2.5 w-16 rounded-full`} />
              <div className="flex gap-1.5">
                <div className={`${styles.shimmerDark} h-7 w-7 rounded-lg`} />
                <div className={`${styles.shimmerDark} h-7 w-7 rounded-lg`} />
              </div>
            </div>
            <div className={`${styles.shimmerDark} h-10 rounded-xl`} />
          </div>
        </aside>

        {/* Main Workspace Skeleton */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Mobile Header Skeleton */}
          <div className={`${styles.skeletonMobileBar} flex shrink-0 items-center justify-between px-3.5 py-2.5 md:hidden`}>
            <div className="flex items-center gap-2.5">
              <div className={`${styles.shimmerDark} h-9 w-9 rounded-xl`} />
              <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full">
                {brandLogo.startsWith('/') ? (
                  <Image
                    src={brandLogo}
                    alt={`${brandName} Logo`}
                    fill
                    sizes="32px"
                    className="object-cover"
                    priority
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={brandLogo} alt={`${brandName} Logo`} className="h-full w-full object-cover" />
                )}
              </div>
              <span className="font-serif text-sm font-bold tracking-wide text-[#EED8A1]">
                {brandName}
              </span>
            </div>
            <div className={`${styles.shimmerDark} h-9 w-9 rounded-xl`} />
          </div>

          {/* Generic Workspace Shimmer (fits every route cleanly in light & dark mode) */}
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden">
            <div className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-5">
              {/* Page Command Bar Shimmer */}
              <div className={`${styles.skeletonSurface} ${styles.skeletonHeaderAccent} rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
                <div className="flex items-center gap-3 pl-1">
                  <div className={`${styles.shimmerBlock} h-10 w-10 rounded-xl shrink-0`} />
                  <div className="space-y-2">
                    <div className={`${styles.shimmerBlock} h-5 w-44 sm:w-60 rounded-lg`} />
                    <div className={`${styles.shimmerBlock} h-3.5 w-32 sm:w-48 rounded-md`} />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <div className={`${styles.shimmerBlock} h-9 w-24 rounded-xl`} />
                  <div className={`${styles.shimmerBlock} h-9 w-28 rounded-xl`} />
                </div>
              </div>

              {/* Summary Metric Cards Shimmer */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className={`${styles.skeletonSurface} rounded-2xl p-4 space-y-3`}>
                    <div className="flex items-center justify-between">
                      <div className={`${styles.shimmerBlock} h-3 w-24 rounded`} />
                      <div className={`${styles.shimmerBlock} h-7 w-7 rounded-lg`} />
                    </div>
                    <div className={`${styles.shimmerBlock} h-6 w-32 rounded-md`} />
                    <div className={`${styles.shimmerBlock} h-2.5 w-36 rounded`} />
                  </div>
                ))}
              </div>

              {/* Filter & Table/Content Shimmer */}
              <div className={`${styles.skeletonSurface} rounded-2xl p-4 sm:p-5 space-y-4`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200/60">
                  <div className={`${styles.shimmerBlock} h-9 w-full sm:w-72 rounded-xl`} />
                  <div className="flex items-center gap-2">
                    <div className={`${styles.shimmerBlock} h-9 w-24 rounded-xl`} />
                    <div className={`${styles.shimmerBlock} h-9 w-24 rounded-xl`} />
                  </div>
                </div>
                <div className="space-y-3">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div
                      key={idx}
                      className={`${styles.shimmerBlock} h-12 w-full rounded-xl`}
                      style={{ opacity: Math.max(0.4, 1 - idx * 0.1) }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <Footer />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell relative flex h-dvh w-full flex-col overflow-hidden bg-[#F8F6F1]">
      <a href="#main-content" className="app-skip-link">Skip to main content</a>
      <div className="flex min-h-0 w-full flex-1 overflow-hidden">
        <Sidebar
          isOpenMobile={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
        />

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#2C1420] bg-[#1A0A13] px-3.5 py-2.5 text-slate-200 shadow-xs md:hidden">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsMobileSidebarOpen(true)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#EED8A1] transition hover:border-[#C5A059]/45 hover:bg-white/10 active:scale-95"
                aria-label="Open navigation menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => router.push(currentActor.partnerCompanyId ? '/partner' : '/dashboard')}
                className="flex min-w-0 items-center gap-2.5 text-left"
              >
                <div className="relative h-8 w-8 shrink-0 overflow-hidden rounded-full shadow-xs">
                  {brandLogo.startsWith('/') ? (
                    <Image
                      src={brandLogo}
                      alt={`${brandName} Logo`}
                      fill
                      sizes="32px"
                      className="object-cover"
                      priority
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
                <span className="truncate font-serif text-sm font-bold tracking-wide text-[#EED8A1]">
                  {brandName}
                </span>
              </button>
            </div>

            <ThemeToggle className="!h-9 !w-9 shrink-0 !rounded-xl !border-white/15 !bg-white/5 !text-[#EED8A1] hover:!border-[#C5A059]/45 hover:!bg-white/10" />
          </header>

          <main id="main-content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden outline-none">
            <div className="flex-1 pb-6">
              {children}
            </div>
            <Footer />
          </main>
        </div>
      </div>

      {/* Global Toast Container */}
      <ToastContainer />
    </div>
  );
};
