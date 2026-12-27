'use client';

import React, { Suspense, useEffect } from 'react';
import { useApp } from '@/lib/store';
import { AppShell } from '@/components/layout/AppShell';
import { ReportsView } from './_components/ReportsView';

export default function ReportsPage() {
  const { setActiveMainTab } = useApp();

  useEffect(() => {
    setActiveMainTab('reports');
  }, [setActiveMainTab]);

  return (
    <AppShell>
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">
        <Suspense fallback={<div className="rounded-2xl border border-[var(--border)] p-6 text-sm text-slate-400">Loading reports…</div>}>
          <ReportsView />
        </Suspense>
      </main>
    </AppShell>
  );
}
