import { Company, Loan, User } from '@/lib/types';
import { buildCompanyScopedLoans } from '@/lib/balanceSheetAccounting';
import { db } from './db';

/** Resolves the company from the authenticated account, never from a client-supplied id. */
export async function getAssignedPartnerCompany(user: User): Promise<Company | null> {
  if (!user.partnerCompanyId) return null;
  return db.getCompanyById(user.partnerCompanyId);
}

export async function getAssignedPartnerLoans(user: User, query?: string): Promise<{ company: Company; loans: Loan[] } | null> {
  const company = await getAssignedPartnerCompany(user);
  if (!company) return null;
  const loans = await db.getLoans(query);
  return { company, loans: buildCompanyScopedLoans(loans, company) };
}
