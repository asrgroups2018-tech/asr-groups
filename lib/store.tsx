'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { usePathname } from 'next/navigation';
import {
  User,
  Role,
  PermissionMatrixState,
  ApprovalRule,
  AuditLogEntry,
  SystemSettingsState,
  RoleId,
  AdminTab,
  UserDetailsTab,
  UserStatus,
  ShareholderCompany,
  CompanyProfile,
  SecurityPolicy,
  Customer,
  Company,
  Loan,
  Installment,
  RepaymentFrequency,
  HistoricalReceiptRow,
  ApprovalRequest,
  ModuleAction,
  CUSTOMER_ROLE_ID,
  Cheque,
} from './types';
import {
  ROLES_DATA,
  INITIAL_PERMISSION_MATRIX,
  INITIAL_SYSTEM_SETTINGS,
} from './seedData';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  type: 'success' | 'warning' | 'error' | 'info';
  timestamp: number;
}

export interface DashboardData {
  heroMetric: {
    title: string;
    value: number;
    label: string;
  };
  kpis: {
    totalDisbursed: number;
    totalRecovered?: number;
    totalOutstanding: number;
    todayCollections: number;
    overdueAmount: number;
    bouncedAmount?: number;
    bouncedCount?: number;
    unpaidPastDueAmount?: number;
    unpaidPastDueCount?: number;
    netProfitThisMonth: number | null;
    isHistoricalOnly?: boolean;
    collectionRate: number;
    activeLoansCount: number;
    totalClients: number;
  };
  portfolioHealth: {
    totalInstallments: number;
    onTimeCount: number;
    overdueCount: number;
    bouncedCount?: number;
    unpaidPastDueCount?: number;
    closedCount: number;
    pendingCount: number;
    unclassifiedCount?: number;
    onTimePercent: number;
    overduePercent: number;
    unclassifiedPercent?: number;
  };
  companyFunding: {
    name: string;
    shortCode: string;
    isOutsideParty: boolean;
    totalFunded: number;
    totalCollected: number;
    outstanding: number;
  }[];
  sparkline: number[];
  monthlyTrend: { month: string; disbursed: number; collected: number }[];
  todaysSchedule: Installment[];
}

interface AppContextType {
  // Navigation & Simulation
  activeMainTab: string;
  setActiveMainTab: (tab: string) => void;
  activeAdminTab: AdminTab;
  setActiveAdminTab: (tab: AdminTab) => void;
  selectedUserId: string | null;
  setSelectedUserId: (userId: string | null) => void;
  selectedCustomerId: string | null;
  setSelectedCustomerId: (id: string | null) => void;
  selectedCompanyId: string | null;
  setSelectedCompanyId: (id: string | null) => void;
  selectedLoanId: string | null;
  setSelectedLoanId: (id: string | null) => void;
  userDetailsTab: UserDetailsTab;
  setUserDetailsTab: (tab: UserDetailsTab) => void;
  simulatedRoleId: RoleId;
  setSimulatedRoleId: (roleId: RoleId) => void;
  currentActor: User;
  hasModulePermission: (moduleId: string, action?: ModuleAction) => boolean;
  authReady: boolean;
  isAuthenticated: boolean;

  // Data State
  users: User[];
  roles: Role[];
  permissionMatrix: PermissionMatrixState;
  approvalRules: ApprovalRule[];
  auditLogs: AuditLogEntry[];
  systemSettings: SystemSettingsState;
  customers: Customer[];
  companies: Company[];
  loans: Loan[];
  cheques: Cheque[];
  receipts: HistoricalReceiptRow[];
  approvalRequests: ApprovalRequest[];
  dashboardData: DashboardData | null;
  toasts: ToastMessage[];
  isLoading: boolean;
  isSavingReceipt: boolean;

