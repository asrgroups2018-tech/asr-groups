'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter, usePathname } from 'next/navigation';
import styles from './Sidebar.module.css';
import { useApp } from '@/lib/store';
import {
  LayoutDashboard,
  ShieldCheck,
  CreditCard,
  Users,
  Building2,
  Banknote,
  FileBarChart,
  CalendarDays,
  CheckSquare,
  Landmark,
  ChevronRight,
  X,
  Bell,
  ChevronUp,
  LogOut,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import { RoleBadge } from '@/components/ui/RoleBadge';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { FloatingPopover } from '@/components/ui/FloatingPopover';
import { ModalFrame } from '@/components/ui/ModalFrame';

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  id: string;
  href: string;
  label: string;
  icon: React.ReactNode;
  badge?: string;
  badgeClass?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({ isOpenMobile, onCloseMobile }) => {
  const router = useRouter();
  const pathname = usePathname();
  const {
    setActiveMainTab,
    setSelectedUserId,
    setSelectedCustomerId,
    setSelectedCompanyId,
    setSelectedLoanId,
    currentActor,
    hasModulePermission,
    simulatedRoleId,
    roles,
    showToast,
    systemSettings,
    cheques,
    approvalRequests,
  } = useApp();

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  const activeRoleName = roles.find((role) => role.id === simulatedRoleId)?.name || 'Role';
  const brandLogo = systemSettings?.companyProfile?.logoUrl?.trim() || '/groups-finalized.png';

  const canViewCheques =
    !currentActor.partnerCompanyId &&
    (currentActor.assignedRoleIds.includes(0) || hasModulePermission('cheques', 'view'));
  const canViewRequests =
    !currentActor.partnerCompanyId &&
    (currentActor.assignedRoleIds.includes(0) || hasModulePermission('requests', 'view'));

  const pendingChequesCount = canViewCheques
    ? (cheques || []).filter((c) => c.status === 'Pending').length
    : 0;
  const pendingApprovalsCount = canViewRequests
    ? (approvalRequests || []).filter((r) => r.status === 'Pending').length
    : 0;
  const totalAlertCount = pendingChequesCount + pendingApprovalsCount;

  const handleOpenNotifications = () => {
    const parts: string[] = [];
    if (pendingApprovalsCount > 0) {
      parts.push(`${pendingApprovalsCount} pending approval${pendingApprovalsCount === 1 ? '' : 's'}`);
    }
    if (pendingChequesCount > 0) {
      parts.push(`${pendingChequesCount} pending cheque${pendingChequesCount === 1 ? '' : 's'} awaiting deposit`);
    }

    if (parts.length > 0) {
      showToast('Notifications', parts.join(' · '), 'info');
    } else {
      showToast('Notifications', 'All caught up — no pending notifications.', 'info');
    }
  };

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST', cache: 'no-store' });
    } catch (error) {
      console.error('Sign out request failed:', error);
    } finally {
      localStorage.removeItem('asr_token');
      localStorage.removeItem('asr_user');
      sessionStorage.removeItem('asr_token');
      sessionStorage.removeItem('asr_user');
      router.replace('/login');
      router.refresh();
    }
  };

  const allNavItems: NavItem[] = [
    { id: 'dashboard', href: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" /> },
    ...(currentActor.partnerCompanyId ? [{ id: 'partner', href: '/partner', label: 'Company Account', icon: <Landmark className="w-4 h-4" /> }] : []),
    { id: 'loans', href: '/loans', label: 'Loans', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'customers', href: '/customers', label: 'Customers', icon: <Users className="w-4 h-4" /> },
    { id: 'companies', href: '/companies', label: 'Companies', icon: <Building2 className="w-4 h-4" /> },
    { id: 'cheques', href: '/cheques', label: 'Cheques', icon: <Landmark className="w-4 h-4" /> },
    { id: 'schedule', href: '/schedule', label: 'Schedule', icon: <CalendarDays className="w-4 h-4" /> },
    { id: 'collections', href: '/collections', label: 'Collections', icon: <Banknote className="w-4 h-4" /> },
    { id: 'reports', href: '/reports', label: 'Reports', icon: <FileBarChart className="w-4 h-4" /> },
    {
      id: 'requests',
      href: '/requests',
      label: 'Requests & Approvals',
      icon: <CheckSquare className="w-4 h-4" />,
    },
    {
      id: 'administration',
      href: '/administration',
      label: 'Administration',
      icon: <ShieldCheck className="w-4 h-4" />,
    },
  ];

  // Every account, including customers, follows the persisted view permission
  // for its effective role. The database seed provides the default customer
  // pages; any additional saved page access is picked up here automatically.
  const navItems = currentActor.partnerCompanyId
    ? allNavItems.filter((item) => item.id === 'partner' || item.id === 'schedule' || item.id === 'reports')
    : allNavItems.filter((item) => {
        if (currentActor.assignedRoleIds.includes(0)) return true;
        return hasModulePermission(item.id, 'view');
      });

  const handleNavClick = (tabId: string, href: string) => {
    setActiveMainTab(tabId);
    setSelectedUserId(null);
    setSelectedCustomerId(null);
    setSelectedCompanyId(null);
    setSelectedLoanId(null);
    setIsProfileOpen(false);
    onCloseMobile();
    router.push(href);
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={() => {
            setIsProfileOpen(false);
            onCloseMobile();
          }}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs md:hidden"
        />
      )}

      {/* Sidebar Container */}
      <aside
        aria-label="Primary navigation"
        className={`${styles.sidebarShell} fixed inset-y-0 left-0 z-40 flex h-dvh w-[272px] max-w-[85vw] shrink-0 flex-col text-slate-300 transition-transform duration-300 ease-out select-none md:relative md:inset-auto md:left-auto md:h-full md:w-60 md:max-w-none md:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className={`${styles.brandHeader} flex shrink-0 items-center justify-between gap-2 px-3 py-2.5`}>
          <button
            type="button"
            onClick={() =>
              handleNavClick(
                currentActor.partnerCompanyId ? 'partner' : 'dashboard',
                currentActor.partnerCompanyId ? '/partner' : '/dashboard'
              )
            }
            className="flex min-w-0 items-center gap-3 text-left cursor-pointer"
          >
            <div className={`${styles.brandLogoRing} relative h-9 w-9 shrink-0 overflow-hidden`}>
              {brandLogo.startsWith('/') ? (
                <Image
                  src={brandLogo}
                  alt="ASR GROUP Logo"
                  fill
                  sizes="36px"
                  className="object-cover"
                  priority
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={brandLogo}
                  alt="ASR GROUP Logo"
                  className="h-full w-full object-cover"
                />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="truncate font-serif text-sm font-bold tracking-wide text-[#EED8A1] leading-tight">
                ASR GROUP
              </h1>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setIsProfileOpen(false);
              onCloseMobile();
            }}
            className={`${styles.mobileCloseBtn} md:hidden inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg cursor-pointer`}
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Section */}
        <div className={`${styles.navScroll} min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 py-2`}>
          <nav aria-label="Main menu" className="space-y-0.5">
            {navItems.map((item) => {
              const isActive =
                (item.id === 'dashboard' && (pathname === '/' || pathname === '/dashboard' || pathname.startsWith('/dashboard'))) ||
                (item.id !== 'dashboard' && pathname.startsWith(`/${item.id}`));

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id, item.href)}
                  onMouseEnter={() => router.prefetch(item.href)}
                  onFocus={() => router.prefetch(item.href)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer group ${
                    isActive ? styles.navItemActive : styles.navItem
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`${styles.navIconWrap} shrink-0 ${
                        isActive ? styles.navIconWrapActive : ''
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {item.badge && (
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] border ${
                          item.badgeClass || 'bg-white/10 text-white'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                    {isActive && (
                      <ChevronRight className={`${styles.navChevronActive} w-3.5 h-3.5`} />
                    )}
                  </div>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Account controls stay at the bottom so sign out is always easy to find. */}
        <div className={`${styles.workspaceFooter} relative shrink-0 p-2.5 space-y-1.5`}>
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#C5A059]/75">
              Workspace
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenNotifications}
                className={`${styles.workspaceActionBtn} relative inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer`}
                title={totalAlertCount > 0 ? `Notifications (${totalAlertCount})` : 'Notifications'}
                aria-label={totalAlertCount > 0 ? `Notifications, ${totalAlertCount} pending` : 'Notifications'}
              >
                <Bell className="h-3.5 w-3.5" />
              </button>
              <ThemeToggle className={`${styles.workspaceThemeBtn} !h-7 !w-7 !rounded-lg cursor-pointer`} />
            </div>
          </div>

          <button
            ref={profileButtonRef}
            type="button"
            onClick={() => setIsProfileOpen((open) => !open)}
            className={`${styles.profileTrigger} ${
              isProfileOpen ? styles.profileTriggerOpen : ''
            } flex w-full items-center gap-2 rounded-xl p-1.5 text-left cursor-pointer`}
            aria-expanded={isProfileOpen}
          >
            <div
              className={`${styles.avatarBadge} flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-bold tracking-wider`}
            >
              {currentActor.initials}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-bold text-white leading-tight">
                {currentActor.name}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[9px] font-medium text-slate-400 leading-tight">
                <span className="truncate">{activeRoleName}</span>
              </p>
            </div>
            <ChevronUp
              className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-150 ${
                isProfileOpen ? 'rotate-180 text-[#EED8A1]' : ''
              }`}
            />
          </button>

          {isProfileOpen && (
            <FloatingPopover
              anchorRef={profileButtonRef}
              open={isProfileOpen}
              onClose={() => setIsProfileOpen(false)}
              preferredSide="top"
              className={`${styles.profilePopover} rounded-2xl p-3`}
            >
              <div className="border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`${styles.avatarBadge} flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tracking-wider`}
                  >
                    {currentActor.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">{currentActor.name}</p>
                    <p className="truncate text-[10px] text-slate-400 mt-0.5">{currentActor.email}</p>
                  </div>
                </div>
                <div className={`${styles.popoverMetaRow} mt-2.5 flex flex-wrap items-center justify-between gap-1.5 rounded-xl px-2 py-1.5`}>
                  <RoleBadge
                    roleId={simulatedRoleId}
                    roleName={activeRoleName}
                    size="xs"
                    showId={false}
                    className={styles.popoverRoleBadge}
                  />
                  <span className="font-mono text-[10px] text-slate-400">ID: {currentActor.id}</span>
                </div>
              </div>
              <div className="pt-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileOpen(false);
                    setIsSignOutOpen(true);
                  }}
                  className={`${styles.signOutAction} flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer`}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </FloatingPopover>
          )}
        </div>
      </aside>

      {isSignOutOpen && (
        <ModalFrame
          onClose={() => setIsSignOutOpen(false)}
          dismissible={!isSigningOut}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/65 px-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !isSigningOut) setIsSignOutOpen(false);
          }}
        >
          <div
            className={`${styles.signOutDialog} motion-modal w-full max-w-[420px] rounded-2xl`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="sidebar-sign-out-title"
          >
            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`${styles.signOutIconWrap} flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl`}
                >
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h2
                    id="sidebar-sign-out-title"
                    className="font-serif text-base sm:text-[17px] font-bold text-slate-900 leading-snug"
                  >
                    Sign out of ASR GROUP?
                  </h2>
                  <p className="mt-1 text-xs sm:text-[13px] leading-relaxed text-slate-500">
                    Your current session will be securely ended on this device.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close sign out dialog"
                  disabled={isSigningOut}
                  onClick={() => setIsSignOutOpen(false)}
                  className={`${styles.signOutCloseBtn} rounded-lg p-1.5 disabled:opacity-50 cursor-pointer shrink-0`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Active Session Summary */}
              <div className={`${styles.signOutSessionCard} flex items-center justify-between gap-3 rounded-xl px-3 py-2.5`}>
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`${styles.avatarBadge} flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tracking-wider`}
                  >
                    {currentActor.initials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-slate-900 leading-tight">
                      {currentActor.name}
                    </p>
                    <p className="truncate text-[11px] text-slate-500 mt-0.5 leading-tight">
                      {currentActor.email}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-[#C5A059]/35 bg-[#701A35]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#701A35] whitespace-nowrap">
                  {activeRoleName}
                </span>
              </div>
            </div>

            <div className={`${styles.signOutFooter} flex flex-col-reverse gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-2.5 sm:px-5`}>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => setIsSignOutOpen(false)}
                className={`${styles.signOutCancelBtn} min-h-[42px] sm:min-h-[38px] w-full sm:w-auto rounded-xl px-4 py-2 text-xs sm:text-[13px] font-semibold disabled:opacity-50 cursor-pointer`}
              >
                Stay signed in
              </button>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={handleSignOut}
                className={`${styles.signOutConfirmBtn} min-h-[42px] sm:min-h-[38px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-[13px] font-semibold disabled:opacity-70 cursor-pointer`}
              >
                {isSigningOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
                <span>{isSigningOut ? 'Signing out…' : 'Confirm sign out'}</span>
              </button>
            </div>
          </div>
        </ModalFrame>
      )}
    </>
  );
};
