'use client';

import React from 'react';
import { Users } from 'lucide-react';
import { useApp } from '@/lib/store';
import { UserManagementTab } from './UserManagementTab';
import { UserDetailsView } from './UserDetailsView';
import styles from './AdminSection.module.css';

/** Administration is one workspace: people first, with access managed in context. */
export const AdminSection: React.FC = () => {
  const { selectedUserId, users, isLoading } = useApp();

  return (
    <div className={`${styles.adminPage} flex min-h-0 flex-1 flex-col`}>
      <header className="w-full px-4 pt-4 sm:px-6 lg:px-8">
        <div className={`${styles.adminHeader} relative mx-auto flex w-full max-w-7xl flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5`}>
          <div className={styles.headerAccent} />
          <div className="relative z-10 flex min-w-0 items-start gap-3 pl-1 sm:items-center">
            <div className={`${styles.headerBadge} flex h-10 w-10 shrink-0 items-center justify-center rounded-xl`}>
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-lg font-bold tracking-tight text-slate-950 sm:text-xl">Administration</h1>
              <p className="mt-0.5 text-xs font-medium text-slate-600 sm:text-sm">Manage accounts, roles, and system access</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-1 min-h-0 p-4 sm:p-6 lg:p-8">
        {isLoading && (!users || users.length <= 1) ? (
          <div className="w-full space-y-5 animate-pulse">
            <div className="h-20 w-full rounded-2xl bg-slate-200" />
            <div className="h-96 w-full rounded-2xl bg-slate-200" />
          </div>
        ) : selectedUserId ? (
          <div className="w-full">
            <UserDetailsView key={selectedUserId} />
          </div>
        ) : (
          <div className="w-full">
            <UserManagementTab />
          </div>
        )}
      </main>
    </div>
  );
};