  // Backend API Operations
  refreshAll: (showLoadingState?: boolean) => Promise<void>;
  fetchReceipts: (category?: 'ALL' | 'ASR_ONLY' | 'OUTSIDE_ONLY', query?: string) => Promise<void>;
  fetchApprovalRequests: (status?: string, changeType?: string, query?: string) => Promise<void>;
  showToast: (title: string, description?: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;

  // Requests & Approvals
  createApprovalRequest: (data: any) => Promise<ApprovalRequest | null>;
  approveRequest: (id: string, notes?: string) => Promise<boolean>;
  rejectRequest: (id: string, notes: string) => Promise<boolean>;

  // Admin & User Operations
  updateUserRoles: (userId: string, roleIds: RoleId[], primaryRoleId: RoleId) => Promise<boolean>;
  updateUserProfile: (userId: string, data: Partial<User>) => Promise<void>;
  createUser: (userData: Omit<User, 'id' | 'createdAt' | 'lastLogin' | 'sessions'>) => Promise<User | null>;
  toggleUserStatus: (userId: string, status: UserStatus, reason?: string) => Promise<void>;
  deleteUser: (userId: string) => Promise<void>;
  resetUserPassword: (userId: string) => Promise<void>;
  forceLogoutSession: (userId: string, sessionId: string) => Promise<void>;
  toggleTwoFactor: (userId: string) => Promise<void>;
  updatePermissionMatrix: (newMatrix: PermissionMatrixState) => Promise<void>;
  updateRole: (roleId: number, data: Partial<Role>) => Promise<boolean>;
  createRole: (roleData: Partial<Role>) => Promise<Role | null>;
  deleteRole: (roleId: number) => Promise<boolean>;
  addApprovalRule: (rule: Omit<ApprovalRule, 'id' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  updateApprovalRule: (id: string, updates: Partial<ApprovalRule>) => Promise<void>;
  deleteApprovalRule: (id: string) => Promise<void>;
  updateCompanyProfile: (profile: CompanyProfile) => Promise<void>;
  updateShareholders: (shareholders: ShareholderCompany[]) => Promise<boolean>;
  updateSecurityPolicy: (policy: SecurityPolicy) => Promise<void>;
  updateFeatureToggles: (toggles: SystemSettingsState['featureToggles']) => Promise<void>;
  triggerBackupNow: () => Promise<void>;

  // Customer Operations
  createCustomer: (data: Partial<Customer> & { name: string }) => Promise<Customer | null>;
  createLoanBorrower: (data: { name: string; place?: string; codeNo?: string }) => Promise<Customer | null>;
  updateCustomer: (id: string, updates: Partial<Customer>) => Promise<Customer | null>;
  deleteCustomer: (id: string) => Promise<boolean>;

  // Cheque Operations
  createCheque: (data: {
    chequeNumber: string;
    customerId?: string | null;
    customerName: string;
    amount: number;
    depositDate: string;
  }) => Promise<Cheque | null>;
  markChequeDeposited: (
    id: string,
    depositedAt?: string,
    confirmedAmount?: number,
    followUpDate?: string
  ) => Promise<boolean>;
  updateChequeDetails: (id: string, updates: { chequeNumber?: string; depositDate?: string }) => Promise<Cheque | null>;
  deleteCheque: (id: string) => Promise<boolean>;

  // Company Operations
  createCompany: (data: Partial<Company> & {
    name: string;
    shortCode: string;
    isOutsideParty?: boolean;
    openingBalance?: number;
    openingBalanceType?: 'DEBIT' | 'CREDIT';
  }) => Promise<Company | null>;
  updateCompany: (id: string, updates: Partial<Company>) => Promise<Company | null>;
  updateCompanyOpeningBalance: (id: string, openingBalance: number, openingBalanceType: 'DEBIT' | 'CREDIT') => Promise<Company | null>;
  deleteCompany: (id: string) => Promise<boolean>;

  // Loan Engine v2 Operations
  createLoan: (loanData: {
    customerId: string;
    codeNo?: string;
    totalAmount: number;
    disbursedAmount?: number | null;
    interestAmount?: number | null;
    openingBalance?: number;
    openingBalanceType?: 'DEBIT' | 'CREDIT';
    isOpeningBalanceOnly?: boolean;
    startDate: string;
    frequency: RepaymentFrequency;
    splits: { companyId: string; splitPercent: number; splitAmount: number }[];
    installments: {
      dueDate: string;
      amountDue: number;
      paymentThrough?: string | null;
      chqNo?: string | null;
      depositDate?: string | null;
      registerCode?: string;
      borrowerCode?: string;
      companySplits: Record<string, number>;
      remarks?: string;
    }[];
  }) => Promise<Loan | null>;
  updateLoanOpeningBalance: (id: string, openingBalance: number, openingBalanceType: 'DEBIT' | 'CREDIT') => Promise<Loan | null>;
  updateLoanInstallment: (
    installmentId: string,
    updates: {
      status?: string;
      recdDate?: string | null;
      followUpDate?: string | null;
      amountDue?: number;
      paidAmount?: number;
      addPaymentAmount?: number;
      payments?: {
        id?: string;
        amount: number;
        recdDate: string;
        paymentThrough?: string | null;
        chqNo?: string | null;
        depositDate?: string | null;
        remarks?: string | null;
      }[];
      dueDate?: string;
      rowType?: 'EMI' | 'PENALTY';
      paymentThrough?: string | null;
      chqNo?: string | null;
      depositDate?: string | null;
      registerCode?: string;
      borrowerCode?: string;
      depName?: string;
      place?: string;
      remarks?: string;
      companySplits?: Record<string, number>;
    }
  ) => Promise<Installment | null>;
  updateFullLoan: (
    loanId: string,
    data: {
      customerName?: string;
      customerClosingBalance?: number;
      codeNo?: string;
      place?: string;
      status?: string;
      frequency?: string;
      startDate?: string;
      disbursedAmount?: number | null;
      interestAmount?: number | null;
      installments: {
        id?: string;
        seqNo: number;
        rowType?: 'EMI' | 'PENALTY';
        dueDate: string;
        amountDue: number;
        paidAmount?: number;
        payments?: {
          id?: string;
          amount: number;
          recdDate: string;
          paymentThrough?: string | null;
          chqNo?: string | null;
          depositDate?: string | null;
          remarks?: string | null;
        }[];
        status: string;
        recdDate?: string | null;
        followUpDate?: string | null;
        paymentThrough?: string | null;
        chqNo?: string | null;
        depositDate?: string | null;
        registerCode?: string | null;
        borrowerCode?: string | null;
        place?: string | null;
        depName?: string | null;
        remarks?: string | null;
        companySplits: Record<string, number>;
        othersName?: string | null;
      }[];
    }
  ) => Promise<Loan | null>;
  deleteLoan: (id: string) => Promise<boolean>;

  // Excel Grid Mutation
  updateHistoricalReceipt: (
    installmentId: string,
    updates: Partial<HistoricalReceiptRow>
  ) => Promise<boolean>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const ROOT_ADMIN_FALLBACK: User = {
  id: 'ADM-1001',
  name: 'System Administrator',
  email: 'admin@asrgroups.in',
  phone: '+91 98401 22345',
  initials: 'SA',
  assignedRoleIds: [0],
  primaryRoleId: 0,
  status: 'Active',
  department: 'Administration',
  designation: 'Super Administrator',
  joinedDate: '2026-01-01',
  createdAt: '2026-01-01 09:00',
  lastLogin: '2026-08-23 10:00',
  twoFactorEnabled: true,
  sessions: [],
  isCustomer: false,
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const pathname = usePathname();
  const [authenticatedUser, setAuthenticatedUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Navigation
  const [activeMainTab, setActiveMainTab] = useState<string>('dashboard');
  const [activeAdminTab, setActiveAdminTab] = useState<AdminTab>('overview');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [userDetailsTab, setUserDetailsTab] = useState<UserDetailsTab>('profile');
  const [simulatedRoleId, setSimulatedRoleIdState] = useState<RoleId>(0);
  const [simulationEnabled, setSimulationEnabled] = useState(false);

  const setSimulatedRoleId = useCallback((roleId: RoleId) => {
    setSimulatedRoleIdState(roleId);
    setSimulationEnabled(true);
  }, []);

  // Entities
  const [users, setUsers] = useState<User[]>([ROOT_ADMIN_FALLBACK]);
  const [roles, setRoles] = useState<Role[]>(ROLES_DATA);
  const [permissionMatrix, setPermissionMatrix] = useState<PermissionMatrixState>(INITIAL_PERMISSION_MATRIX);
  const [approvalRules, setApprovalRules] = useState<ApprovalRule[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [systemSettings, setSystemSettings] = useState<SystemSettingsState>(INITIAL_SYSTEM_SETTINGS);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [cheques, setCheques] = useState<Cheque[]>([]);
  const [receipts, setReceipts] = useState<HistoricalReceiptRow[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSavingReceipt, setIsSavingReceipt] = useState<boolean>(false);
  const loadedDataScopeRef = React.useRef<'core' | 'full' | 'partner' | null>(null);

  // Keep each browser tab tied to its own authenticated session. The server
  // still validates the token; this header prevents a shared cookie from
  // making an admin tab inherit a partner tab after a refresh.
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const token = sessionStorage.getItem('asr_token');
      if (!token || requestUrl.origin !== window.location.origin) return originalFetch(input, init);
      const headers = new Headers(input instanceof Request ? input.headers : undefined);
      new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
      headers.set('x-asr-session', token);
      return originalFetch(input, { ...init, headers });
    };
    return () => { window.fetch = originalFetch; };
  }, []);

  const resetSessionData = useCallback(() => {
    // These collections are session-scoped. Never allow records loaded for a
    // previous administrator or customer to remain visible during a new login.
    setUsers([]);
    setRoles([]);
    setApprovalRules([]);
    setAuditLogs([]);
    setSystemSettings(INITIAL_SYSTEM_SETTINGS);
    setCustomers([]);
    setCompanies([]);
    setLoans([]);
    setReceipts([]);
    setApprovalRequests([]);
    setDashboardData(null);
    setIsLoading(true);
    loadedDataScopeRef.current = null;
  }, []);

  useEffect(() => {
    if (pathname === '/login') {
      resetSessionData();
      setAuthenticatedUser(null);
      setSimulationEnabled(false);
      // Protected layouts are not mounted on the login page. Keep authReady
      // false so the next protected route must complete a fresh session check
      // before AppShell can redirect or load application data.
      setAuthReady(false);
      return;
    }

    if (authenticatedUser) {
      setAuthReady(true);
      return;
    }

    // A successful login changes the route before the session lookup below
    // completes. Keep the shell in its loading state during that window so
    // it cannot redirect a valid session back to the login page.
    setAuthReady(false);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 12000);
    let cancelled = false;
    const sessionToken = sessionStorage.getItem('asr_token');
    fetch('/api/auth/me', {
      cache: 'no-store',
      signal: controller.signal,
      headers: sessionToken ? { 'x-asr-session': sessionToken } : undefined,
    })
      .then((response) => (response.ok ? response.json() : { success: false }))
      .then((json) => {
        if (cancelled) return;
        if (json.success) {
          const sessionUser = json.data as User;
          resetSessionData();
          setAuthenticatedUser(sessionUser);
          setSimulatedRoleIdState(sessionUser.primaryRoleId);
          setSimulationEnabled(false);
          if (json.permissionMatrix) setPermissionMatrix(json.permissionMatrix);
          if (json.roles) setRoles(json.roles);
        } else {
          resetSessionData();
          setAuthenticatedUser(null);
        }
        setAuthReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          resetSessionData();
          setAuthenticatedUser(null);
          setAuthReady(true);
        }
      })
      .finally(() => {
      window.clearTimeout(timeoutId);
      });

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, [pathname, authenticatedUser, resetSessionData]);

  const hasModulePermission = useCallback(
    (moduleId: string, action: ModuleAction = 'view') => {
      if (!authenticatedUser) return false;
      if (authenticatedUser.assignedRoleIds.includes(0)) return true;
      return authenticatedUser.assignedRoleIds.some(
        (roleId) => permissionMatrix[moduleId]?.[action]?.[roleId] === true
      );
    },
    [authenticatedUser, permissionMatrix]
  );

  // Toast Helpers (deduplicate identical active alerts and cap visible stack)
  const showToast = useCallback(
    (title: string, description?: string, type: ToastMessage['type'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      setToasts((prev) => {
        const filtered = prev.filter(
          (t) =>
            !(
              t.title === title &&
              (t.description ?? '') === (description ?? '') &&
              t.type === type
            )
        );
        return [...filtered.slice(-2), { id, title, description, type, timestamp: Date.now() }];
      });
    },
    []
  );

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch Receipts for Excel Grid
  const fetchReceipts = useCallback(async (category?: 'ALL' | 'ASR_ONLY' | 'OUTSIDE_ONLY', query?: string) => {
    if (!authenticatedUser || authenticatedUser.isCustomer || !hasModulePermission('historical-sheet')) {
      setReceipts([]);
      return;
    }

    try {
      let url = '/api/receipts';
      const params = new URLSearchParams();
      if (category && category !== 'ALL') params.set('category', category);
      if (query) params.set('q', query);
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;

      const res = await fetch(url, { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setReceipts(json.rows || []);
      }
    } catch (err) {
      console.error('Failed to fetch historical receipts:', err);
    }
  }, [authenticatedUser, hasModulePermission]);

  // Fetch the datasets shared by the active workspace. Administration-only
  // collections are deferred until the administration area is opened.
  const refreshAll = useCallback(async (showLoadingState = false) => {
    if (!authenticatedUser) {
      setIsLoading(false);
      return;
    }

    if (authenticatedUser.partnerCompanyId) {
      setUsers([]);
      setCustomers([]);
      setCompanies([]);
      setLoans([]);
      setCheques([]);
      setReceipts([]);
      setDashboardData(null);
      setIsLoading(true);
      try {
        const requestScoped = (url: string) => fetch(url, { cache: 'no-store' })
          .then((response) => (response.ok ? response.json() : { success: false }))
          .catch(() => ({ success: false }));
        const [companiesRes, customersRes, loansRes] = await Promise.all([
          requestScoped('/api/companies'),
          requestScoped('/api/customers'),
          requestScoped('/api/loans'),
        ]);
        if (companiesRes.success && Array.isArray(companiesRes.data)) setCompanies(companiesRes.data);
        if (customersRes.success && Array.isArray(customersRes.data)) setCustomers(customersRes.data);
        if (loansRes.success && Array.isArray(loansRes.data)) setLoans(loansRes.data);
        loadedDataScopeRef.current = 'partner';
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const isCustomerSession = authenticatedUser.isCustomer || authenticatedUser.primaryRoleId === CUSTOMER_ROLE_ID;
    const isSuperAdminSession = authenticatedUser.assignedRoleIds.includes(0);
    const loadAdminData = isSuperAdminSession && pathname.startsWith('/administration');
    if (showLoadingState || loadedDataScopeRef.current === null) {
      setIsLoading(true);
    }

    const canView = (moduleId: string) =>
      isSuperAdminSession || (isCustomerSession && moduleId === 'admin' ? false : hasModulePermission(moduleId));
    const loadDashboardData = pathname === '/dashboard' && canView('dashboard');
    const requestJson = (url: string, allowed: boolean) =>
      allowed
        ? fetch(url, { cache: 'no-store' }).then((response) => (response.ok ? response.json() : { success: false })).catch(() => ({ success: false }))
        : Promise.resolve({ success: false });

    try {
      const [
        usersRes,
        rolesRes,
        permsRes,
        rulesRes,
        auditRes,
        settingsRes,
        custRes,
        compRes,
        loansRes,
        chequesRes,
        dashRes,
      ] = await Promise.all([
        requestJson('/api/admin/users', loadAdminData),
        requestJson('/api/admin/roles', loadAdminData),
        requestJson('/api/admin/permissions', loadAdminData),
        requestJson('/api/admin/rules', isSuperAdminSession),
        requestJson('/api/admin/audit', loadAdminData),
        requestJson('/api/admin/settings', isSuperAdminSession),
        requestJson('/api/customers', canView('customers')),
        requestJson('/api/companies', canView('companies')),
        requestJson('/api/loans', canView('loans')),
        requestJson('/api/cheques', canView('cheques')),
        requestJson('/api/dashboard', loadDashboardData),
      ]);

      if (usersRes.success && usersRes.data) setUsers(usersRes.data);
      if (rolesRes.success && rolesRes.data) setRoles(rolesRes.data);
      if (permsRes.success && permsRes.data) setPermissionMatrix(permsRes.data);
      if (rulesRes.success && rulesRes.data) setApprovalRules(rulesRes.data);
      if (auditRes.success && auditRes.data) setAuditLogs(auditRes.data);
      if (settingsRes.success && settingsRes.data) setSystemSettings(settingsRes.data);
      if (custRes.success && custRes.data) setCustomers(custRes.data);
      if (compRes.success && compRes.data) setCompanies(compRes.data);
      if (loansRes.success && loansRes.data) setLoans(loansRes.data);
      if (chequesRes && chequesRes.success && chequesRes.data) setCheques(chequesRes.data);
      if (dashRes.success && dashRes.data) setDashboardData(dashRes.data);

      const coreLoadedOk =
        (!canView('customers') || custRes.success) &&
        (!canView('companies') || compRes.success) &&
        (!canView('loans') || loansRes.success);
      if (coreLoadedOk) {
        loadedDataScopeRef.current = loadAdminData ? 'full' : 'core';
      }
    } catch (err) {
      console.error('Data load error:', err);
    } finally {
      setIsLoading(false);
    }
  }, [authenticatedUser, hasModulePermission, pathname]);

  useEffect(() => {
    if (!authReady) {
      return;
    }
    if (!authenticatedUser || pathname === '/login') {
      setIsLoading(false);
      return;
    }
    const needsAdminData = authenticatedUser.assignedRoleIds.includes(0) && pathname.startsWith('/administration');
    const needsDashboardData = pathname === '/dashboard' && hasModulePermission('dashboard');
    const hasRequiredData = authenticatedUser.partnerCompanyId
      ? loadedDataScopeRef.current === 'partner'
      : (loadedDataScopeRef.current === 'full' || (!needsAdminData && loadedDataScopeRef.current === 'core')) &&
        (!needsDashboardData || dashboardData !== null);
    if (!hasRequiredData) {
      refreshAll(true);
    }
  }, [authReady, authenticatedUser, dashboardData, hasModulePermission, pathname, refreshAll]);

  // Current Actor
  const effectiveRoleId = authenticatedUser
    ? simulationEnabled && authenticatedUser.assignedRoleIds.includes(simulatedRoleId)
      ? simulatedRoleId
      : authenticatedUser.primaryRoleId
    : 0;
  const currentActor = authenticatedUser || users[0] || ROOT_ADMIN_FALLBACK;

  const fetchApprovalRequests = useCallback(async (status?: string, changeType?: string, query?: string) => {
    if (!authenticatedUser || !hasModulePermission('requests')) {
      setApprovalRequests([]);
      return;
    }

    try {
      const params = new URLSearchParams();
      if (status && status !== 'ALL') params.set('status', status);
      if (changeType && changeType !== 'ALL') params.set('changeType', changeType);
      if (query) params.set('q', query);
      const res = await fetch(`/api/requests?${params.toString()}`);
      const json = await res.json();
      if (json.success) setApprovalRequests(json.data || []);
    } catch (err) {
      console.error('Failed to fetch approval requests:', err);
    }
  }, [authenticatedUser, hasModulePermission]);

  const createApprovalRequest = async (data: any): Promise<ApprovalRequest | null> => {
    try {
      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (json.success) {
        showToast(
          data.status === 'Auto-Approved' ? 'Request Auto-Approved' : 'Request Submitted',
          data.status === 'Auto-Approved'
            ? `${data.title} was automatically approved per active threshold policy.`
            : `${data.title} submitted to Approvals Queue for authorization.`,
          data.status === 'Auto-Approved' ? 'success' : 'info'
        );
        refreshAll(false);
        return json.data;
      } else {
        showToast('Submission Failed', json.error || 'Failed to create request', 'error');
        return null;
      }
    } catch (err: any) {
      showToast('Error', err.message || 'Network error', 'error');
      return null;
    }
  };

  const approveRequest = async (id: string, notes?: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/requests/${encodeURIComponent(id)}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewerId: currentActor.id,
          reviewerName: currentActor.name,
          reviewerRoleId: currentActor.primaryRoleId,
          notes: notes || 'Approved by reviewer',
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Request Approved', `Request ${id} approved and changes committed to ledger.`, 'success');
        refreshAll(false);
        return true;
      } else {
        showToast('Approval Error', json.error || 'Failed to approve request', 'error');
        return false;
      }
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to approve request', 'error');
      return false;
    }
  };

  const rejectRequest = async (id: string, notes: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/requests/${encodeURIComponent(id)}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reviewerId: currentActor.id,
          reviewerName: currentActor.name,
          reviewerRoleId: currentActor.primaryRoleId,
          notes,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Request Rejected', `Request ${id} was rejected. Reason: ${notes}`, 'warning');
        refreshAll(false);
        return true;
      } else {
        showToast('Rejection Error', json.error || 'Failed to reject request', 'error');
        return false;
      }
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to reject request', 'error');
      return false;
    }
  };

  // ==========================================
  // Loan Creation Engine v2 & Propagation
  // ==========================================
  const createLoan = async (loanData: {
    customerId: string;
    codeNo?: string;
    totalAmount: number;
    disbursedAmount?: number | null;
    interestAmount?: number | null;
    openingBalance?: number;
    openingBalanceType?: 'DEBIT' | 'CREDIT';
    isOpeningBalanceOnly?: boolean;
    startDate: string;
    frequency: RepaymentFrequency;
    splits: { companyId: string; splitPercent: number; splitAmount: number }[];
    installments: {
      dueDate: string;
      amountDue: number;
      paymentThrough?: string | null;
      chqNo?: string | null;
      depositDate?: string | null;
      registerCode?: string;
      borrowerCode?: string;
      companySplits: Record<string, number>;
      remarks?: string;
    }[];
  }): Promise<Loan | null> => {
    try {
      const res = await fetch('/api/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(loanData),
      });
      const json = await res.json();
      if (!json.success) {
        showToast('Loan Creation Failed', json.error || 'Server error', 'error');
        return null;
      }
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The loan will be created after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return null;
      }

      showToast(
        'Loan Created & Propagated',
        `Loan for ₹${loanData.totalAmount.toLocaleString('en-IN')} with ${loanData.installments.length} EMIs saved to ledger.`,
        'success'
      );

      if (json.data) {
        setLoans((prev) => [json.data, ...prev.filter((loan) => loan.id !== json.data.id)]);
      }

      // Re-trigger global propagation across dashboard, customers, companies, loans, receipts
      refreshAll(false);
      return json.data;
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to create loan', 'error');
      return null;
    }
  };

  const updateLoanInstallment = async (
    installmentId: string,
    updates: {
      status?: string;
      recdDate?: string | null;
      followUpDate?: string | null;
      amountDue?: number;
      paidAmount?: number;
      addPaymentAmount?: number;
      payments?: {
        id?: string;
        amount: number;
        recdDate: string;
        paymentThrough?: string | null;
        chqNo?: string | null;
        depositDate?: string | null;
        remarks?: string | null;
      }[];
      dueDate?: string;
      rowType?: 'EMI' | 'PENALTY';
      paymentThrough?: string | null;
      chqNo?: string | null;
      depositDate?: string | null;
      registerCode?: string;
      borrowerCode?: string;
      depName?: string;
      place?: string;
      remarks?: string;
      companySplits?: Record<string, number>;
    }
  ): Promise<Installment | null> => {
    try {
      const res = await fetch('/api/loans/any/installment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installmentId, ...updates }),
      });
      const json = await res.json();
      if (!json.success) {
        showToast('Update Failed', json.error || 'Server error', 'error');
        return null;
      }
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The installment change will be applied after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return null;
      }

      if (json.data) {
        setLoans((prev) =>
          prev.map((l) =>
            l.installments.some((inst) => inst.id === installmentId)
              ? {
                  ...l,
                  installments: l.installments.map((inst) =>
                    inst.id === installmentId ? json.data : inst
                  ),
                }
              : l
          )
        );
      }
      showToast('Installment Updated', 'Repayment schedule and metrics updated.', 'success');
      await refreshAll(false);
      return json.data;
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to update installment', 'error');
      return null;
    }
  };

  const updateFullLoan = async (
    loanId: string,
    data: {
      customerName?: string;
      customerClosingBalance?: number;
      codeNo?: string;
      place?: string;
      status?: string;
      frequency?: string;
      startDate?: string;
      disbursedAmount?: number | null;
      interestAmount?: number | null;
      openingBalance?: number;
      openingBalanceType?: 'DEBIT' | 'CREDIT';
      installments: {
        id?: string;
        seqNo: number;
        rowType?: 'EMI' | 'PENALTY';
        dueDate: string;
        amountDue: number;
        paidAmount?: number;
        payments?: {
          id?: string;
          amount: number;
          recdDate: string;
          paymentThrough?: string | null;
          chqNo?: string | null;
          depositDate?: string | null;
          remarks?: string | null;
        }[];
        status: string;
        recdDate?: string | null;
        followUpDate?: string | null;
        paymentThrough?: string | null;
        chqNo?: string | null;
        depositDate?: string | null;
        registerCode?: string | null;
        borrowerCode?: string | null;
        place?: string | null;
        depName?: string | null;
        remarks?: string | null;
        companySplits: Record<string, number>;
        othersName?: string | null;
      }[];
    }
  ): Promise<Loan | null> => {
    try {
      const res = await fetch(`/api/loans/${encodeURIComponent(loanId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if ((!res.ok || json.error) && !json.accessRequestSubmitted) {
        showToast('Loan Update Failed', json.error || 'Server error', 'error');
        return null;
      }
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The loan change will be applied after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return null;
      }
      const updatedLoan: Loan | null = json.data || (json?.id ? json : null);
      if (updatedLoan?.id) {
        setLoans((prev) => prev.map((l) => (l.id === updatedLoan.id ? updatedLoan : l)));
      }
      showToast('Loan Updated', `Loan ${loanId} and all ${data.installments.length} EMIs successfully updated.`, 'success');
      await refreshAll(false);
      return updatedLoan;
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to update loan', 'error');
      return null;
    }
  };

  const updateLoanOpeningBalance = async (
    id: string,
    openingBalance: number,
    openingBalanceType: 'DEBIT' | 'CREDIT',
  ): Promise<Loan | null> => {
    try {
      const res = await fetch(`/api/loans/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ openingBalance, openingBalanceType }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast('Update Failed', json.error || 'Unable to update loan opening balance.', 'error');
        return null;
      }
      if (json.queued) {
        showToast('Approval Required', json.message || 'The loan change is waiting for approval.', 'info');
        await refreshAll(false);
        return null;
      }
      if (json.data) setLoans((prev) => prev.map((loan) => loan.id === id ? json.data : loan));
      showToast('Opening Balance Updated', 'Loan opening balance and closing balance were recalculated.', 'success');
      return json.data || null;
    } catch (error) {
      showToast('Update Failed', error instanceof Error ? error.message : 'Unable to update loan opening balance.', 'error');
      return null;
    }
  };

  const deleteLoan = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/loans?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The loan will be deleted after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return false;
      }
      if (json.success) {
        showToast('Loan Removed', `Loan ${id} was deleted.`, 'info');
        refreshAll(false);
        return true;
      }
      refreshAll(false);
      return false;
    } catch {
      refreshAll(false);
      return false;
    }
  };

  // ==========================================
  // Historical Excel Grid Mutation
  // ==========================================
  const updateHistoricalReceipt = async (
    installmentId: string,
    updates: Partial<HistoricalReceiptRow>
  ): Promise<boolean> => {
    setIsSavingReceipt(true);
    try {
      const res = await fetch('/api/receipts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ installmentId, ...updates }),
      });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The correction will be applied after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return false;
      }
      if (json.success) {
        // Update local receipts array instantly
        setReceipts((prev) =>
          prev.map((r) => (r.installmentId === installmentId ? { ...r, ...updates } : r))
        );
        // Refresh dashboard and loans in background
        fetch('/api/dashboard', { cache: 'no-store' })
          .then((r) => r.json())
          .then((d) => d.success && setDashboardData(d.data))
          .catch(() => {});
        return true;
      } else {
        showToast('Cell Save Error', json.error || 'Failed to update cell', 'error');
        return false;
      }
    } catch (err: any) {
      showToast('Save Error', err.message || 'Network error', 'error');
      return false;
    } finally {
      setIsSavingReceipt(false);
    }
  };

  // ==========================================
  // Customer Operations
  // ==========================================
  const createCustomer = async (data: Partial<Customer> & { name: string }) => {
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (json.success) {
        if (json.queued) {
          showToast(
            json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
            json.message || 'The customer will be created after an authorized approval.',
            'info',
          );
          refreshAll(false);
          return null;
        }
        showToast('Customer Created', `Borrower ${data.name} added.`, 'success');
        if (json.data) {
          setCustomers((prev) => [json.data, ...prev]);
        }
        refreshAll(false);
        return json.data;
      }
      showToast('Customer Creation Failed', json.error || 'Unable to create the borrower.', 'error');
      return null;
    } catch (error) {
      showToast(
        'Customer Creation Failed',
        error instanceof Error ? error.message : 'Unable to create the borrower.',
        'error',
      );
      return null;
    }
  };

  const createLoanBorrower = async (data: { name: string; place?: string; codeNo?: string }) => {
    try {
      const res = await fetch('/api/loans/borrowers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (json.success && json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'Loan creation access is required to add this borrower.',
          'info',
        );
        return null;
      }
      if (!json.success || !json.data) {
        showToast('Borrower Creation Failed', json.error || 'Unable to create the borrower.', 'error');
        return null;
      }

      showToast('Borrower Created', `Borrower ${data.name} added.`, 'success');
      setCustomers((prev) => [json.data, ...prev.filter((customer) => customer.id !== json.data.id)]);
      return json.data;
    } catch (error) {
      showToast(
        'Borrower Creation Failed',
        error instanceof Error ? error.message : 'Unable to create the borrower.',
        'error',
      );
      return null;
    }
  };

  const updateCustomer = async (id: string, updates: Partial<Customer>) => {
    try {
      const res = await fetch('/api/customers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, updates }),
      });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The customer change will be applied after an authorized approval.',
          'info',
        );
        await refreshAll(false);
        return null;
      }
      if (!res.ok || !json.success || !json.data) {
        showToast('Customer Update Failed', json.error || 'Unable to save customer changes.', 'error');
        await refreshAll(false);
        return null;
      }
      const savedCustomer = json.data as Customer;
      setCustomers((prev) =>
        prev.map((customer) => (customer.id === savedCustomer.id ? { ...customer, ...savedCustomer } : customer))
      );
      showToast('Customer Updated', `Borrower ${savedCustomer.name || updates.name || id} modified.`, 'success');
      await refreshAll(false);
      return savedCustomer;
    } catch (error) {
      showToast(
        'Customer Update Failed',
        error instanceof Error ? error.message : 'Unable to save customer changes.',
        'error',
      );
      await refreshAll(false);
      return null;
    }
  };

  const deleteCustomer = async (id: string) => {
    try {
      const res = await fetch(`/api/customers?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The customer will be deleted after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return false;
      }
      if (json.success) {
        showToast('Customer Removed', 'Borrower deleted.', 'info');
        refreshAll(false);
        return true;
      }
      refreshAll(false);
      return false;
    } catch {
      refreshAll(false);
      return false;
    }
  };

  // ==========================================
  // Cheque Operations
  // ==========================================
  const createCheque = async (data: {
    chequeNumber: string;
    customerId?: string | null;
    customerName: string;
    amount: number;
    depositDate: string;
  }): Promise<Cheque | null> => {
    try {
      const res = await fetch('/api/cheques', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const json = await res.json();
      if (json.success) {
        if (json.queued) {
          showToast(
            json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
            json.message || 'The cheque will be logged after an authorized approval.',
            'info',
          );
          refreshAll(false);
          return null;
        }
        showToast('Cheque Logged', `Cheque #${data.chequeNumber} for ₹${data.amount.toLocaleString('en-IN')} added.`, 'success');
        if (json.data) {
          setCheques((prev) => [json.data, ...prev]);
        }
        refreshAll(false);
        return json.data;
      } else {
        showToast('Failed to Add Cheque', json.error || 'Server error', 'error');
        return null;
      }
    } catch (err: any) {
      showToast('Error', err.message || 'Network error', 'error');
      return null;
    }
  };

  const markChequeDeposited = async (
    id: string,
    depositedAt?: string,
    confirmedAmount?: number,
    followUpDate?: string
  ): Promise<boolean> => {
    try {
      const res = await fetch(`/api/cheques/${encodeURIComponent(id)}/deposit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ depositedAt, confirmedAmount, followUpDate }),
      });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The cheque deposit will be applied after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return false;
      }
      if (json.success) {
        const isPartialResult = json.data?.status === 'Pending';
        showToast(
          isPartialResult ? 'Partial Payment Recorded' : 'Cheque Deposited & Loan Updated',
          isPartialResult
            ? 'Partial payment saved with follow-up date in the loan schedule.'
            : 'Cheque cleared and recorded in the loan schedule.',
          'success'
        );
        setCheques((prev) =>
          prev.map((c) => (c.id.toLowerCase() === id.toLowerCase() ? (json.data || c) : c))
        );
        await refreshAll(false);
        return true;
      } else {
        showToast('Action Failed', json.error || 'Could not update cheque', 'error');
        return false;
      }
    } catch (err: any) {
      showToast('Error', err.message || 'Network error', 'error');
      return false;
    }
  };

  const updateChequeDetails = async (
    id: string,
    updates: { chequeNumber?: string; depositDate?: string }
  ): Promise<Cheque | null> => {
    try {
      const res = await fetch(`/api/cheques/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The cheque update will be applied after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return null;
      }
      if (json.success && json.data) {
        showToast('Cheque Updated & Synced', 'Cheque number and date saved to Loan & Cheques.', 'success');
        setCheques((prev) =>
          prev.map((c) => (c.id.toLowerCase() === id.toLowerCase() ? json.data : c))
        );
        await refreshAll(false);
        return json.data;
      }
      showToast('Update Failed', json.error || 'Could not update cheque details', 'error');
      return null;
    } catch (err: any) {
      showToast('Error', err.message || 'Network error', 'error');
      return null;
    }
  };

  const deleteCheque = async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/cheques/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The cheque will be deleted after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return false;
      }
      if (json.success) {
        showToast('Cheque Removed', 'Cheque details detached from pending loan EMI.', 'info');
        await refreshAll(false);
        return true;
      }
      showToast('Action Blocked', json.error || 'Could not remove cheque details', 'warning');
      refreshAll(false);
      return false;
    } catch {
      refreshAll(false);
      return false;
    }
  };

  // ==========================================
  // Company Operations
  // ==========================================
  const createCompany = async (data: Partial<Company> & {
    name: string;
    shortCode: string;
    isOutsideParty?: boolean;
    openingBalance?: number;
    openingBalanceType?: 'DEBIT' | 'CREDIT';
  }) => {
    try {
      const res = await fetch('/api/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      const rawText = await res.text();
      let json: {
        success?: boolean;
        queued?: boolean;
        accessRequestSubmitted?: boolean;
        message?: string;
        error?: string;
        data?: Company;
      } | null = null;
      if (rawText.trim()) {
        try {
          json = JSON.parse(rawText);
        } catch {
          json = null;
        }
      }
      if (!res.ok || !json?.success) {
        showToast('Company Creation Failed', json?.error || `Unable to add company (HTTP ${res.status}).`, 'error');
        return null;
      }
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The company will be created after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return null;
      }
      showToast('Company Added', `Funding entity ${data.shortCode} added.`, 'success');
      if (json.data) {
        setCompanies((prev) => [...prev, json.data!]);
      }
      refreshAll(false);
      return json.data || null;
    } catch {
      return null;
    }
  };

  const deleteCompany = async (id: string) => {
    try {
      const res = await fetch(`/api/companies?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.queued) {
        showToast(
          json.accessRequestSubmitted ? 'Access Request Submitted' : 'Approval Request Submitted',
          json.message || 'The company will be deleted after an authorized approval.',
          'info',
        );
        refreshAll(false);
        return false;
      }
      if (json.success) {
        showToast('Company Removed', 'Funding entity deleted.', 'info');
        refreshAll(false);
        return true;
      }
      refreshAll(false);
      return false;
    } catch {
      refreshAll(false);
      return false;
    }
  };

  const updateCompany = async (
    id: string,
    updates: Partial<Company>,
  ): Promise<Company | null> => {
    try {
      let res = await fetch('/api/companies', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, updates }),
      });
      let rawText = await res.text();
      if (res.status === 405 || !rawText.trim()) {
        res = await fetch('/api/companies', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, updates }),
        });
        rawText = await res.text();
      }
      let json: {
        success?: boolean;
        queued?: boolean;
        message?: string;
        error?: string;
        data?: Company;
      } | null = null;
      if (rawText.trim()) {
        try {
          json = JSON.parse(rawText);
        } catch {
          json = null;
        }
      }
      if (!res.ok || !json?.success) {
        const fallbackError = `Unable to update company details (HTTP ${res.status}).`;
        showToast('Update Failed', json?.error || fallbackError, 'error');
        return null;
      }
      if (json.queued) {
        showToast('Approval Required', json.message || 'The company update is waiting for approval.', 'info');
        await refreshAll(false);
        return null;
      }
      if (json.data) {
        setCompanies((prev) => prev.map((company) => (company.id === id ? json.data! : company)));
      }
      showToast('Company Updated', 'Company details and banking records saved.', 'success');
      return json.data || null;
    } catch (error) {
      showToast(
        'Update Failed',
        error instanceof Error ? error.message : 'Unable to update company details.',
        'error'
      );
      return null;
    }
  };

  const updateCompanyOpeningBalance = async (
    id: string,
    openingBalance: number,
    openingBalanceType: 'DEBIT' | 'CREDIT',
  ): Promise<Company | null> => {
    try {
      const res = await fetch('/api/companies', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, openingBalance, openingBalanceType }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast('Update Failed', json.error || 'Unable to update company opening balance.', 'error');
        return null;
      }
      if (json.queued) {
        showToast('Approval Required', json.message || 'The company change is waiting for approval.', 'info');
        await refreshAll(false);
        return null;
      }
      if (json.data) setCompanies((prev) => prev.map((company) => company.id === id ? json.data : company));
      showToast('Opening Balance Updated', 'Company opening balance was saved.', 'success');
      return json.data || null;
    } catch (error) {
      showToast('Update Failed', error instanceof Error ? error.message : 'Unable to update company opening balance.', 'error');
      return null;
    }
  };

  // ==========================================
  // Administration Operations
  // ==========================================
  const updateUserRoles = async (userId: string, roleIds: RoleId[], primaryRoleId: RoleId): Promise<boolean> => {
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, assignedRoleIds: roleIds, primaryRoleId } : u))
    );
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: userId, assignedRoleIds: roleIds, primaryRoleId }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Roles Updated', `User roles updated successfully.`, 'success');
        refreshAll(false);
        return true;
      }
      showToast('Access update failed', json.error || 'The role assignment could not be saved.', 'error');
      return false;
    } catch {
      showToast('Access update failed', 'The server could not save the role assignment.', 'error');
      return false;
    }
  };

  const updateUserProfile = async (userId: string, data: Partial<User>) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, ...data } : u)));
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: userId, ...data }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Profile Updated', 'User saved.', 'success');
        await refreshAll();
      } else {
        showToast('Profile update failed', json.error || 'The account could not be saved.', 'error');
      }
    } catch {
      showToast('Profile update failed', 'The server could not save the account.', 'error');
    }
  };

  const createUser = async (userData: Omit<User, 'id' | 'createdAt' | 'lastLogin' | 'sessions'>) => {
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(userData),
      });
      const json = await res.json();
      if (json.success) {
        showToast('User Created', `User ${userData.name} created.`, 'success');
        if (json.data) {
          setUsers((prev) => [...prev, json.data]);
        }
        refreshAll(false);
        return json.data;
      }
      showToast('User creation failed', json.error || 'The account could not be created.', 'error');
      return null;
    } catch {
      showToast('User creation failed', 'The server could not create the account.', 'error');
      return null;
    }
  };

  const toggleUserStatus = async (userId: string, status: UserStatus, reason?: string) => {
    setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, status } : u)));
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: userId, status, suspendReason: reason }),
      });
      const json = await res.json();
      if (!json.success) {
        showToast('Status update failed', json.error || 'The account status could not be changed.', 'error');
        return;
      }
      showToast('Status Updated', `User status changed to ${status}.`, 'info');
      await refreshAll();
    } catch {
      showToast('Status update failed', 'The server could not change the account status.', 'error');
    }
  };

  const deleteUser = async (userId: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== userId));
    try {
      const res = await fetch(`/api/admin/users?id=${userId}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showToast('User Deleted', 'Account removed.', 'info');
        refreshAll(false);
      } else {
        showToast('Action Blocked', json.error, 'error');
        refreshAll(false);
      }
    } catch {
      showToast('Delete failed', 'The server could not remove this account.', 'error');
    }
  };

  const resetUserPassword = async (userId: string) => {
    const newPass = `ASR@${Math.floor(1000 + Math.random() * 9000)}`;
    await updateUserProfile(userId, { tempPassword: newPass });
    showToast('Password Reset', `Temporary password generated: ${newPass}`, 'info');
  };

  const forceLogoutSession = async (userId: string, sessionId: string) => {
    const u = users.find((x) => x.id === userId);
    if (!u) return;
    const sessions = (u.sessions || []).filter((s) => s.id !== sessionId);
    await updateUserProfile(userId, { sessions });
    showToast('Session Terminated', 'Session disconnected.', 'info');
  };

  const toggleTwoFactor = async (userId: string) => {
    const u = users.find((x) => x.id === userId);
    if (!u) return;
    const nextVal = !u.twoFactorEnabled;
    setUsers((prev) => prev.map((x) => (x.id === userId ? { ...x, twoFactorEnabled: nextVal } : x)));
    showToast('2FA Setting', `Two-Factor ${nextVal ? 'Enabled' : 'Disabled'}.`, 'success');
    try {
      await fetch('/api/admin/users', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: userId, twoFactorEnabled: nextVal }),
      });
      refreshAll(false);
    } catch {
      refreshAll(false);
    }
  };

  const updatePermissionMatrix = async (newMatrix: PermissionMatrixState) => {
    setPermissionMatrix(newMatrix);
    try {
      const res = await fetch('/api/admin/permissions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newMatrix),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Permissions Saved', 'Access matrix updated.', 'success');
        refreshAll(false);
      } else {
        showToast('Permission save failed', json.error || 'The database did not accept the access changes.', 'error');
        refreshAll(false);
      }
    } catch {
      showToast('Permission save failed', 'The access changes could not be saved. Try again.', 'error');
      refreshAll(false);
    }
  };

  const updateRole = async (roleId: number, data: Partial<Role>): Promise<boolean> => {
    setRoles((prev) => prev.map((r) => (r.id === roleId ? { ...r, ...data } : r)));
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: roleId, ...data }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Role Configured', 'Role settings updated.', 'success');
        refreshAll(false);
        return true;
      }
      refreshAll(false);
      return false;
    } catch {
      refreshAll(false);
      return false;
    }
  };

  const createRole = async (roleData: Partial<Role>): Promise<Role | null> => {
    try {
      const res = await fetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(roleData),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Custom Role Created', `Role ${roleData.name} active.`, 'success');
        if (json.data) {
          setRoles((prev) => [...prev, json.data]);
        }
        refreshAll(false);
        return json.data;
      }
      return null;
    } catch {
      return null;
    }
  };

  const deleteRole = async (roleId: number): Promise<boolean> => {
    try {
      const res = await fetch(`/api/admin/roles?id=${roleId}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        setRoles((prev) => prev.filter((role) => role.id !== roleId));
        showToast('Role deleted', 'The unused custom role was removed.', 'info');
        return true;
      }
      showToast('Role not deleted', json.error || 'The role is still assigned to users.', 'warning');
      return false;
    } catch {
      return false;
    }
  };

  const addApprovalRule = async (rule: Omit<ApprovalRule, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      const res = await fetch('/api/admin/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rule),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Rule Created', 'Approval governance rule active.', 'success');
        refreshAll(false);
      }
    } catch {}
  };

  const updateApprovalRule = async (id: string, updates: Partial<ApprovalRule>) => {
    try {
      const res = await fetch('/api/admin/rules', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...updates }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Rule Updated', 'Approval rule saved.', 'success');
        refreshAll(false);
      }
    } catch {}
  };

  const deleteApprovalRule = async (id: string) => {
    try {
      const res = await fetch(`/api/admin/rules?id=${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showToast('Rule Removed', 'Approval rule deleted.', 'info');
        refreshAll(false);
      }
    } catch {}
  };

  const updateCompanyProfile = async (profile: CompanyProfile) => {
    setSystemSettings((prev) => ({ ...prev, companyProfile: profile }));
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyProfile: profile }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Company Profile Saved', 'Organization details updated successfully.', 'success');
        refreshAll(false);
      }
    } catch {}
  };

  const updateShareholders = async (shareholders: ShareholderCompany[]): Promise<boolean> => {
    setSystemSettings((prev) => ({ ...prev, shareholders }));
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shareholders }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Shareholders Updated', 'Equity distribution saved.', 'success');
        refreshAll(false);
        return true;
      }
      showToast('Validation Error', json.error, 'error');
      refreshAll(false);
      return false;
    } catch {
      refreshAll(false);
      return false;
    }
  };

  const updateSecurityPolicy = async (policy: SecurityPolicy) => {
    setSystemSettings((prev) => ({ ...prev, securityPolicy: policy }));
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ securityPolicy: policy }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Security Policy Updated', 'Governance parameters saved.', 'success');
        refreshAll(false);
      }
    } catch {}
  };

  const updateFeatureToggles = async (toggles: SystemSettingsState['featureToggles']) => {
    setSystemSettings((prev) => ({ ...prev, featureToggles: toggles }));
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ featureToggles: toggles }),
      });
      const json = await res.json();
      if (json.success) {
        showToast('Feature Flags Updated', 'Module toggles saved.', 'success');
        refreshAll(false);
      }
    } catch {}
  };

  const triggerBackupNow = async () => {
    try {
      const res = await fetch('/api/admin/backup', { method: 'POST' });
      const json = await res.json();
      if (json.success) {
        showToast('Cloud Snapshot Created', `System backup snapshot completed at ${json.timestamp}`, 'success');
        refreshAll(false);
      }
    } catch {}
  };

  const contextValue: AppContextType = React.useMemo(
    () => ({
      activeMainTab,
      setActiveMainTab,
      activeAdminTab,
      setActiveAdminTab,
      selectedUserId,
      setSelectedUserId,
      selectedCustomerId,
      setSelectedCustomerId,
      selectedCompanyId,
      setSelectedCompanyId,
      selectedLoanId,
      setSelectedLoanId,
      userDetailsTab,
      setUserDetailsTab,
      simulatedRoleId: effectiveRoleId,
      setSimulatedRoleId,
      currentActor,
      hasModulePermission,
      authReady,
      isAuthenticated: Boolean(authenticatedUser),

      users,
      roles,
      permissionMatrix,
      approvalRules,
      auditLogs,
      systemSettings,
      customers,
      companies,
      loans,
      cheques,
      receipts,
      approvalRequests,
      dashboardData,
      toasts,
      isLoading,
      isSavingReceipt,

      refreshAll,
      fetchReceipts,
      fetchApprovalRequests,
      showToast,
      removeToast,

      createApprovalRequest,
      approveRequest,
      rejectRequest,

      updateUserRoles,
      updateUserProfile,
      createUser,
      toggleUserStatus,
      deleteUser,
      resetUserPassword,
      forceLogoutSession,
      toggleTwoFactor,
      updatePermissionMatrix,
      updateRole,
      createRole,
      deleteRole,
      addApprovalRule,
      updateApprovalRule,
      deleteApprovalRule,
      updateCompanyProfile,
      updateShareholders,
      updateSecurityPolicy,
      updateFeatureToggles,
      triggerBackupNow,

      createCustomer,
      createLoanBorrower,
      updateCustomer,
      deleteCustomer,

      createCheque,
      markChequeDeposited,
      updateChequeDetails,
      deleteCheque,

      createCompany,
      updateCompany,
      updateCompanyOpeningBalance,
      deleteCompany,

      createLoan,
      updateLoanOpeningBalance,
      updateLoanInstallment,
      updateFullLoan,
      deleteLoan,
      updateHistoricalReceipt,
    }),
    [
      activeMainTab,
      activeAdminTab,
      selectedUserId,
      selectedCustomerId,
      selectedCompanyId,
      selectedLoanId,
      userDetailsTab,
      effectiveRoleId,
      currentActor,
      hasModulePermission,
      authReady,
      authenticatedUser,
      users,
      roles,
      permissionMatrix,
      approvalRules,
      auditLogs,
      systemSettings,
      customers,
      companies,
      loans,
      cheques,
      receipts,
      approvalRequests,
      dashboardData,
      toasts,
      isLoading,
      isSavingReceipt,
      refreshAll,
      fetchReceipts,
      fetchApprovalRequests,
      showToast,
      removeToast,
    ]
  );

  return (
    <AppContext.Provider value={contextValue}>
      {children}
    </AppContext.Provider>
  );
};

export const useApp = (): AppContextType => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
