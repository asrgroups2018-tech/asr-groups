'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { AccessRequest } from '@/lib/types';
import { AppShell } from '@/components/layout/AppShell';
import { CheckCircle2, Clock3, ClipboardList, ShieldCheck } from 'lucide-react';
import { RequestsQueueTable } from './_components/RequestsQueueTable';
import styles from './RequestsPage.module.css';

export default function RequestsPage() {
  const { setActiveMainTab, approvalRequests, fetchApprovalRequests } = useApp();
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);

  useEffect(() => {
    setActiveMainTab('requests');
  }, [setActiveMainTab]);

  const loadAccessRequests = useCallback(async () => {
    try {
      const response = await fetch('/api/access-requests', { cache: 'no-store' });
      const json = await response.json();
      if (json.success) setAccessRequests(json.data || []);
    } catch (error) {
      console.error('Failed to load access requests:', error);
    }
  }, []);

  const refreshQueue = useCallback(async () => {
    await Promise.all([
      fetchApprovalRequests(),
      loadAccessRequests(),
    ]);
  }, [fetchApprovalRequests, loadAccessRequests]);

  useEffect(() => {
    // The initial request synchronizes the local queue with the live API data.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshQueue();

    const handleWindowFocus = () => void refreshQueue();
    window.addEventListener('focus', handleWindowFocus);
    const refreshTimer = window.setInterval(() => void refreshQueue(), 5000);

    return () => {
      window.removeEventListener('focus', handleWindowFocus);
      window.clearInterval(refreshTimer);
    };
  }, [refreshQueue]);

  const allRequests = [...approvalRequests, ...accessRequests];
  const pendingCount = allRequests.filter((r) => r.status === 'Pending').length;
  const approvedCount = allRequests.filter((r) => r.status === 'Approved').length;
  const autoApprovedCount = allRequests.filter((r) => r.status === 'Auto-Approved').length;
  return (
    <AppShell>
      <main className={`${styles.requestsPage} p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-4 sm:space-y-5`}>
        {/* Top Header Card matching Loans page */}
        <div className={`${styles.requestsHeader} relative p-4 sm:px-6 sm:py-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3.5`}>
          <div className={styles.headerAccent} />
          <div className="relative z-10 flex min-w-0 items-start gap-3 pl-1 sm:items-center">
            <div className={`${styles.headerBadge} flex h-10 w-10 shrink-0 items-center justify-center rounded-xl`}>
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-lg font-bold text-slate-950 sm:text-xl">
                Requests & Approvals Queue
              </h1>
              <p className="mt-0.5 text-xs font-medium text-slate-600 sm:text-sm">
                Manage operational review, loan restructuring, split & merge approvals, and audit sign-offs
              </p>
            </div>
          </div>

        </div>

        {/* 3 High-Impact KPI Badges matching Loans page */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 sm:gap-4">
          <div className={`${styles.metricCard} ${styles.metricMaroon}`}>
            <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-[#701A35] uppercase tracking-wider font-mono">
              Total Requests Logged
            </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#701A35]/10 text-[#701A35]"><ClipboardList className="h-4 w-4" /></span>
            </div>
            <div className="mt-1">
              <h3 className="text-[#701A35] font-black text-xl tracking-tight font-mono">
                {allRequests.length}
              </h3>
            </div>
            <span className="text-[10px] text-slate-600 font-medium mt-0.5 block">
              Across all page and operational requests
            </span>
          </div>

          <div className={`${styles.metricCard} ${styles.metricGreen}`}>
            <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider font-mono">
              Approved & Authorized
            </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700"><CheckCircle2 className="h-4 w-4" /></span>
            </div>
            <div className="mt-1">
              <h3 className="text-emerald-700 font-black text-xl tracking-tight font-mono">
                {approvedCount + autoApprovedCount}
              </h3>
            </div>
            <span className="text-[10px] text-emerald-800 font-bold mt-0.5 block">
              {approvedCount} manual · {autoApprovedCount} auto-passed
            </span>
          </div>

          <div className={`${styles.metricCard} ${styles.metricRose}`}>
            <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-rose-900 uppercase tracking-wider font-mono">
              Pending Review
            </span>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700"><Clock3 className="h-4 w-4" /></span>
            </div>
            <div className="mt-1">
              <h3 className="text-[#701A35] font-black text-xl tracking-tight font-mono">
                {pendingCount}
              </h3>
            </div>
            <span className="text-[10px] text-rose-700 font-bold mt-0.5 block">
              {pendingCount > 0 ? `${pendingCount} action required` : 'All requests up to date'}
            </span>
          </div>
        </div>

        {/* Requests Queue Table */}
        <RequestsQueueTable
          accessRequests={accessRequests}
          onAccessRequestChanged={() => void refreshQueue()}
        />

      </main>
    </AppShell>
  );
}
