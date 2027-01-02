// Role identifiers are database records. Keep the well-known role constants
// typed as numbers, but allow custom roles to use the IDs assigned by the DB.
export type RoleId = number;

export const CUSTOMER_ROLE_ID: RoleId = 6;

export interface Role {
  id: RoleId;
  name: string;
  code: string;
  description: string;
  colorName: 'violet' | 'rose' | 'emerald' | 'blue' | 'amber' | 'slate' | 'ink';
  bgClass: string;
  textClass: string;
  borderClass: string;
  hexColor: string;
  isSystemProtected: boolean;
  userCount: number;
  hierarchyLevel: number; // 0 = highest, 6 = lowest
}

export type UserStatus = 'Active' | 'Inactive' | 'Pending' | 'Suspended';

export interface UserSession {
  id: string;
  device: string;
  browser: string;
  ipAddress: string;
  location: string;
  lastActive: string;
  isCurrent: boolean;
}

export interface User {
  id: string; // e.g., "USR-1001"
  name: string;
  username?: string; // Login username for non-admin users
  email: string;
  phone?: string;
  tempPassword?: string;
  loginMethod?: 'email' | 'username';
  avatar?: string;
  initials: string;
  assignedRoleIds: RoleId[];
  primaryRoleId: RoleId;
  status: UserStatus;
  department: string;
  designation: string;
  joinedDate: string;
  createdAt: string;
  lastLogin: string;
  address?: string;
  emergencyContact?: string;
  twoFactorEnabled: boolean;
  suspendReason?: string;
  sessions: UserSession[];
  isCustomer: boolean;
  customerId?: string;
  partnerCompanyId?: string;
}

export type AuditActor = Pick<User, 'id' | 'name' | 'primaryRoleId'> & {
  email?: User['email'];
};

export type ModuleAction = 'view' | 'create' | 'edit' | 'delete' | 'approve' | 'export';

export interface ModulePermissionConfig {
  id: string;
  name: string;
  category: 'Core' | 'Finance' | 'Operations' | 'System';
  description: string;
  actions: ModuleAction[];
}

export type PermissionMatrixState = {
  [moduleId: string]: {
    [action in ModuleAction]?: {
      [roleId in RoleId]?: boolean;
    };
  };
};

export type ChangeType =
  | 'Loan Creation'
  | 'Spreadsheet Import'
  | 'Loan Update'
  | 'Loan Deletion'
  | 'Loan Split'
  | 'Loan Merge'
  | 'Collection Correction'
  | 'Cheque Creation'
  | 'Cheque Deposit'
  | 'Cheque Deletion'
  | 'Company Creation'
  | 'Company Update'
  | 'Company Deletion'
  | 'Customer Creation'
  | 'Customer Deletion'
  | 'Expense Edit'
  | 'Salary Change'
  | 'Customer Update'
  | 'Role Change'
  | 'Historical Correction';

