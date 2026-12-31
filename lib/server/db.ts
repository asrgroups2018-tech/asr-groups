export { getTursoClient, turso } from './turso';
export { initializeSchema } from './schema';

import * as customerOps from './customers';
import * as companyOps from './companies';
import * as loanOps from './loans';
import * as adminOps from './administration';
import * as accessRequestOps from './accessRequests';
import * as chequeOps from './cheques';
import * as requestOps from './requests';
import * as partnerPortalOps from './partnerPortal';

export * from './customers';
export * from './companies';
export * from './loans';
export * from './administration';
export * from './accessRequests';
export * from './cheques';
export * from './requests';

/**
 * Unified `db` facade object preserving full backward compatibility.
 */
export const db = {
  // Customers
  getCustomers: customerOps.getCustomers,
  getCustomerById: customerOps.getCustomerById,
  createCustomer: customerOps.createCustomer,
  updateCustomer: customerOps.updateCustomer,
  deleteCustomer: customerOps.deleteCustomer,

  // Companies
  getCompanies: companyOps.getCompanies,
  getCompanyById: companyOps.getCompanyById,
  getPartnerPortalData: partnerPortalOps.getPartnerPortalData,
  createCompany: companyOps.createCompany,
  updateCompany: companyOps.updateCompany,
  updateCompanyOpeningBalance: companyOps.updateCompanyOpeningBalance,
  deleteCompany: companyOps.deleteCompany,

  // Loans & Installments
  getLoans: loanOps.getLoans,
  getLoanById: loanOps.getLoanById,
  createLoan: loanOps.createLoan,
  updateLoanInstallment: loanOps.updateLoanInstallment,
  updateFullLoan: loanOps.updateFullLoan,
  updateLoanOpeningBalance: loanOps.updateLoanOpeningBalance,
  deleteLoan: loanOps.deleteLoan,
  getHistoricalReceipts: loanOps.getHistoricalReceipts,
  getDashboardStats: loanOps.getDashboardStats,
  resetAll: loanOps.resetAll,

  // Administration & Users
  getUsers: adminOps.getUsers,
  getUserById: adminOps.getUserById,
  authenticateUser: adminOps.authenticateUser,
  createAuthSession: adminOps.createAuthSession,
  getUserBySessionToken: adminOps.getUserBySessionToken,
  revokeAuthSession: adminOps.revokeAuthSession,
  createUser: adminOps.createUser,
  updateUser: adminOps.updateUser,
  deleteUser: adminOps.deleteUser,

  // Roles
  getRoles: adminOps.getRoles,
  createRole: adminOps.createRole,
  updateRole: adminOps.updateRole,
  deleteRole: adminOps.deleteRole,

  // Permission Matrix
  getPermissionMatrix: adminOps.getPermissionMatrix,
  updatePermissionMatrix: adminOps.updatePermissionMatrix,

  // Approval Rules
  getApprovalRules: adminOps.getApprovalRules,
  createApprovalRule: adminOps.createApprovalRule,
  updateApprovalRule: adminOps.updateApprovalRule,
  deleteApprovalRule: adminOps.deleteApprovalRule,

  // Audit Logs
  getAuditLogs: adminOps.getAuditLogs,
  logAudit: adminOps.logAudit,

  // System Settings
  getSystemSettings: adminOps.getSystemSettings,
  updateSystemSettings: adminOps.updateSystemSettings,
  triggerBackup: adminOps.triggerBackup,

  // Access requests
  getAccessRequests: accessRequestOps.getAccessRequests,
  createAccessRequest: accessRequestOps.createAccessRequest,
  reviewAccessRequest: accessRequestOps.reviewAccessRequest,

  // Cheques
  getCheques: chequeOps.getCheques,
  getChequeById: chequeOps.getChequeById,
  createCheque: chequeOps.createCheque,
  markChequeDeposited: chequeOps.markChequeDeposited,
  updateChequeDetails: chequeOps.updateChequeDetails,
  deleteCheque: chequeOps.deleteCheque,
  getChequeStats: chequeOps.getChequeStats,

  // Approval requests
  getApprovalRequests: requestOps.getApprovalRequests,
  getApprovalRequestById: requestOps.getApprovalRequestById,
  createApprovalRequest: requestOps.createApprovalRequest,
  approveApprovalRequest: requestOps.approveApprovalRequest,
  rejectApprovalRequest: requestOps.rejectApprovalRequest,
};
