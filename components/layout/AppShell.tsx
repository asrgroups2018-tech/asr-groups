'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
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
  const { authReady, isAuthenticated, currentActor, systemSettings } = useApp();
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const brandName = 'ASR GROUP';
  const brandLogo = systemSettings?.companyProfile?.logoUrl?.trim() || '/groups-finalized.png';

  useEffect(() => {
    if (authReady && !isAuthenticated) router.replace('/login');
    if (authReady && isAuthenticated && currentActor.partnerCompanyId) {
      const partnerRoutes = pathname === '/partner' || pathname === '/reports' || pathname.startsWith('/reports/') || pathname === '/schedule' || pathname.startsWith('/schedule/');
      if (!partnerRoutes) router.replace('/partner');
    }
  }, [authReady, currentActor.partnerCompanyId, isAuthenticated, pathname, router]);

  if (!authReady || !isAuthenticated) {
    return <div className="flex h-screen w-screen items-center justify-center bg-[#F8F6F1]"><div className="rounded-2xl border border-[#E7DFD2] bg-white px-6 py-5 text-sm font-semibold text-slate-600 shadow-sm">Loading your ASR account…</div></div>;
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

          <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pb-6 outline-none">
            {children}
          </main>
          <Footer />
        </div>
      </div>

      {/* Global Toast Container */}
      <ToastContainer />
    </div>
  );
};