export interface ApprovalRule {
  id: string; // e.g. "RULE-101"
  changeType: ChangeType;
  description: string;
  whoCanRaise: RoleId[];
  whoMustApprove: RoleId;
  amountThreshold: number;
  autoApproveBelow: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ApprovalRequestStatus = 'Pending' | 'Approved' | 'Rejected' | 'Auto-Approved';

export type AccessRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export interface AccessRequest {
  id: string;
  userId: string;
  userName: string;
  roleId: RoleId;
  moduleId: string;
  action: ModuleAction;
  reason: string;
  pendingPayload?: string;
  status: AccessRequestStatus;
  reviewerId?: string;
  reviewerName?: string;
  reviewerNotes?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type EntityType = 'loan' | 'customer' | 'company' | 'cheque' | 'historical_receipt' | 'user';

export interface ApprovalRequest {
  id: string; // e.g. "REQ-2026-1001"
  ruleId?: string; // e.g. "RULE-101"
  changeType: ChangeType;
  title: string;
  description?: string;
  entityType: EntityType;
  entityId: string;
  requesterId: string;
  requesterName: string;
  requesterEmail?: string;
  requesterRoleId: RoleId;
  approverRoleId: RoleId;
  amount: number;
  status: ApprovalRequestStatus;
  beforePayload?: string; // JSON string of old state
  proposedPayload: string; // JSON string of proposed state
  reviewerId?: string;
  reviewerName?: string;
  reviewerNotes?: string;
  createdAt: string;
  resolvedAt?: string;
}

export type AuditActionType =
  | 'Created User'
  | 'Updated User'
  | 'Assigned Role'
  | 'Updated Access'
  | 'Edited Permission'
  | 'Approved Request'
  | 'Created Request'
  | 'Rejected Request'
  | 'Login'
  | 'Suspended User'
  | 'Activated User'
  | 'Deleted User'
  | 'Reset Password'
  | 'Changed Password'
  | 'Updated Settings'
  | 'Updated Balance Sheet'
  | 'Created Journal Voucher'
  | 'Updated Journal Voucher'
  | 'Deleted Journal Voucher'
  | 'Triggered Backup'
  | 'Modified Shareholder Split'
  | 'Updated Approval Rule'
  | 'Created Loan'
  | 'Updated Loan'
  | 'Updated Installment'
  | 'Imported July Dataset'
  | 'Edited Sheet Row'
  | 'Merged Loans'
  | 'Split Loan'
  | 'Spreadsheet Import Committed'
  | 'Logged Cheque'
  | 'Deposited Cheque'
  | 'Deleted Cheque'
  | 'Updated Company'
  | 'Created Manual Receipt'
  | 'Updated Manual Receipt'
  | 'Deleted Manual Receipt';

export interface AuditLogEntry {
  id: string; // e.g. "AUD-9402"
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRoleId: RoleId;
  action: AuditActionType;
  target: string;
  /** The application page/resource affected by this event. Stored with the event so historical activity remains readable. */
  pageId?: string;
  pageName?: string;
  entityType?: string;
  entityId?: string;
  relatedUserId?: string;
  requestId?: string;
  beforeVal?: string;
  afterVal?: string;
  ipAddress: string;
  device: string;
  isSensitive: boolean;
}

export interface ShareholderCompany {
  id: string;
  name: string;
  registrationNumber?: string;
  percentage: number;
  contactPerson?: string;
  email?: string;
  phone?: string;
  isPrimary?: boolean;
  directorName?: string;
}

export interface CompanyProfile {
  companyName: string;
  legalEntityName: string;
  logoUrl: string;
  gstin: string;
  cin: string;
  pan: string;
  registeredAddress: string;
  baseCurrency: string;
  currencySymbol: string;
  financialYearStart: string;
  supportEmail: string;
  supportPhone?: string;
  tradeName?: string;
  website?: string;
}

export interface SecurityPolicy {
  minPasswordLength: number;
  requireSpecialChar: boolean;
  requireNumber: boolean;
  requireUppercase: boolean;
  sessionTimeoutMinutes: number;
  enforce2FA: boolean;
  ipAllowlist: string[];
  maxLoginAttempts: number;
  maxFailedLogins?: number;
  enforce2FAForRoles?: number[];
  ipWhitelist?: string;
  passwordMinLength?: number;
}

export interface SystemSettingsState {
  companyProfile: CompanyProfile;
  shareholders: ShareholderCompany[];
  securityPolicy: SecurityPolicy;
  featureToggles: {
    customerSelfServicePortal: boolean;
    smsNotifications: boolean;
    autoApproveSmallExpenses: boolean;
    twoFactorEnforcement: boolean;
    darkModePreview: boolean;
    multiBranchSupport: boolean;
    strictIpWhitelist: boolean;
    emailNotifications?: boolean;
    smsGateway?: boolean;
    autoDailyBackups?: boolean;
    strictAuditMode?: boolean;
  };
  lastBackupTimestamp: string;
  backupStatus: 'Idle' | 'InProgress' | 'Completed' | 'Failed';
}

export type AdminTab =
  | 'overview'
  | 'users'
  | 'roles'
  | 'permissions'
  | 'access-requests'
  | 'audit'
  | 'settings';

export type UserDetailsTab =
  | 'profile'
  | 'roles'
  | 'permissions'
  | 'activity'
  | 'security';

// ==========================================
// ASR Normalized Business Domain Models
// ==========================================

// 1. Customer = The Borrower (party in CLIENT NAME)
export interface Customer {
  id: string; // e.g. "CUST-1001"
  name: string; // Client / Borrower name (e.g. "ABI ASSOCIATES")
  place: string; // City / Branch (e.g. "CHENNAI", "CBE")
  codeNo?: string; // Optional code number (e.g. "101", "CUST-1001")
  phoneCountryCode?: string;
  phone?: string;
  address?: string;
  aadhaarNumber?: string;
  panNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  ifscCode?: string;
  micrCode?: string;
  upiId?: string;
  notes?: string;
  closingBalance?: number;
  createdAt: string;
  totalBorrowed?: number; // Cumulative ₹ borrowed across all loans
  totalRepaid?: number; // Total ₹ successfully repaid
  outstandingAmount?: number; // Total remaining ₹
  activeLoansCount?: number;
  status?: 'Active' | 'Overdue' | 'Closed' | 'Pending';
}

// 1b. Cheques = Dynamic Loan EMI Cheque Instruments & Bank Presentation Register
export type ChequeStatus = 'Pending' | 'Deposited';

export interface Cheque {
  id: string; // Linked installment ID (or legacy CHQ ID)
  chequeNumber: string; // Cheque leaf number (e.g. "000194", "482019")
  customerId?: string | null; // Reference to Customer
  customerName: string; // Customer / Drawee Name
  customerCodeNo?: string | null;
  customerPlace?: string | null;
  loanId?: string | null; // Linked Loan ID
  loanCodeNo?: string | null; // Linked Loan Code (e.g. "TN-193")
  loanTotalAmount?: number | null; // Parent Loan scheduled total
  installmentId?: string | null; // Linked Installment ID
  seqNo?: number | null; // Installment sequence number
  dueDate?: string | null; // Scheduled EMI due date
  emiAmount?: number | null; // Total EMI scheduled amount
  paidAmount?: number | null; // Already collected on this EMI
  remainingAmount?: number | null; // Remaining balance due on this EMI
  installmentStatus?: string | null; // Underlying EMI status
  loanSplits?: {
    id?: string;
    companyId?: string;
    companyCode: string;
    companyName?: string;
    splitPercent: number;
    splitAmount: number;
    isOutsideParty?: boolean;
  }[];
  companySplits?: Record<string, number>;
  amount: number; // Cheque / Collectible Amount (₹)
  depositDate: string; // Expected Date to Deposit ("YYYY-MM-DD")
  followUpDate?: string | null; // Follow-up date when partially paid ("YYYY-MM-DD")
  status: ChequeStatus; // 'Pending' | 'Deposited'
  depositedAt?: string | null; // Actual Timestamp/Date when deposited
  createdBy?: ChequeActor | null;
  depositedBy?: ChequeActor | null;
  createdAt: string; // Timestamp when logged
}

export interface ChequeActor {
  id: string;
  name: string;
  email: string;
}

// 2. Company = Funding Entity (ASR own or Outside-party)
export interface CompanyBankAccount {
  id: string;
  label?: string; // e.g. "Primary Collection A/c", "Branch 2 Current A/c"
  bankAccountName?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  ifscCode?: string;
  micrCode?: string;
  upiId?: string;
}

export interface Company {
  id: string; // e.g. "COMP-PASS", "COMP-CS"
  name: string; // Full Company Name
  shortCode: string; // Short ticker code (PASS, ALA, IG, GS, MARS, TG, FIN, MM, CS, MC, TA (SS), TATVA, etc.)
  isOutsideParty: boolean; // false = ASR GROUP Own, true = Outside-Party
  isActive?: boolean; // true = active for new loans, false = legacy/hidden
  openingBalance?: number; // Optional opening ledger balance entered at company setup
  openingBalanceType?: 'DEBIT' | 'CREDIT';
  gstNumber?: string;
  ownerName?: string;
  phoneCountryCode?: string;
  phone?: string;
  address?: string;
  aadhaarNumber?: string;
  panNumber?: string;
  bankAccountName?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNumber?: string;
  ifscCode?: string;
  micrCode?: string;
  upiId?: string;
  extraBankAccounts?: CompanyBankAccount[];
  notes?: string;
  totalFunded?: number; // Total ₹ capital provided across all loans
  totalCollected?: number; // Total ₹ collected back
  outstandingAmount?: number; // Total principal/interest still due to this company
  activeLoansCount?: number;
  createdAt: string;
}

export interface PartnerPortalTransaction {
  date: string;
  dueDate?: string;
  receivedDate?: string;
  category: 'Capital allocated' | 'Scheduled return';
  expectedAmount: number;
  receivedAmount: number;
  status: string;
}

export interface PartnerPortalMonth {
  month: string;
  capitalAllocated: number;
  scheduledReturn: number;
  receivedReturn: number;
}

export interface PartnerPortalData {
  company: { name: string; shortCode: string };
  openingBalance: number;
  totalFunded: number;
  capitalDeployed: number;
  totalScheduledReturn: number;
  totalReceivedReturn: number;
  remainingScheduledReturn: number;
  cashInHand: number;
  capitalSharePercent: number;
  recoveryPercent: number;
  projectedProfitLoss: number;
  projectedProfitLossPercent: number;
  transactions: PartnerPortalTransaction[];
  monthly: PartnerPortalMonth[];
}

// 3. Loan Overall Contribution Ratio
export interface LoanCompanySplit {
  id: string;
  loanId: string;
  companyId: string;
  companyCode: string;
  companyName: string;
  isOutsideParty?: boolean;
  splitPercent: number; // e.g. 50%
  splitAmount: number; // e.g. ₹5,00,000
  principalAmount?: number; // Company share of net principal disbursed
  interestAmount?: number; // Company share of upfront interest earned
}

// 4. Per-Installment Per-Company Share
export interface InstallmentCompanySplit {
  id?: string;
  installmentId?: string;
  companyId: string;
  companyCode: string;
  amount: number; // e.g. ₹1,00,000
}

export type LoanStatus = 'Active' | 'Closed' | 'Overdue' | 'Pending';
export type AppStatus = 'Pending' | 'Partial' | 'Cleared' | 'NEFT' | 'RTGS' | 'Cash';
export type RepaymentFrequency = 'Monthly' | 'Weekly' | 'Bi-Weekly' | 'Custom';

export type CollectionStatus =
  | AppStatus
  | 'PASS'
  | 'CLS'
  | 'CS'
  | 'PAID'
  | 'Paid'
  | 'RET'
  | 'RET NEFT'
  | 'RET PASS'
  | 'Active'
  | 'Closed'
  | 'Overdue'
  | 'Rescheduled';

// 4b. Individual Receipt / Part-Payment Tranche on an Installment
export interface InstallmentPayment {
  id: string;
  installmentId: string;
  loanId: string;
  amount: number;
  recdDate: string;
  paymentThrough?: string | null;
  chqNo?: string | null;
  depositDate?: string | null;
  remarks?: string | null;
  createdAt: string;
}

export type InstallmentRowType = 'EMI' | 'PENALTY';

// 5. Installment (Individual scheduled EMI or Penalty row)
export interface Installment {
  id: string; // e.g. "INST-1001"
  loanId: string;
  seqNo: number; // 1, 2, 3...
  rowType?: InstallmentRowType; // 'EMI' | 'PENALTY'
  dueDate: string; // ISO "YYYY-MM-DD" or formatted date
  amountDue: number; // Total amount customer owes for this installment
  paidAmount?: number; // Partial or full amount collected so far on this installment
  payments?: InstallmentPayment[]; // Individual receipt entries (auto-logged on partial/full receipts)
  status: CollectionStatus; // Allowed: Pending, Partial, Cleared, NEFT, RTGS, Cash
  recdDate?: string | null; // Date payment was actually received
  followUpDate?: string | null; // Next follow-up promise date when partially paid
  paymentThrough?: string; // Database-managed payment method
  chqNo?: string; // Legacy cheque number / payment reference
  depositDate?: string | null;
  registerCode?: string;
  borrowerCode?: string;
  place?: string; // Place (e.g. "CHENNAI", "CBE")
  depName?: string; // Deposit account company name
  bank?: string; // Bank account / name
  remarks?: string;
  companySplits: Record<string, number>; // companyCode -> amount (e.g. { "PASS": 100000, "ALA": 100000 })
  createdAt: string;
  isMismatch?: boolean;
  mismatchDiff?: number;
}

export interface DropdownOption {
  id: string;
  optionType: string;
  value: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

// 6. Loan (Client-level Aggregated Entity)
export interface Loan {
  id: string; // e.g. "LN20260001"
  customerId: string;
  customerName: string;
  customerClosingBalance?: number;
  place?: string;
  codeNo?: string; // Reference/display code (e.g. "TN0019") - NOT a unique key
  totalAmount: number; // Sum of all installment amounts (Total repayable account)
  disbursedAmount?: number | null; // Net principal amount paid / given to customer (e.g. ₹90,000)
  interestAmount?: number | null; // Upfront interest amount earned by ASR (e.g. ₹10,000)
  openingBalance?: number; // Optional opening ledger balance entered when creating the loan
  openingBalanceType?: 'DEBIT' | 'CREDIT';
  isOpeningBalanceOnly?: boolean; // Existing offline account migrated without new-loan interest
  startDate: string;
  installmentCount: number; // e.g. 2, 4, 12
  frequency: RepaymentFrequency;
  status: AppStatus | 'Active' | 'On Track' | 'Overdue' | 'Closed' | 'Draft';
  createdAt: string;
  splits: LoanCompanySplit[]; // Company contribution percentages & amounts
  installments: Installment[]; // List of all EMIs for this loan
  nextDueDate?: string;
  totalCollected?: number;
  totalOutstanding?: number;
}

// 7. Historical July 2026 Receipt Row (for Excel Grid & Import)
export interface HistoricalReceiptRow {
  sNo: number;
  date: string; // "YYYY-MM-DD"
  codeNo: string;
  place: string;
  clientName: string;
  depName: string;
  chqNo: string;
  amount: number;
  status: CollectionStatus;
  recdDate?: string | null;
  pass?: number;
  kars?: number;
  infin?: number;
  ine?: number;
  ins?: number;
  ig?: number;
  mars?: number;
  mm?: number;
  tg?: number;
  gs?: number;
  ala?: number;
  fin?: number;
  cs?: number;
  mc?: number;
  tatva?: number;
  bhavna?: number;
  taSS?: number;
  remarks?: string;
  loanId?: string;
  installmentId?: string;
  isMismatch?: boolean;
  mismatchDiff?: number;
}

export type ManualReceiptPaymentMode =
  | 'UPI'
  | 'NEFT'
  | 'RTGS'
  | 'CHEQUE'
  | 'CASH'
  | 'IMPS'
  | 'CARD'
  | 'OTHER';

export type ManualReceiptDebitCredit = 'DEBIT' | 'CREDIT';

export interface ManualReceipt {
  id: string;
  receiptNumber: string;
  loanId?: string | null;
  accountNumber: string;
  transactionDate: string;
  transactionAmount: number;
  debitCredit: ManualReceiptDebitCredit;
  paymentMode: ManualReceiptPaymentMode;
  chequeNumber: string;
  transactionDescription: string;
  transactionId: string;
  remarks: string;
  createdAt: string;
  createdBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

// Aliases for compatibility
export type CustomerInvestor = Customer;
export type BorrowerCompany = Company;
export type IntermediaryLoan = Loan;
export type RepaymentInstallment = Installment;
