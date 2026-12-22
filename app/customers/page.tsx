'use client';

import React, { useEffect } from 'react';
import { useApp } from '@/lib/store';
import { AppShell } from '@/components/layout/AppShell';
import { CustomersListView } from './_components/CustomersListView';

export default function CustomersPage() {
  const { setActiveMainTab, setSelectedCustomerId } = useApp();

  useEffect(() => {
    setActiveMainTab('customers');
    setSelectedCustomerId(null);
  }, [setActiveMainTab, setSelectedCustomerId]);

  return (
    <AppShell>
      <main className="p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
        <CustomersListView />
      </main>
    </AppShell>
  );
}
