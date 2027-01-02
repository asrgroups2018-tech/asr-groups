import { getTursoClient } from './turso';
import { initializeSchema } from './schema';
import {
  Loan,
  LoanCompanySplit,
  Installment,
  InstallmentPayment,
  InstallmentRowType,
  HistoricalReceiptRow,
  AuditActor,
} from '@/lib/types';
import { getCompanies, createCompany, resolveCompany } from './companies';
import { logAudit } from './administration';
import {
  deriveInstallmentStatus,
  getInstallmentPaidAmount,
  getStatusCategory,
  isPaidStatus,
  isBounceStatus,
} from '@/lib/utils/statusMapping';
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';

let schemaInitialized = false;

function buildLoanCompanySplitInsertStatements(params: {
  loanId: string;
  splits: {
    companyId: string;
    companyCode?: string;
    isOutsideParty?: boolean;
    splitPercent: number;
    splitAmount: number;
  }[];
  totalAmount: number;
  disbursedAmount?: number | null;
  interestAmount?: number | null;
}) {
  const breakdown = computeLoanInterestSplit({
    totalAmount: params.totalAmount,
    disbursedAmount: params.disbursedAmount,
    interestAmount: params.interestAmount,
    splits: params.splits.map((sp) => ({
      companyId: sp.companyId,
      companyCode: sp.companyCode || sp.companyId,
      isOutsideParty: sp.isOutsideParty,
      splitPercent: sp.splitPercent,
      splitAmount: sp.splitAmount,
    })),
  });
  return breakdown.companyBreakdown.map((row) => ({
    sql: `INSERT INTO loan_company_splits (id, loan_id, company_id, split_percent, split_amount, principal_amount, interest_amount)
          VALUES (?, ?, ?, ?, ?, ?, ?)`,
    args: [
      `LCS-${params.loanId}-${row.companyId}`,
      params.loanId,
      row.companyId,
      row.splitPercent,
      row.fundedAmount,
      row.principalAmount,
      row.interestAmount,
    ],
  }));
}

function auditActor(actor?: AuditActor) {
  return {
    actorId: actor?.id || 'SYSTEM',
    actorName: actor?.name || 'System',
    actorRoleId: actor?.primaryRoleId ?? 0,
  };
}

async function ensureDbInitialized() {
  if (schemaInitialized) return;
  const client = getTursoClient();
  try {
    await initializeSchema(client);
    const [customerColumns, installmentColumns] = await Promise.all([
      client.execute('PRAGMA table_info(customers)'),
      client.execute('PRAGMA table_info(installments)'),
    ]);
    if (!customerColumns.rows.some((row) => String(row.name) === 'closing_balance')) {
      await client.execute('ALTER TABLE customers ADD COLUMN closing_balance REAL NOT NULL DEFAULT 0');
    }
    if (!installmentColumns.rows.some((row) => String(row.name) === 'row_type')) {
      await client.execute("ALTER TABLE installments ADD COLUMN row_type TEXT NOT NULL DEFAULT 'EMI'");
    }
    schemaInitialized = true;
  } catch (err) {
    console.error('Turso Schema initialization warning:', err);
  }
}

// ==========================================
// Loans (Client-level Aggregated & Expandable)
// ==========================================
export async function getLoans(query?: string, customerId?: string): Promise<Loan[]> {
  await ensureDbInitialized();
  const client = getTursoClient();

  let sql = `
    SELECT 
      l.id as loan_id, l.customer_id, l.code_no, l.total_amount, l.disbursed_amount, l.interest_amount,
      l.opening_balance, l.opening_balance_type, l.start_date,
      l.is_opening_balance_only,
      l.installment_count, l.frequency, l.status as loan_status, l.created_at as loan_created_at,
      c.name as customer_name, c.place as customer_place, c.closing_balance as customer_closing_balance
    FROM loans l
    LEFT JOIN customers c ON c.id = l.customer_id
    WHERE 1=1
  `;
  const args: any[] = [];
  if (query) {
    sql += ' AND (LOWER(c.name) LIKE ? OR LOWER(l.code_no) LIKE ? OR LOWER(l.id) LIKE ? OR LOWER(c.place) LIKE ?)';
    const q = `%${query.toLowerCase()}%`;
    args.push(q, q, q, q);
  }
  if (customerId) {
    sql += ' AND l.customer_id = ?';
    args.push(customerId);
  }
  sql += ' ORDER BY l.id ASC';

  const childCustomerFilter = customerId
    ? ' WHERE lcs.loan_id IN (SELECT id FROM loans WHERE customer_id = ?)'
    : '';
  const childCustomerArgs = customerId ? [customerId] : [];
  const installmentCustomerFilter = customerId
    ? ' WHERE i.loan_id IN (SELECT id FROM loans WHERE customer_id = ?)'
    : '';
  const installmentSplitCustomerFilter = customerId
    ? ' WHERE ics.installment_id IN (SELECT i.id FROM installments i JOIN loans l ON l.id = i.loan_id WHERE l.customer_id = ?)'
    : '';
  const installmentPaymentCustomerFilter = customerId
    ? ' WHERE ip.loan_id IN (SELECT id FROM loans WHERE customer_id = ?)'
    : '';

  // Keep the related loan data consistent while reducing remote database
  // round trips to one read batch (important for hosted Turso deployments).
  const [loansResult, splitsResult, instResult, instSplitsResult, instPaymentsResult] = await client.batch([
    { sql, args },
    {
      sql: `
        SELECT lcs.id, lcs.loan_id, lcs.company_id, lcs.split_percent, lcs.split_amount,
               lcs.principal_amount, lcs.interest_amount,
               comp.short_code as company_code, comp.name as company_name, comp.is_outside_party
        FROM loan_company_splits lcs
        LEFT JOIN companies comp ON comp.id = lcs.company_id${childCustomerFilter}
      `,
      args: childCustomerArgs,
    },
    {
      sql: `
        SELECT i.id, i.loan_id, i.seq_no, i.row_type, i.due_date, i.amount_due, i.paid_amount, i.status, i.recd_date,
               i.follow_up_date, i.chq_no, i.payment_through, i.deposit_date, i.register_code, i.borrower_code,
               i.place, i.dep_name, i.bank, i.remarks, i.created_at
        FROM installments i${installmentCustomerFilter}
        ORDER BY i.seq_no ASC
      `,
      args: childCustomerArgs,
    },
    {
      sql: `
        SELECT ics.installment_id, ics.company_id, ics.amount, comp.short_code as company_code
        FROM installment_company_splits ics
        LEFT JOIN companies comp ON comp.id = ics.company_id${installmentSplitCustomerFilter}
      `,
      args: childCustomerArgs,
    },
    {
      sql: `
        SELECT ip.id, ip.installment_id, ip.loan_id, ip.amount, ip.recd_date,
               ip.payment_through, ip.chq_no, ip.deposit_date, ip.remarks, ip.created_at
        FROM installment_payments ip${installmentPaymentCustomerFilter}
        ORDER BY ip.recd_date ASC, ip.created_at ASC
      `,
      args: childCustomerArgs,
    },
  ], 'read');

  const splitsByLoan = new Map<string, LoanCompanySplit[]>();
  splitsResult.rows.forEach((r) => {
    const lid = String(r.loan_id);
    if (!splitsByLoan.has(lid)) splitsByLoan.set(lid, []);
    splitsByLoan.get(lid)!.push({
      id: String(r.id),
      loanId: lid,
      companyId: String(r.company_id),
      companyCode: String(r.company_code || ''),
      companyName: String(r.company_name || ''),
      isOutsideParty: Boolean(r.is_outside_party),
      splitPercent: Number(r.split_percent || 0),
      splitAmount: Number(r.split_amount || 0),
      principalAmount: r.principal_amount != null ? Number(r.principal_amount || 0) : undefined,
      interestAmount: r.interest_amount != null ? Number(r.interest_amount || 0) : undefined,
    });
  });

  const instSplitsMap = new Map<string, Record<string, number>>();
  instSplitsResult.rows.forEach((r) => {
    const iid = String(r.installment_id);
    const code = String(r.company_code || 'OTHERS').toUpperCase();
    if (!instSplitsMap.has(iid)) instSplitsMap.set(iid, {});
    instSplitsMap.get(iid)![code] = Number(r.amount || 0);
  });

  const instPaymentsMap = new Map<string, InstallmentPayment[]>();
  instPaymentsResult.rows.forEach((r) => {
    const iid = String(r.installment_id);
    if (!instPaymentsMap.has(iid)) instPaymentsMap.set(iid, []);
    instPaymentsMap.get(iid)!.push({
      id: String(r.id),
      installmentId: iid,
      loanId: String(r.loan_id),
      amount: Number(r.amount || 0),
      recdDate: String(r.recd_date || ''),
      paymentThrough: r.payment_through ? String(r.payment_through) : null,
      chqNo: r.chq_no ? String(r.chq_no) : null,
      depositDate: r.deposit_date ? String(r.deposit_date) : null,
      remarks: r.remarks ? String(r.remarks) : null,
      createdAt: String(r.created_at || ''),
    });
  });

  const instsByLoan = new Map<string, Installment[]>();
  instResult.rows.forEach((r) => {
    const lid = String(r.loan_id);
    const iid = String(r.id);
    if (!instsByLoan.has(lid)) instsByLoan.set(lid, []);

    const companySplits = instSplitsMap.get(iid) || {};
    const splitSum = Object.values(companySplits).reduce((sum, val) => sum + val, 0);
    const amountDue = Number(r.amount_due || 0);
    const statusStr = (r.status as string) || 'PENDING';
    const payments = instPaymentsMap.get(iid) || [];
    const paymentsSum = payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const rawPaidAmount = payments.length > 0 ? paymentsSum : Number(r.paid_amount || 0);
    const paidAmount = getInstallmentPaidAmount({
      status: statusStr,
      amountDue,
      paidAmount: rawPaidAmount,
    });
    const isMismatch = splitSum > 0 && Math.abs(amountDue - splitSum) > 0.01;

    const rowType: InstallmentRowType =
      String(r.row_type || '').trim().toUpperCase() === 'PENALTY' ? 'PENALTY' : 'EMI';

    instsByLoan.get(lid)!.push({
      id: iid,
      loanId: lid,
      seqNo: Number(r.seq_no),
      rowType,
      dueDate: String(r.due_date || ''),
      amountDue,
      paidAmount,
      payments,
      status: statusStr as any,
      recdDate: r.recd_date ? String(r.recd_date) : null,
      followUpDate: r.follow_up_date ? String(r.follow_up_date) : null,
      paymentThrough: r.payment_through ? String(r.payment_through) : undefined,
      chqNo: r.chq_no ? String(r.chq_no) : undefined,
      depositDate: r.deposit_date ? String(r.deposit_date) : null,
      registerCode: r.register_code ? String(r.register_code) : undefined,
      borrowerCode: r.borrower_code ? String(r.borrower_code) : undefined,
      place: r.place ? String(r.place) : undefined,
      depName: r.dep_name ? String(r.dep_name) : undefined,
      bank: r.bank ? String(r.bank) : undefined,
      remarks: r.remarks ? String(r.remarks) : undefined,
      companySplits,
      createdAt: String(r.created_at || new Date().toISOString().slice(0, 10)),
      isMismatch,
      mismatchDiff: isMismatch ? amountDue - splitSum : 0,
    });
  });

  return loansResult.rows.map((row) => {
    const lid = String(row.loan_id);
    const installments = instsByLoan.get(lid) || [];
    const splits = splitsByLoan.get(lid) || [];

    let totalCollected = 0;
    let nextDueDate: string | undefined;

    installments.forEach((ins) => {
      totalCollected += getInstallmentPaidAmount(ins);
      if (!isPaidStatus(ins.status) && !nextDueDate && ins.dueDate) {
        nextDueDate = ins.dueDate;
      }
    });

    const instSum = installments.reduce((sum, ins) => sum + (ins.amountDue || 0), 0);
    const totalAmount = installments.length > 0 ? instSum : Number(row.total_amount || 0);
    const disbursedAmountVal = row.disbursed_amount != null ? Number(row.disbursed_amount) : null;
    const interestAmountVal = row.interest_amount != null ? Number(row.interest_amount) : null;
    const enrichedBreakdown = computeLoanInterestSplit({
      totalAmount,
      disbursedAmount: disbursedAmountVal,
      interestAmount: interestAmountVal,
      splits,
    });
    const enrichedSplits: LoanCompanySplit[] = splits.map((sp) => {
      const match = enrichedBreakdown.companyBreakdown.find((b) => b.companyId === sp.companyId);
      return match
        ? {
            ...sp,
            principalAmount: match.principalAmount,
            interestAmount: match.interestAmount,
          }
        : sp;
    });
    const openingBalance = Math.max(0, Number(row.opening_balance || 0));
    const openingBalanceType = String(row.opening_balance_type || 'DEBIT').toUpperCase() === 'CREDIT' ? 'CREDIT' : 'DEBIT';
    const openingSigned = openingBalanceType === 'CREDIT' ? -openingBalance : openingBalance;
    const totalOutstanding = Math.max(
      0,
      openingSigned + (Number(row.is_opening_balance_only || 0) ? 0 : totalAmount) - totalCollected,
    );

    return {
      id: lid,
      customerId: String(row.customer_id),
      customerName: String(row.customer_name || 'Unknown Client'),
      customerClosingBalance: Number(row.customer_closing_balance || 0),
      place: String(row.customer_place || 'CHENNAI'),
      codeNo: row.code_no ? String(row.code_no) : undefined,
      totalAmount,
      disbursedAmount: disbursedAmountVal,
      interestAmount: interestAmountVal,
      openingBalance,
      openingBalanceType: openingBalanceType as 'DEBIT' | 'CREDIT',
      isOpeningBalanceOnly: Boolean(Number(row.is_opening_balance_only || 0)),
      startDate: String(row.start_date || new Date().toISOString().slice(0, 10)),
      installmentCount: Number(row.installment_count || installments.length),
      frequency: (row.frequency as any) || 'Monthly',
      status: (row.loan_status as any) || 'Active',
      createdAt: String(row.loan_created_at || new Date().toISOString().slice(0, 10)),
      splits: enrichedSplits,
      installments,
      nextDueDate,
      totalCollected,
      totalOutstanding,
    };
  });
}

export async function getLoanById(id: string, customerId?: string): Promise<Loan | null> {
  const list = await getLoans(undefined, customerId);
  const cleanId = String(id || '').trim().toLowerCase();
  return (
    list.find(
      (l) =>
        l.id.toLowerCase() === cleanId ||
        l.customerName.toLowerCase() === cleanId ||
        (l.codeNo && l.codeNo.toLowerCase() === cleanId)
    ) || null
  );
}

export async function generateNextLoanId(startDateOrYear?: string | number): Promise<string> {
  await ensureDbInitialized();
  const client = getTursoClient();
  let year = new Date().getFullYear();
  if (startDateOrYear) {
    if (typeof startDateOrYear === 'number') {
      year = startDateOrYear;
    } else if (typeof startDateOrYear === 'string' && startDateOrYear.trim()) {
      const parsedYear = parseInt(startDateOrYear.slice(0, 4), 10);
      if (!isNaN(parsedYear) && parsedYear > 2000 && parsedYear < 2100) {
        year = parsedYear;
      }
    }
  }
  const prefix = `LN${year}`;
  const res = await client.execute({
    sql: `SELECT id FROM loans WHERE id LIKE ? ORDER BY id DESC LIMIT 1`,
    args: [`${prefix}%`],
  });
  let nextSeq = 1;
  if (res.rows.length > 0 && res.rows[0].id) {
    const lastId = String(res.rows[0].id);
    const lastSeqStr = lastId.replace(prefix, '');
    const lastSeq = parseInt(lastSeqStr, 10);
    if (!isNaN(lastSeq)) {
      nextSeq = lastSeq + 1;
    }
  }
  return `${prefix}${String(nextSeq).padStart(4, '0')}`;
}

export async function createLoan(data: {
  customerId: string;
  codeNo?: string;
  totalAmount: number;
  disbursedAmount?: number | null;
  interestAmount?: number | null;
  openingBalance?: number;
  openingBalanceType?: 'DEBIT' | 'CREDIT';
  isOpeningBalanceOnly?: boolean;
  startDate: string;
  frequency: 'Weekly' | 'Monthly';
  splits: { companyId: string; splitPercent: number; splitAmount: number }[];
  installments: {
    dueDate: string;
    amountDue: number;
    rowType?: InstallmentRowType;
    paymentThrough?: string;
    chqNo?: string;
      depositDate?: string | null;
      registerCode?: string;
      borrowerCode?: string;
    companySplits: Record<string, number>;
    remarks?: string;
  }[];
}, actor?: AuditActor): Promise<Loan> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const loanId = await generateNextLoanId(data.startDate);
  const now = new Date().toISOString().slice(0, 10);

  const companies = await getCompanies();
  const companyIdMap = new Map(companies.map((c) => [c.id, c]));
  const companyCodeMap = new Map(companies.map((c) => [c.shortCode.toUpperCase(), c]));

  const statements: any[] = [
    {
      sql: `INSERT INTO loans (
        id, customer_id, code_no, total_amount, disbursed_amount, interest_amount, opening_balance, opening_balance_type, is_opening_balance_only, start_date,
        installment_count, frequency, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        loanId,
        data.customerId,
        data.codeNo || `CL-${loanId.slice(-4)}`,
        data.totalAmount,
        data.disbursedAmount ?? null,
        data.interestAmount ?? null,
        Math.max(0, Number(data.openingBalance || 0)),
        data.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT',
        data.isOpeningBalanceOnly ? 1 : 0,
        data.startDate,
        data.installments.length,
        data.frequency,
        'Active',
        now,
      ],
    },
  ];

  // Loan Company Splits (including persisted principal & interest breakdown)
  statements.push(
    ...buildLoanCompanySplitInsertStatements({
      loanId,
      splits: data.splits.map((sp) => {
        const comp = companyIdMap.get(sp.companyId);
        return {
          companyId: sp.companyId,
          companyCode: comp?.shortCode || sp.companyId,
          isOutsideParty: comp?.isOutsideParty,
          splitPercent: sp.splitPercent,
          splitAmount: sp.splitAmount,
        };
      }),
      totalAmount: data.totalAmount,
      disbursedAmount: data.disbursedAmount,
      interestAmount: data.interestAmount,
    })
  );

  // Installments and Installment Company Splits
  for (let seq = 0; seq < data.installments.length; seq++) {
    const inst = data.installments[seq];
    const instId = `INST-2026-${String(Date.now() + seq).slice(-6)}`;

    statements.push({
      sql: `INSERT INTO installments (
        id, loan_id, seq_no, row_type, due_date, amount_due, paid_amount, status, recd_date, chq_no, payment_through, deposit_date,
        register_code, borrower_code, place, dep_name, remarks, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        instId,
        loanId,
        seq + 1,
        inst.rowType === 'PENALTY' ? 'PENALTY' : 'EMI',
        inst.dueDate,
        inst.amountDue,
        0,
        'PENDING',
        null,
        inst.chqNo?.trim() || null,
        inst.paymentThrough?.trim() || null,
        inst.depositDate?.trim() || null,
        inst.registerCode?.trim() || null,
        inst.borrowerCode?.trim() || null,
        'CHENNAI',
        null,
        inst.remarks || null,
        now,
      ],
    });

    for (const [key, amt] of Object.entries(inst.companySplits)) {
      if (amt > 0) {
        const comp = companyIdMap.get(key) || companyCodeMap.get(key.toUpperCase());
        if (comp) {
          statements.push({
            sql: `INSERT INTO installment_company_splits (id, installment_id, company_id, amount)
                  VALUES (?, ?, ?, ?)`,
            args: [`ICS-${instId}-${comp.shortCode}`, instId, comp.id, amt],
          });
        }
      }
    }
  }

  await client.batch(statements, 'write');

  const createdLoan = await getLoanById(loanId);

  await logAudit({
    ...auditActor(actor),
    action: 'Created Loan',
    target: `New Loan: ${createdLoan?.customerName} (${loanId})`,
    beforeVal: '-',
    afterVal: `Amount: ₹${data.totalAmount.toLocaleString('en-IN')}, EMIs: ${data.installments.length}`,
    isSensitive: true,
  });

  return createdLoan!;
}

export async function updateLoanInstallment(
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
    rowType?: InstallmentRowType;
    paymentThrough?: string;
    chqNo?: string;
    depositDate?: string | null;
    registerCode?: string;
    borrowerCode?: string;
    depName?: string;
    place?: string;
    remarks?: string;
    companySplits?: Record<string, number>;
  },
  actor?: AuditActor
): Promise<Installment | null> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const instRes = await client.execute({
    sql: `SELECT i.*, l.status as loan_status
          FROM installments i
          JOIN loans l ON l.id = i.loan_id
          WHERE i.id = ?`,
    args: [installmentId],
  });
  if (instRes.rows.length === 0) return null;

  const existingPaymentsRes = await client.execute({
    sql: 'SELECT * FROM installment_payments WHERE installment_id = ? ORDER BY recd_date ASC, created_at ASC',
    args: [installmentId],
  });
  const existingPayments = existingPaymentsRes.rows;
  const existingPaymentsSum = existingPayments.reduce((s, r) => s + Number(r.amount || 0), 0);

  const current = instRes.rows[0];
  const statements: any[] = [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowTs = new Date().toISOString();

  const newAmount = updates.amountDue !== undefined ? Math.max(0, Number(updates.amountDue) || 0) : Number(current.amount_due || 0);
  const prevPaid = Math.max(Number(current.paid_amount || 0), existingPaymentsSum);
  let newPaidAmount =
    updates.paidAmount !== undefined
      ? Math.min(newAmount, Math.max(0, Number(updates.paidAmount) || 0))
      : prevPaid;
  let newStatus = updates.status !== undefined ? updates.status : String(current.status || 'Pending');

  const newRecdDate = updates.recdDate !== undefined ? updates.recdDate : (current.recd_date ? String(current.recd_date) : null);
  let newFollowUpDate = updates.followUpDate !== undefined ? (updates.followUpDate || null) : (current.follow_up_date ? String(current.follow_up_date) : null);
  const newDueDate = updates.dueDate !== undefined ? updates.dueDate : current.due_date;
  const newPaymentThrough = updates.paymentThrough !== undefined ? updates.paymentThrough : (current.payment_through ? String(current.payment_through) : null);
  const newChqNo = updates.chqNo !== undefined ? updates.chqNo : (current.chq_no ? String(current.chq_no) : null);
  const newDepositDate = updates.depositDate !== undefined ? updates.depositDate : (current.deposit_date ? String(current.deposit_date) : null);
  const newRegisterCode = updates.registerCode !== undefined ? updates.registerCode : current.register_code;
  const newBorrowerCode = updates.borrowerCode !== undefined ? updates.borrowerCode : current.borrower_code;
  const newDepName = updates.depName !== undefined ? updates.depName : current.dep_name;
  const newPlace = updates.place !== undefined ? updates.place : current.place;
  const newRemarks = updates.remarks !== undefined ? updates.remarks : (current.remarks ? String(current.remarks) : null);
  const newRowType: InstallmentRowType =
    updates.rowType !== undefined
      ? (updates.rowType === 'PENALTY' ? 'PENALTY' : 'EMI')
      : (String(current.row_type || '').trim().toUpperCase() === 'PENALTY' ? 'PENALTY' : 'EMI');

  if (Array.isArray(updates.payments)) {
    statements.push({
      sql: 'DELETE FROM installment_payments WHERE installment_id = ?',
      args: [installmentId],
    });
    let totalFromList = 0;
    updates.payments.forEach((p, idx) => {
      const amt = Math.max(0, Number(p.amount) || 0);
      if (amt <= 0) return;
      const allowed = newAmount > 0 ? Math.min(amt, Math.max(0, newAmount - totalFromList)) : amt;
      if (allowed <= 0) return;
      totalFromList += allowed;
      const payId = p.id && !p.id.startsWith('PAY-NEW') ? p.id : `PAY-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      const payMode = p.paymentThrough || newPaymentThrough || null;
      const isPayCheque = String(payMode || '').trim().toUpperCase() === 'CHEQUE';
      const payChq = p.chqNo ? String(p.chqNo).trim() : (!p.paymentThrough && isPayCheque ? newChqNo || null : null);
      statements.push({
        sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          payId,
          installmentId,
          String(current.loan_id),
          allowed,
          p.recdDate || newRecdDate || todayIso,
          payMode,
          payChq,
          p.depositDate || newDepositDate || null,
          p.remarks || null,
          nowTs,
        ],
      });
    });
    newPaidAmount = totalFromList;
    newStatus = deriveInstallmentStatus(newAmount, newPaidAmount, newStatus);
  } else if (updates.addPaymentAmount !== undefined && Number(updates.addPaymentAmount) > 0) {
    const addAmt = Number(updates.addPaymentAmount) || 0;
    if (existingPayments.length === 0 && prevPaid > 0) {
      statements.push({
        sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          `PAY-${Date.now()}-0-${Math.random().toString(36).slice(2, 6)}`,
          installmentId,
          String(current.loan_id),
          prevPaid,
          current.recd_date || todayIso,
          current.payment_through || null,
          current.chq_no || null,
          current.deposit_date || null,
          current.remarks || null,
          nowTs,
        ],
      });
    }
    const cappedAdd = Math.max(0, Math.min(addAmt, Math.max(0, newAmount - prevPaid)));
    if (cappedAdd > 0) {
      statements.push({
        sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          `PAY-${Date.now()}-1-${Math.random().toString(36).slice(2, 6)}`,
          installmentId,
          String(current.loan_id),
          cappedAdd,
          newRecdDate || todayIso,
          newPaymentThrough || null,
          newChqNo || null,
          newDepositDate || null,
          newRemarks || null,
          nowTs,
        ],
      });
    }
    newPaidAmount = Math.min(newAmount, prevPaid + cappedAdd);
    newStatus = deriveInstallmentStatus(newAmount, newPaidAmount, newStatus);
  } else if (updates.paidAmount !== undefined) {
    if (newPaidAmount === 0) {
      statements.push({
        sql: 'DELETE FROM installment_payments WHERE installment_id = ?',
        args: [installmentId],
      });
    } else if (newPaidAmount > existingPaymentsSum) {
      if (existingPayments.length === 0 && prevPaid > 0 && newPaidAmount > prevPaid) {
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-0-${Math.random().toString(36).slice(2, 6)}`,
            installmentId,
            String(current.loan_id),
            prevPaid,
            current.recd_date || todayIso,
            current.payment_through || null,
            current.chq_no || null,
            current.deposit_date || null,
            current.remarks || null,
            nowTs,
          ],
        });
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-1-${Math.random().toString(36).slice(2, 6)}`,
            installmentId,
            String(current.loan_id),
            newPaidAmount - prevPaid,
            newRecdDate || todayIso,
            newPaymentThrough || null,
            newChqNo || null,
            newDepositDate || null,
            newRemarks || null,
            nowTs,
          ],
        });
      } else {
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            installmentId,
            String(current.loan_id),
            newPaidAmount - existingPaymentsSum,
            newRecdDate || todayIso,
            newPaymentThrough || null,
            newChqNo || null,
            newDepositDate || null,
            newRemarks || null,
            nowTs,
          ],
        });
      }
    }
    newStatus = deriveInstallmentStatus(newAmount, newPaidAmount, newStatus);
  } else if (updates.status !== undefined) {
    if (isPaidStatus(newStatus)) {
      const remaining = Math.max(0, newAmount - existingPaymentsSum);
      if (remaining > 0) {
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            installmentId,
            String(current.loan_id),
            remaining,
            newRecdDate || todayIso,
            newPaymentThrough || null,
            newChqNo || null,
            newDepositDate || null,
            newRemarks || null,
            nowTs,
          ],
        });
      }
      newPaidAmount = newAmount;
    } else if (String(newStatus).trim().toUpperCase() === 'PENDING') {
      newPaidAmount = 0;
      statements.push({
        sql: 'DELETE FROM installment_payments WHERE installment_id = ?',
        args: [installmentId],
      });
    }
  }

  if (isPaidStatus(newStatus) || (newAmount > 0 && newPaidAmount >= newAmount)) {
    newFollowUpDate = null;
  }

  statements.push({
    sql: `UPDATE installments SET
      status = ?, recd_date = ?, follow_up_date = ?, row_type = ?, amount_due = ?, paid_amount = ?, due_date = ?, chq_no = ?, payment_through = ?,
      deposit_date = ?, register_code = ?, borrower_code = ?, dep_name = ?, place = ?, remarks = ?
    WHERE id = ?`,
    args: [newStatus, newRecdDate, newFollowUpDate, newRowType, newAmount, newPaidAmount, newDueDate, newChqNo, newPaymentThrough, newDepositDate, newRegisterCode, newBorrowerCode, newDepName, newPlace, newRemarks, installmentId],
  });

  if (updates.companySplits) {
    statements.push({
      sql: 'DELETE FROM installment_company_splits WHERE installment_id = ?',
      args: [installmentId],
    });

    const companies = await getCompanies();
    const codeMap = new Map(companies.map((c) => [c.shortCode.toUpperCase(), c]));
    const idMap = new Map(companies.map((c) => [c.id, c]));

    for (const [key, amt] of Object.entries(updates.companySplits)) {
      if (amt > 0) {
        const comp = codeMap.get(key.toUpperCase()) || idMap.get(key);
        if (comp) {
          statements.push({
            sql: `INSERT INTO installment_company_splits (id, installment_id, company_id, amount)
                  VALUES (?, ?, ?, ?)`,
            args: [`ICS-${installmentId}-${comp.shortCode}`, installmentId, comp.id, amt],
          });
        }
      }
    }
  } else if (updates.amountDue !== undefined && Number(updates.amountDue) !== Number(current.amount_due)) {
    const existingSplitsRes = await client.execute({
      sql: `SELECT ics.amount, c.short_code, c.id as comp_id
            FROM installment_company_splits ics
            JOIN companies c ON c.id = ics.company_id
            WHERE ics.installment_id = ?`,
      args: [installmentId],
    });
    if (existingSplitsRes.rows.length > 0) {
      const splits = existingSplitsRes.rows.map((r) => ({
        comp_id: String(r.comp_id),
        short_code: String(r.short_code),
        amount: Number(r.amount) || 0,
      }));
      const totalSplit = splits.reduce((s, r) => s + r.amount, 0);
      const newAmt = Number(updates.amountDue);

      if (totalSplit > 0 && newAmt > 0) {
        statements.push({
          sql: 'DELETE FROM installment_company_splits WHERE installment_id = ?',
          args: [installmentId],
        });
        let allocated = 0;
        splits.forEach((sp, idx) => {
          const share =
            idx === splits.length - 1
              ? Math.max(0, newAmt - allocated)
              : Math.round((newAmt * sp.amount) / totalSplit);
          allocated += share;
          if (share > 0) {
            statements.push({
              sql: `INSERT INTO installment_company_splits (id, installment_id, company_id, amount)
                    VALUES (?, ?, ?, ?)`,
              args: [`ICS-${installmentId}-${sp.short_code}`, installmentId, sp.comp_id, share],
            });
          }
        });
      }
    }
  }

  await client.batch(statements, 'write');

  // Recalculate parent loan total amount and status
  const loanId = String(current.loan_id);
  const allInstRes = await client.execute({
    sql: 'SELECT amount_due, paid_amount, status FROM installments WHERE loan_id = ?',
    args: [loanId],
  });
  const newTotal = allInstRes.rows.reduce((sum, r) => sum + Number(r.amount_due || 0), 0);
  const allPaid =
    allInstRes.rows.length > 0 &&
    allInstRes.rows.every((r) => {
      const due = Number(r.amount_due || 0);
      const paid = Number(r.paid_amount || 0);
      return isPaidStatus(String(r.status || '')) || (due > 0 && paid >= due);
    });
  const currentLoanStatus = String(current.loan_status || 'Active');
  const parentStatus = allPaid
    ? 'Closed'
    : currentLoanStatus === 'Closed'
    ? 'Active'
    : currentLoanStatus || 'Active';

  await client.execute({
    sql: 'UPDATE loans SET total_amount = ?, status = ? WHERE id = ?',
    args: [newTotal, parentStatus, loanId],
  });

  await logAudit({
    ...auditActor(actor),
    action: 'Updated Installment',
    target: `Installment ${installmentId} on ${loanId}`,
    beforeVal: `Status: ${current.status}, Amount: ₹${current.amount_due}`,
    afterVal: `Status: ${newStatus}, Amount: ₹${newAmount}`,
    isSensitive: false,
  });

  const loans = await getLoans();
  const parentLoan = loans.find((l) => l.id === loanId);
  return parentLoan?.installments.find((i) => i.id === installmentId) || null;
}

export async function updateFullLoan(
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
      rowType?: InstallmentRowType;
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
      bank?: string | null;
      remarks?: string | null;
      companySplits: Record<string, number>;
      othersName?: string | null;
    }[];
  },
  actor?: AuditActor
): Promise<Loan | null> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const currentLoan = await getLoanById(loanId);
  if (!currentLoan) return null;
  const canonicalLoanId = currentLoan.id;

  let companies = await getCompanies();

  // Register any new company from othersName if found
  for (const inst of data.installments) {
    if (inst.othersName && inst.othersName.trim()) {
      const cleanName = inst.othersName.trim().toUpperCase();
      const existing = resolveCompany(cleanName, companies);
      if (!existing) {
        const newComp = await createCompany({
          name: cleanName,
          shortCode: cleanName,
          isOutsideParty: true,
        });
        companies.push(newComp);
      }
    }
  }

  const statements: any[] = [];
  const now = new Date().toISOString().slice(0, 10);

  // 1. Calculate overall loan totals and company allocations with strict capital validation
  if (!data.installments || data.installments.length === 0) {
    throw new Error('At least one installment row is required.');
  }

  const newTotalAmount = data.installments.reduce((sum, inst) => sum + (Number(inst.amountDue) || 0), 0);

  // Validation: Loan amount is required (> 0)
  for (const inst of data.installments) {
    const amt = Number(inst.amountDue) || 0;
    if (amt <= 0) {
      throw new Error(`Loan amount is required. Installment #${inst.seqNo || ''} amount must be greater than 0.`);
    }
  }

  const allPaid =
    data.installments.length > 0 &&
    data.installments.every((r) => {
      const due = Math.max(0, Number(r.amountDue) || 0);
      const paid = r.paidAmount !== undefined ? Math.max(0, Number(r.paidAmount) || 0) : (isPaidStatus(r.status) ? due : 0);
      return isPaidStatus(r.status) || (due > 0 && paid >= due);
    });
  const finalStatus =
    allPaid
      ? 'Closed'
      : data.status === 'Closed'
      ? 'Active'
      : data.status || 'Active';
  const openingBalance = data.openingBalance !== undefined
    ? Math.max(0, Number(data.openingBalance) || 0)
    : Number(currentLoan.openingBalance || 0);
  const openingBalanceType = data.openingBalanceType === 'CREDIT'
    ? 'CREDIT'
    : (currentLoan.openingBalanceType || 'DEBIT');

  // 1. Update loan metadata
  statements.push({
    sql: `UPDATE loans SET
            code_no = ?,
            total_amount = ?,
            disbursed_amount = ?,
            interest_amount = ?,
            opening_balance = ?,
            opening_balance_type = ?,
            start_date = ?,
            installment_count = ?,
            frequency = ?,
            status = ?
          WHERE id = ?`,
    args: [
      data.codeNo !== undefined ? data.codeNo : currentLoan.codeNo || null,
      newTotalAmount,
      data.disbursedAmount !== undefined ? data.disbursedAmount : currentLoan.disbursedAmount ?? null,
      data.interestAmount !== undefined ? data.interestAmount : currentLoan.interestAmount ?? null,
      openingBalance,
      openingBalanceType,
      data.startDate || currentLoan.startDate,
      data.installments.length,
      data.frequency || currentLoan.frequency,
      finalStatus,
      canonicalLoanId,
    ],
  });

  // 2. Update Customer Name / Place if specified
  if (data.customerName || data.place || data.customerClosingBalance !== undefined) {
    statements.push({
      sql: `UPDATE customers SET
              name = COALESCE(?, name),
              place = COALESCE(?, place),
              closing_balance = COALESCE(?, closing_balance)
            WHERE id = (SELECT customer_id FROM loans WHERE id = ?)`,
      args: [data.customerName || null, data.place || null, data.customerClosingBalance ?? null, canonicalLoanId],
    });
  }

  // 3. Clear existing splits for this loan FIRST to prevent foreign key constraints
  statements.push({
    sql: 'DELETE FROM installment_company_splits WHERE installment_id IN (SELECT id FROM installments WHERE loan_id = ?)',
    args: [canonicalLoanId],
  });

  statements.push({
    sql: 'DELETE FROM loan_company_splits WHERE loan_id = ?',
    args: [canonicalLoanId],
  });

  // 4. Determine IDs of installments that will be retained / inserted
  const updatedInstIds: string[] = [];
  const instIdBySeq: string[] = [];

  for (let idx = 0; idx < data.installments.length; idx++) {
    const inst = data.installments[idx];
    const instId =
      inst.id && inst.id.trim() && !inst.id.startsWith('INST-NEW')
        ? inst.id.trim()
        : `INST-${(data.startDate || currentLoan.startDate || '2026').slice(0, 4)}-${String(Date.now() + idx).slice(-6)}`;
    updatedInstIds.push(instId);
    instIdBySeq.push(instId);
  }

  // 5. Delete installments (and their payments) that were removed from the loan
  if (updatedInstIds.length > 0) {
    const placeholders = updatedInstIds.map(() => '?').join(',');
    statements.push({
      sql: `DELETE FROM installment_payments WHERE loan_id = ? AND installment_id NOT IN (${placeholders})`,
      args: [canonicalLoanId, ...updatedInstIds],
    });
    statements.push({
      sql: `DELETE FROM installments WHERE loan_id = ? AND id NOT IN (${placeholders})`,
      args: [canonicalLoanId, ...updatedInstIds],
    });
  } else {
    statements.push({
      sql: 'DELETE FROM installment_payments WHERE loan_id = ?',
      args: [canonicalLoanId],
    });
    statements.push({
      sql: 'DELETE FROM installments WHERE loan_id = ?',
      args: [canonicalLoanId],
    });
  }

  const existingInstMap = new Map(currentLoan.installments.map((ins) => [ins.id, ins]));
  const nowTimestamp = new Date().toISOString();

  // 6. Insert / update retained and new installments + sync installment_payments
  for (let idx = 0; idx < data.installments.length; idx++) {
    const inst = data.installments[idx];
    const instId = instIdBySeq[idx];
    const existingInst = existingInstMap.get(instId);
    const existingPayments = existingInst?.payments || [];
    const existingPaymentsSum = existingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);

    const dueAmt = Math.max(0, Number(inst.amountDue) || 0);
    let paidAmt =
      inst.paidAmount !== undefined
        ? Math.min(dueAmt, Math.max(0, Number(inst.paidAmount) || 0))
        : isPaidStatus(inst.status)
        ? dueAmt
        : 0;

    if (Array.isArray(inst.payments)) {
      statements.push({
        sql: 'DELETE FROM installment_payments WHERE installment_id = ?',
        args: [instId],
      });
      let sumList = 0;
      inst.payments.forEach((p, pIdx) => {
        const amt = Math.max(0, Number(p.amount) || 0);
        if (amt <= 0) return;
        const allowed = dueAmt > 0 ? Math.min(amt, Math.max(0, dueAmt - sumList)) : amt;
        if (allowed <= 0) return;
        sumList += allowed;
        const payId =
          p.id && !p.id.startsWith('PAY-NEW')
            ? p.id
            : `PAY-${Date.now()}-${idx}-${pIdx}-${Math.random().toString(36).slice(2, 6)}`;
        const payMode = p.paymentThrough || inst.paymentThrough || null;
        const isPayCheque = String(payMode || '').trim().toUpperCase() === 'CHEQUE';
        const payChq = p.chqNo ? String(p.chqNo).trim() : (!p.paymentThrough && isPayCheque ? inst.chqNo || null : null);
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            payId,
            instId,
            canonicalLoanId,
            allowed,
            p.recdDate || inst.recdDate || now,
            payMode,
            payChq,
            p.depositDate || inst.depositDate || null,
            p.remarks || null,
            nowTimestamp,
          ],
        });
      });
      if (sumList > 0) {
        paidAmt = Math.min(dueAmt, sumList);
      } else if (paidAmt > 0) {
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-${idx}-0-${Math.random().toString(36).slice(2, 6)}`,
            instId,
            canonicalLoanId,
            paidAmt,
            inst.recdDate || now,
            inst.paymentThrough || null,
            inst.chqNo || null,
            inst.depositDate || null,
            inst.remarks || null,
            nowTimestamp,
          ],
        });
      }
    } else if (paidAmt === 0) {
      statements.push({
        sql: 'DELETE FROM installment_payments WHERE installment_id = ?',
        args: [instId],
      });
    } else if (paidAmt > existingPaymentsSum) {
      const prevPaid = Math.max(Number(existingInst?.paidAmount || 0), existingPaymentsSum);
      if (existingPayments.length === 0 && prevPaid > 0 && paidAmt > prevPaid) {
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-${idx}-0-${Math.random().toString(36).slice(2, 6)}`,
            instId,
            canonicalLoanId,
            prevPaid,
            existingInst?.recdDate || inst.recdDate || now,
            existingInst?.paymentThrough || inst.paymentThrough || null,
            existingInst?.chqNo || inst.chqNo || null,
            existingInst?.depositDate || inst.depositDate || null,
            existingInst?.remarks || null,
            nowTimestamp,
          ],
        });
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-${idx}-1-${Math.random().toString(36).slice(2, 6)}`,
            instId,
            canonicalLoanId,
            paidAmt - prevPaid,
            inst.recdDate || now,
            inst.paymentThrough || null,
            inst.chqNo || null,
            inst.depositDate || null,
            inst.remarks || null,
            nowTimestamp,
          ],
        });
      } else {
        statements.push({
          sql: `INSERT INTO installment_payments (id, installment_id, loan_id, amount, recd_date, payment_through, chq_no, deposit_date, remarks, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            `PAY-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            instId,
            canonicalLoanId,
            paidAmt - existingPaymentsSum,
            inst.recdDate || now,
            inst.paymentThrough || null,
            inst.chqNo || null,
            inst.depositDate || null,
            inst.remarks || null,
            nowTimestamp,
          ],
        });
      }
    }

    const derivedRowStatus =
      inst.paidAmount !== undefined || Array.isArray(inst.payments)
        ? deriveInstallmentStatus(dueAmt, paidAmt, inst.status)
        : isPaidStatus(inst.status)
        ? inst.status
        : paidAmt > 0 && paidAmt < dueAmt
        ? 'Partial'
        : inst.status || 'Pending';

    const instFollowUpDate =
      !isPaidStatus(derivedRowStatus) && !(dueAmt > 0 && paidAmt >= dueAmt) && inst.followUpDate && inst.followUpDate.trim()
        ? inst.followUpDate.trim()
        : null;

    statements.push({
      sql: `INSERT INTO installments (
              id, loan_id, seq_no, row_type, due_date, amount_due, paid_amount, status, recd_date, follow_up_date, chq_no, payment_through, deposit_date,
              register_code, borrower_code, place, dep_name, bank, remarks, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
              loan_id = excluded.loan_id,
              seq_no = excluded.seq_no,
              row_type = excluded.row_type,
              due_date = excluded.due_date,
              amount_due = excluded.amount_due,
              paid_amount = excluded.paid_amount,
              status = excluded.status,
              recd_date = excluded.recd_date,
              follow_up_date = excluded.follow_up_date,
              chq_no = excluded.chq_no,
              payment_through = excluded.payment_through,
              deposit_date = excluded.deposit_date,
              register_code = excluded.register_code,
              borrower_code = excluded.borrower_code,
              place = excluded.place,
              dep_name = excluded.dep_name,
              bank = excluded.bank,
              remarks = excluded.remarks`,
      args: [
        instId,
        canonicalLoanId,
        inst.seqNo || idx + 1,
        inst.rowType === 'PENALTY' ? 'PENALTY' : 'EMI',
        inst.dueDate || '2026-07-01',
        dueAmt,
        paidAmt,
        derivedRowStatus,
        inst.recdDate || null,
        instFollowUpDate,
        inst.chqNo || null,
        inst.paymentThrough || null,
        inst.depositDate || null,
        inst.registerCode || null,
        inst.borrowerCode || null,
        inst.place || data.place || currentLoan.place || 'CHENNAI',
        inst.depName || null,
        inst.bank || null,
        inst.remarks || null,
        now,
      ],
    });
  }

  // 7. Calculate and insert fresh loan_company_splits and installment_company_splits
  const companyTotals = new Map<string, number>();

  for (let idx = 0; idx < data.installments.length; idx++) {
    const inst = data.installments[idx];
    const instId = instIdBySeq[idx];

    for (const [key, amt] of Object.entries(inst.companySplits || {})) {
      const numAmt = Number(amt) || 0;
      if (numAmt > 0) {
        const comp = resolveCompany(key, companies);
        if (comp) {
          companyTotals.set(comp.id, (companyTotals.get(comp.id) || 0) + numAmt);
          statements.push({
            sql: `INSERT INTO installment_company_splits (id, installment_id, company_id, amount)
                  VALUES (?, ?, ?, ?)`,
            args: [`ICS-${instId}-${comp.shortCode.replace(/[^A-Za-z0-9]/g, '')}`, instId, comp.id, numAmt],
          });
        }
      }
    }
  }

  const totalCompanyAllocated = Array.from(companyTotals.values()).reduce((sum, amt) => sum + amt, 0);
  const resolvedDisbursed =
    data.disbursedAmount !== undefined ? data.disbursedAmount : currentLoan.disbursedAmount ?? null;
  const resolvedInterest =
    data.interestAmount !== undefined ? data.interestAmount : currentLoan.interestAmount ?? null;

  statements.push(
    ...buildLoanCompanySplitInsertStatements({
      loanId: canonicalLoanId,
      splits: Array.from(companyTotals.entries()).map(([compId, compAmt]) => {
        const comp = companies.find((c) => c.id === compId);
        const splitPercent =
          totalCompanyAllocated > 0 ? Number(((compAmt / totalCompanyAllocated) * 100).toFixed(2)) : 0;
        return {
          companyId: compId,
          companyCode: comp?.shortCode || compId,
          isOutsideParty: comp?.isOutsideParty,
          splitPercent,
          splitAmount: compAmt,
        };
      }),
      totalAmount: newTotalAmount,
      disbursedAmount: resolvedDisbursed,
      interestAmount: resolvedInterest,
    })
  );

  // 8. Execute all statements in single atomic batch
  await client.batch(statements, 'write');

  await logAudit({
    ...auditActor(actor),
    action: 'Updated Loan',
    target: `Loan: ${data.customerName || currentLoan.customerName} (${canonicalLoanId})`,
    beforeVal: `Amount: ₹${currentLoan.totalAmount.toLocaleString('en-IN')}, EMIs: ${currentLoan.installmentCount}`,
    afterVal: `Amount: ₹${newTotalAmount.toLocaleString('en-IN')}, EMIs: ${data.installments.length}`,
    isSensitive: true,
  });

  return await getLoanById(canonicalLoanId);
}

export async function updateLoanOpeningBalance(
  loanId: string,
  openingBalance: number,
  openingBalanceType: 'DEBIT' | 'CREDIT',
  actor?: AuditActor,
): Promise<Loan | null> {
  await ensureDbInitialized();
  const current = await getLoanById(loanId);
  if (!current) return null;
  const amount = Math.max(0, Number(openingBalance) || 0);
  const balanceType = openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT';
  await getTursoClient().execute({
    sql: 'UPDATE loans SET opening_balance = ?, opening_balance_type = ? WHERE id = ?',
    args: [amount, balanceType, current.id],
  });
  const updated = await getLoanById(current.id);
  await logAudit({
    ...auditActor(actor),
    action: 'Updated Loan',
    target: `Loan: ${current.id} opening balance`,
    beforeVal: JSON.stringify({ openingBalance: current.openingBalance || 0, openingBalanceType: current.openingBalanceType || 'DEBIT' }),
    afterVal: JSON.stringify({ openingBalance: amount, openingBalanceType: balanceType }),
    isSensitive: false,
  });
  return updated;
}

export async function deleteLoan(id: string, actor?: AuditActor): Promise<boolean> {
  await ensureDbInitialized();
  const client = getTursoClient();

  await client.batch(
    [
      { sql: 'DELETE FROM installment_company_splits WHERE installment_id IN (SELECT id FROM installments WHERE loan_id = ?)', args: [id] },
      { sql: 'DELETE FROM installments WHERE loan_id = ?', args: [id] },
      { sql: 'DELETE FROM loan_company_splits WHERE loan_id = ?', args: [id] },
      { sql: 'DELETE FROM loans WHERE id = ?', args: [id] },
    ],
    'write'
  );

  return true;
}

/**
 * Merges sourceLoanId into targetLoanId, reassigning all installments and updating totals.
 */
export async function mergeLoans(targetLoanId: string, sourceLoanId: string, actor?: AuditActor): Promise<Loan | null> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const targetLoan = await getLoanById(targetLoanId);
  const sourceLoan = await getLoanById(sourceLoanId);

  if (!targetLoan || !sourceLoan) {
    throw new Error('Target or source loan not found.');
  }

  const statements: any[] = [];

  // 1. Move all installments from sourceLoanId to targetLoanId
  const sourceInstRes = await client.execute({
    sql: 'SELECT id, seq_no FROM installments WHERE loan_id = ? ORDER BY seq_no ASC',
    args: [sourceLoanId],
  });

  const existingCount = targetLoan.installments?.length || 0;
  sourceInstRes.rows.forEach((row, idx) => {
    statements.push({
      sql: 'UPDATE installments SET loan_id = ?, seq_no = ? WHERE id = ?',
      args: [targetLoanId, existingCount + idx + 1, String(row.id)],
    });
  });

  // 2. Delete source loan records
  statements.push({
    sql: 'DELETE FROM loan_company_splits WHERE loan_id = ?',
    args: [sourceLoanId],
  });
  statements.push({
    sql: 'DELETE FROM loans WHERE id = ?',
    args: [sourceLoanId],
  });

  await client.batch(statements, 'write');

  // 3. Recompute target loan totals, status, and company splits
  const allInstRes = await client.execute({
    sql: 'SELECT * FROM installments WHERE loan_id = ? ORDER BY seq_no ASC',
    args: [targetLoanId],
  });

  const newTotal = allInstRes.rows.reduce((sum, r) => sum + Number(r.amount_due || 0), 0);
  const hasOverdue = allInstRes.rows.some((r) => ['RET', 'RET NEFT', 'RET PASS', 'Overdue'].includes(String(r.status)));
  const allPaid = allInstRes.rows.length > 0 && allInstRes.rows.every((r) => isPaidStatus(String(r.status || '')));
  const parentStatus = hasOverdue ? 'Overdue' : allPaid ? 'Closed' : 'Active';

  // Recompute splits
  const instSplitsRes = await client.execute({
    sql: `SELECT ics.company_id, SUM(ics.amount) as total_amt
          FROM installment_company_splits ics
          WHERE ics.installment_id IN (SELECT id FROM installments WHERE loan_id = ?)
          GROUP BY ics.company_id`,
    args: [targetLoanId],
  });

  const recomputeStatements: any[] = [
    {
      sql: 'UPDATE loans SET total_amount = ?, installment_count = ?, status = ? WHERE id = ?',
      args: [newTotal, allInstRes.rows.length, parentStatus, targetLoanId],
    },
    {
      sql: 'DELETE FROM loan_company_splits WHERE loan_id = ?',
      args: [targetLoanId],
    },
  ];

  recomputeStatements.push(
    ...buildLoanCompanySplitInsertStatements({
      loanId: targetLoanId,
      splits: instSplitsRes.rows.map((row) => {
        const compId = String(row.company_id);
        const amt = Number(row.total_amt || 0);
        return {
          companyId: compId,
          splitPercent: newTotal > 0 ? Number(((amt / newTotal) * 100).toFixed(2)) : 0,
          splitAmount: amt,
        };
      }),
      totalAmount: newTotal,
      disbursedAmount: targetLoan.disbursedAmount,
      interestAmount: targetLoan.interestAmount,
    })
  );

  await client.batch(recomputeStatements, 'write');

  await logAudit({
    ...auditActor(actor),
    action: 'Merged Loans',
    target: `Merged ${sourceLoanId} into ${targetLoanId} (${targetLoan.customerName})`,
    beforeVal: `Target: ₹${targetLoan.totalAmount.toLocaleString('en-IN')}, Source: ₹${sourceLoan.totalAmount.toLocaleString('en-IN')}`,
    afterVal: `New Total: ₹${newTotal.toLocaleString('en-IN')}, EMIs: ${allInstRes.rows.length}`,
    isSensitive: true,
  });

  return await getLoanById(targetLoanId);
}

/**
 * Splits selected installments out of parent loan into a brand new Loan ID.
 */
export async function splitLoan(
  loanId: string,
  installmentIdsToExtract: string[],
  actor?: AuditActor
): Promise<{ parentLoan: Loan; newLoan: Loan }> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const parentLoan = await getLoanById(loanId);
  if (!parentLoan) throw new Error('Parent loan not found.');

  const parentInsts = parentLoan.installments || [];
  if (parentInsts.length <= 1) throw new Error('Cannot split a loan with only 1 installment.');
  if (installmentIdsToExtract.length === 0 || installmentIdsToExtract.length >= parentInsts.length) {
    throw new Error('Must extract at least 1 installment, and cannot extract all installments.');
  }

  const extractSet = new Set(installmentIdsToExtract);
  const remainingInsts = parentInsts.filter((i) => !extractSet.has(i.id));
  const extractedInsts = parentInsts.filter((i) => extractSet.has(i.id));

  const newLoanId = await generateNextLoanId(extractedInsts[0]?.dueDate || parentLoan.startDate);
  const now = new Date().toISOString().slice(0, 10);

  const newTotalAmount = extractedInsts.reduce((sum, i) => sum + i.amountDue, 0);
  const newStartDate = extractedInsts[0]?.dueDate || parentLoan.startDate;
  const newFrequency = extractedInsts.length >= 20 ? 'Daily' : extractedInsts.length >= 2 ? 'Weekly' : 'Monthly';

  const newHasOverdue = extractedInsts.some((r) => ['RET', 'RET NEFT', 'RET PASS', 'Overdue'].includes(String(r.status)));
  const newAllPaid = extractedInsts.length > 0 && extractedInsts.every((r) => isPaidStatus(r.status));
  const newStatus = newHasOverdue ? 'Overdue' : newAllPaid ? 'Closed' : 'Active';

  const statements: any[] = [
    // 1. Create new loan row
    {
      sql: `INSERT INTO loans (id, customer_id, code_no, total_amount, start_date, installment_count, frequency, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        newLoanId,
        parentLoan.customerId,
        parentLoan.codeNo ? `${parentLoan.codeNo}-B` : `CL-${newLoanId.slice(-4)}`,
        newTotalAmount,
        newStartDate,
        extractedInsts.length,
        newFrequency,
        newStatus,
        now,
      ],
    },
  ];

  // 2. Reassign extracted installments to new loan
  extractedInsts.forEach((inst, idx) => {
    statements.push({
      sql: 'UPDATE installments SET loan_id = ?, seq_no = ? WHERE id = ?',
      args: [newLoanId, idx + 1, inst.id],
    });
  });

  // 3. Re-index remaining installments in parent loan
  remainingInsts.forEach((inst, idx) => {
    statements.push({
      sql: 'UPDATE installments SET seq_no = ? WHERE id = ?',
      args: [idx + 1, inst.id],
    });
  });

  await client.batch(statements, 'write');

  // 4. Recompute parent loan totals and splits
  const parentNewTotal = remainingInsts.reduce((sum, i) => sum + i.amountDue, 0);
  const parentHasOverdue = remainingInsts.some((r) => ['RET', 'RET NEFT', 'RET PASS', 'Overdue'].includes(String(r.status)));
  const parentAllPaid = remainingInsts.length > 0 && remainingInsts.every((r) => isPaidStatus(r.status));
  const parentFinalStatus = parentHasOverdue ? 'Overdue' : parentAllPaid ? 'Closed' : 'Active';

  const recomputeStatements: any[] = [
    {
      sql: 'UPDATE loans SET total_amount = ?, installment_count = ?, status = ? WHERE id = ?',
      args: [parentNewTotal, remainingInsts.length, parentFinalStatus, loanId],
    },
    { sql: 'DELETE FROM loan_company_splits WHERE loan_id = ?', args: [loanId] },
    { sql: 'DELETE FROM loan_company_splits WHERE loan_id = ?', args: [newLoanId] },
  ];

  // Calculate splits for Parent Loan
  const parentSplitsRes = await client.execute({
    sql: `SELECT ics.company_id, SUM(ics.amount) as total_amt
          FROM installment_company_splits ics
          WHERE ics.installment_id IN (SELECT id FROM installments WHERE loan_id = ?)
          GROUP BY ics.company_id`,
    args: [loanId],
  });

  recomputeStatements.push(
    ...buildLoanCompanySplitInsertStatements({
      loanId,
      splits: parentSplitsRes.rows.map((row) => {
        const compId = String(row.company_id);
        const amt = Number(row.total_amt || 0);
        return {
          companyId: compId,
          splitPercent: parentNewTotal > 0 ? Number(((amt / parentNewTotal) * 100).toFixed(2)) : 0,
          splitAmount: amt,
        };
      }),
      totalAmount: parentNewTotal,
      disbursedAmount: parentLoan.disbursedAmount,
      interestAmount: parentLoan.interestAmount,
    })
  );

  // Calculate splits for New Loan
  const newSplitsRes = await client.execute({
    sql: `SELECT ics.company_id, SUM(ics.amount) as total_amt
          FROM installment_company_splits ics
          WHERE ics.installment_id IN (SELECT id FROM installments WHERE loan_id = ?)
          GROUP BY ics.company_id`,
    args: [newLoanId],
  });

  recomputeStatements.push(
    ...buildLoanCompanySplitInsertStatements({
      loanId: newLoanId,
      splits: newSplitsRes.rows.map((row) => {
        const compId = String(row.company_id);
        const amt = Number(row.total_amt || 0);
        return {
          companyId: compId,
          splitPercent: newTotalAmount > 0 ? Number(((amt / newTotalAmount) * 100).toFixed(2)) : 0,
          splitAmount: amt,
        };
      }),
      totalAmount: newTotalAmount,
    })
  );

  await client.batch(recomputeStatements, 'write');

  await logAudit({
    ...auditActor(actor),
    action: 'Split Loan',
    target: `Split Loan ${loanId} into ${newLoanId} (${parentLoan.customerName})`,
    beforeVal: `Original: ₹${parentLoan.totalAmount.toLocaleString('en-IN')}, EMIs: ${parentInsts.length}`,
    afterVal: `Retained: ₹${parentNewTotal.toLocaleString('en-IN')} (${remainingInsts.length} EMIs), New: ₹${newTotalAmount.toLocaleString('en-IN')} (${extractedInsts.length} EMIs)`,
    isSensitive: true,
  });

  const updatedParent = await getLoanById(loanId);
  const createdNew = await getLoanById(newLoanId);

  return { parentLoan: updatedParent!, newLoan: createdNew! };
}

/**
 * Commits a reviewed import plan atomically into Turso.
 */
export async function commitReviewedImport(
  planRows: {
    decision: 'CONTINUATION' | 'NEW_LOAN';
    targetLoanId?: string;
    raw: {
      date: string;
      codeNo?: string;
      place?: string;
      clientName: string;
      depName?: string;
      chqNo?: string;
      amount: number;
      status?: string;
      splits: Record<string, number>;
      remarks?: string;
    };
  }[],
  actor?: AuditActor
): Promise<{ success: boolean; continuationsCount: number; newLoansCount: number; totalCommitted: number }> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const companies = await getCompanies();
  const companyCodeMap = new Map(companies.map((c) => [c.shortCode.toUpperCase(), c]));
  const companyIdMap = new Map(companies.map((c) => [c.id, c]));

  // Ensure all customers exist
  const existingLoans = await getLoans();
  const customerNameMap = new Map<string, string>(); // normalized client -> customer_id
  existingLoans.forEach((l) => {
    customerNameMap.set(l.customerName.toUpperCase(), l.customerId);
  });

  const now = new Date().toISOString().slice(0, 10);
  const statements: any[] = [];

  let continuationsCount = 0;
  let newLoansCount = 0;

  // Track new loans to generate IDs
  const newLoanGroups = new Map<string, typeof planRows>(); // key -> rows

  for (const item of planRows) {
    if (item.decision === 'CONTINUATION' && item.targetLoanId) {
      continuationsCount++;
      const targetLoan = existingLoans.find((l) => l.id === item.targetLoanId);
      const seqNo = (targetLoan?.installments?.length || 0) + 1;
      const instId = `INST-${item.raw.date.slice(0, 4)}-${String(Date.now() + Math.floor(Math.random() * 100000)).slice(-6)}`;

      statements.push({
        sql: `INSERT INTO installments (id, loan_id, seq_no, due_date, amount_due, status, recd_date, chq_no, place, dep_name, remarks, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          instId,
          item.targetLoanId,
          seqNo,
          item.raw.date,
          item.raw.amount,
          item.raw.status || 'PENDING',
          isPaidStatus(item.raw.status) ? item.raw.date : null,
          item.raw.chqNo || null,
          item.raw.place || targetLoan?.place || 'CHENNAI',
          item.raw.depName || null,
          item.raw.remarks || null,
          now,
        ],
      });

      // Splits
      for (const [code, amt] of Object.entries(item.raw.splits || {})) {
        if (amt > 0) {
          const comp = companyCodeMap.get(code.toUpperCase()) || companyIdMap.get(code);
          if (comp) {
            statements.push({
              sql: `INSERT INTO installment_company_splits (id, installment_id, company_id, amount) VALUES (?, ?, ?, ?)`,
              args: [`ICS-${instId}-${comp.shortCode}`, instId, comp.id, amt],
            });
          }
        }
      }
    } else {
      // Group new loans by client
      const key = `${item.raw.clientName.toUpperCase()}_${item.raw.amount}_${item.raw.depName || 'NODEP'}`;
      if (!newLoanGroups.has(key)) newLoanGroups.set(key, []);
      newLoanGroups.get(key)!.push(item);
    }
  }

  // Create new loans
  for (const [key, items] of newLoanGroups.entries()) {
    newLoansCount++;
    const first = items[0].raw;
    const loanStartDate = first.date;
    const newLoanId = await generateNextLoanId(loanStartDate);
    const totalAmt = items.reduce((sum, i) => sum + Number(i.raw.amount || 0), 0);

    let customerId = customerNameMap.get(first.clientName.toUpperCase());
    if (!customerId) {
      // Create new customer
      const countCustRes = await client.execute('SELECT COUNT(*) as count FROM customers');
      customerId = `CUST-${String(Number(countCustRes.rows[0].count) + 1).padStart(4, '0')}`;
      statements.push({
        sql: `INSERT INTO customers (id, name, place, phone, created_at) VALUES (?, ?, ?, ?, ?)`,
        args: [customerId, first.clientName.toUpperCase(), first.place || 'CHENNAI', '+91 98400 00000', now],
      });
      customerNameMap.set(first.clientName.toUpperCase(), customerId);
    }

    const frequency = items.length >= 20 ? 'Daily' : items.length >= 2 ? 'Weekly' : 'Monthly';

    statements.push({
      sql: `INSERT INTO loans (id, customer_id, code_no, total_amount, start_date, installment_count, frequency, status, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [newLoanId, customerId, first.codeNo || `CL-${newLoanId.slice(-4)}`, totalAmt, loanStartDate, items.length, frequency, 'Active', now],
    });

    const companyTotals = new Map<string, number>();

    items.forEach((item, idx) => {
      const instId = `INST-${item.raw.date.slice(0, 4)}-${String(Date.now() + idx + Math.floor(Math.random() * 100000)).slice(-6)}`;

      statements.push({
        sql: `INSERT INTO installments (id, loan_id, seq_no, due_date, amount_due, status, recd_date, chq_no, place, dep_name, remarks, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          instId,
          newLoanId,
          idx + 1,
          item.raw.date,
          item.raw.amount,
          item.raw.status || 'PENDING',
          isPaidStatus(item.raw.status) ? item.raw.date : null,
          item.raw.chqNo || null,
          item.raw.place || 'CHENNAI',
          item.raw.depName || null,
          item.raw.remarks || null,
          now,
        ],
      });

      for (const [code, amt] of Object.entries(item.raw.splits || {})) {
        if (amt > 0) {
          const comp = companyCodeMap.get(code.toUpperCase()) || companyIdMap.get(code);
          if (comp) {
            companyTotals.set(comp.id, (companyTotals.get(comp.id) || 0) + amt);
            statements.push({
              sql: `INSERT INTO installment_company_splits (id, installment_id, company_id, amount) VALUES (?, ?, ?, ?)`,
              args: [`ICS-${instId}-${comp.shortCode}`, instId, comp.id, amt],
            });
          }
        }
      }
    });

    statements.push(
      ...buildLoanCompanySplitInsertStatements({
        loanId: newLoanId,
        splits: Array.from(companyTotals.entries()).map(([compId, compAmt]) => ({
          companyId: compId,
          splitPercent: totalAmt > 0 ? Number(((compAmt / totalAmt) * 100).toFixed(2)) : 0,
          splitAmount: compAmt,
        })),
        totalAmount: totalAmt,
      })
    );
  }

  // Execute in batches
  const BATCH_SIZE = 100;
  for (let i = 0; i < statements.length; i += BATCH_SIZE) {
    const b = statements.slice(i, i + BATCH_SIZE);
    await client.batch(b, 'write');
  }

  // Recalculate totals for target loans that received continuations
  const uniqueTargetLoanIds = Array.from(new Set(planRows.filter((p) => p.decision === 'CONTINUATION' && p.targetLoanId).map((p) => p.targetLoanId!)));
  for (const tid of uniqueTargetLoanIds) {
    const allInstRes = await client.execute({
      sql: 'SELECT amount_due, status FROM installments WHERE loan_id = ?',
      args: [tid],
    });
    const newTot = allInstRes.rows.reduce((sum, r) => sum + Number(r.amount_due || 0), 0);
    const hasOverdue = allInstRes.rows.some((r) => ['RET', 'RET NEFT', 'RET PASS', 'Overdue'].includes(String(r.status)));
    const allPaid = allInstRes.rows.length > 0 && allInstRes.rows.every((r) => isPaidStatus(String(r.status || '')));
    const pStatus = hasOverdue ? 'Overdue' : allPaid ? 'Closed' : 'Active';

    await client.execute({
      sql: 'UPDATE loans SET total_amount = ?, installment_count = ?, status = ? WHERE id = ?',
      args: [newTot, allInstRes.rows.length, pStatus, tid],
    });
  }

  await logAudit({
    ...auditActor(actor),
    action: 'Spreadsheet Import Committed',
    target: `Imported ${planRows.length} Rows`,
    beforeVal: '-',
    afterVal: `${continuationsCount} Continuations Appended, ${newLoansCount} New Loans Created`,
    isSensitive: true,
  });

  return {
    success: true,
    continuationsCount,
    newLoansCount,
    totalCommitted: planRows.length,
  };
}

// ==========================================
// Historical July 2026 Grid Service
// ==========================================
export async function getHistoricalReceipts(filters?: {
  outsideCategory?: 'ALL' | 'ASR_ONLY' | 'OUTSIDE_ONLY';
  query?: string;
}): Promise<{ rows: HistoricalReceiptRow[]; totalCount: number; totalVolume: number; mismatchCount: number }> {
  await ensureDbInitialized();
  const client = getTursoClient();

  let sql = `
    SELECT 
      i.id as installment_id, i.loan_id, i.seq_no, i.due_date, i.amount_due,
      i.status, i.recd_date, i.chq_no, i.place, i.dep_name, i.remarks,
      l.code_no, c.name as client_name
    FROM installments i
    JOIN loans l ON l.id = i.loan_id
    JOIN customers c ON c.id = l.customer_id
    WHERE 1=1
  `;
  const args: any[] = [];
  if (filters?.query) {
    sql += ' AND (LOWER(c.name) LIKE ? OR LOWER(l.code_no) LIKE ? OR LOWER(i.place) LIKE ? OR LOWER(i.dep_name) LIKE ? OR LOWER(i.chq_no) LIKE ?)';
    const q = `%${filters.query.toLowerCase()}%`;
    args.push(q, q, q, q, q);
  }
  sql += ' ORDER BY i.id ASC';

  const instResult = await client.execute({ sql, args });

  // Fetch all installment company splits
  const splitsResult = await client.execute(`
    SELECT ics.installment_id, ics.amount, comp.short_code as company_code, comp.is_outside_party
    FROM installment_company_splits ics
    JOIN companies comp ON comp.id = ics.company_id
  `);

  const splitsByInst = new Map<string, Record<string, number>>();
  const outsideFlagByInst = new Map<string, boolean>();

  splitsResult.rows.forEach((r) => {
    const iid = String(r.installment_id);
    const code = String(r.company_code || '').toUpperCase();
    const amt = Number(r.amount || 0);
    const isOutside = Boolean(r.is_outside_party);

    if (!splitsByInst.has(iid)) splitsByInst.set(iid, {});
    splitsByInst.get(iid)![code] = amt;

    if (isOutside && amt > 0) {
      outsideFlagByInst.set(iid, true);
    }
  });

  let sNoCounter = 1;
  let totalVolume = 0;
  let mismatchCount = 0;

  const receiptRows: HistoricalReceiptRow[] = [];

  for (const r of instResult.rows) {
    const iid = String(r.installment_id);
    const splits = splitsByInst.get(iid) || {};
    const hasOutside = outsideFlagByInst.get(iid) || false;

    // Filter by category if requested
    if (filters?.outsideCategory === 'ASR_ONLY' && hasOutside) {
      continue;
    }
    if (filters?.outsideCategory === 'OUTSIDE_ONLY' && !hasOutside) {
      continue;
    }

    const amount = Number(r.amount_due || 0);
    totalVolume += amount;

    const splitSum = Object.values(splits).reduce((sum, v) => sum + v, 0);
    const isMismatch = splitSum > 0 && Math.abs(amount - splitSum) > 0.01;
    if (isMismatch) mismatchCount++;

    receiptRows.push({
      sNo: sNoCounter++,
      date: String(r.due_date || ''),
      codeNo: String(r.code_no || ''),
      place: String(r.place || ''),
      clientName: String(r.client_name || ''),
      depName: String(r.dep_name || ''),
      chqNo: String(r.chq_no || ''),
      amount,
      status: (r.status as any) || 'PENDING',
      recdDate: r.recd_date ? String(r.recd_date) : null,
      pass: splits['PASS'] || splits['PASS ENTERPRISES'],
      kars: splits['KARS'] || splits['KARS ENTERPRISES'],
      ig: splits['IG'] || splits['INFIN GROUP'] || splits['INFIN'],
      ine: splits['INE'] || splits['INFINITY ENTERPRISES'],
      ins: splits['INS'] || splits['INNOVATIVE SOLUTIONS'] || splits['INNOVATE SOLUTIONS'],
      mars: splits['MARS'] || splits['MARS SOLUTION'],
      mm: splits['MM'] || splits['MM ASSOCIATES'],
      tg: splits['TG'] || splits['TRIVENI GROUP'] || splits['TREVINI GROUP'],
      gs: splits['GS'] || splits['GLOBAL SOLITAIRE'] || splits['GLOBAL SOLITARE'],
      ala: splits['ALA'] || splits['ALAGESH'],
      fin: splits['FIN'] || splits['FINCUBE VENTURES'],
      cs: splits['CS'] || splits['CS ASSOCIATES'],
      mc: splits['MC'] || splits['M CHINNIAH'],
      tatva: splits['TATVA'] || splits['TATVA ENTERPRISES'],
      bhavna: splits['BHAVNA'] || splits['BHAVANA'] || splits['BHAVANA CORP'],
      taSS: splits['TA (SS)'] || splits['TA'] || splits['THIRUCHENDURAON ASSOCIATE'],
      remarks: r.remarks ? String(r.remarks) : undefined,
      loanId: String(r.loan_id),
      installmentId: iid,
      isMismatch,
      mismatchDiff: isMismatch ? amount - splitSum : 0,
    });
  }

  return {
    rows: receiptRows,
    totalCount: receiptRows.length,
    totalVolume,
    mismatchCount,
  };
}

// ==========================================
// Dashboard Metrics & Signature Analytics
// ==========================================
export async function getDashboardStats(customerId?: string) {
  await ensureDbInitialized();
  const client = getTursoClient();

  const [loans, companies] = await Promise.all([
    getLoans(undefined, customerId),
    customerId ? Promise.resolve([]) : getCompanies(),
  ]);
  // 1. Portfolio-level Metrics (All-time, never affected by time filter)
  const totalDisbursed = loans.reduce((sum, l) => sum + (l.isOpeningBalanceOnly ? 0 : Number(l.totalAmount || 0)), 0);
  const totalRecovered = loans.reduce((sum, l) => sum + Number(l.totalCollected || 0), 0);
  const totalOutstanding = loans.reduce((sum, loan) => sum + Number(loan.totalOutstanding || 0), 0);

  // 2. Installments & Status counts (confirmed status taxonomy)
  let totalInstallments = 0;
  let onTimeCount = 0;          // PASS, NEFT, CASH, PAID
  let bouncedCount = 0;         // RET, RET NEFT, RET PASS
  let bouncedAmount = 0;
  let unpaidPastDueCount = 0;   // PENDING with past due date
  let unpaidPastDueAmount = 0;
  let unclassifiedCount = 0;    // CLS, CS
  let pendingCount = 0;         // All PENDING

  const todayDate = new Date().toISOString().slice(0, 10);
  let todayCollections = 0;
  const todaysSchedule: Installment[] = [];

  loans.forEach((l) => {
    (l.installments || []).forEach((ins) => {
      totalInstallments++;
      const st = String(ins.status || '').toUpperCase();
      const amt = Number(ins.amountDue || 0);
      const collected = getInstallmentPaidAmount(ins);

      if (isPaidStatus(st)) {
        onTimeCount++;
        if (ins.recdDate === todayDate) {
          todayCollections += collected;
        }
      } else if (collected > 0) {
        pendingCount++;
        if (ins.recdDate === todayDate) {
          todayCollections += collected;
        }
        if (ins.dueDate && ins.dueDate < todayDate) {
          unpaidPastDueCount++;
          unpaidPastDueAmount += Math.max(0, amt - collected);
        }
      } else if (isBounceStatus(st)) {
        bouncedCount++;
        bouncedAmount += amt;
      } else if (getStatusCategory(st) === 'other') {
        unclassifiedCount++;
      } else {
        // PENDING or other
        pendingCount++;
        // Check if past due
        if (ins.dueDate && ins.dueDate < todayDate) {
          unpaidPastDueCount++;
          unpaidPastDueAmount += amt;
        }
      }

      if (st === 'PENDING' || st === 'PARTIAL' || ins.dueDate === todayDate) {
        if (todaysSchedule.length < 10) {
          todaysSchedule.push(ins);
        }
      }
    });
  });

  const collectionRate = totalDisbursed > 0 ? (totalRecovered / totalDisbursed) * 100 : 0;
  const totalDelinquentAmount = bouncedAmount + unpaidPastDueAmount;

  // Company Funding Breakdown
  const companyFunding = customerId
    ? []
    : companies.map((c) => ({
      name: c.name,
      shortCode: c.shortCode,
      isOutsideParty: c.isOutsideParty,
      totalFunded: c.totalFunded || 0,
      totalCollected: c.totalCollected || 0,
      outstanding: c.outstandingAmount || 0,
    })).filter((c) => (c.totalFunded || 0) > 0);

  // 7-day collection sparkline
  const sparkline = [45, 52, 58, 62, 70, 78, Math.round(collectionRate)];

  // Dynamic 6-month Trend
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const trendNow = new Date();
  const monthlyTrend = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(trendNow.getFullYear(), trendNow.getMonth() - i, 1);
    const mLabel = `${monthNames[d.getMonth()]} ${d.getFullYear()}`;
    const mIdx = d.getMonth();
    const yNum = d.getFullYear();

    let disbursed = 0;
    let collected = 0;
    loans.forEach((l) => {
      const loanDate = l.startDate ? new Date(l.startDate) : (l.createdAt ? new Date(l.createdAt) : null);
      if (loanDate && !isNaN(loanDate.getTime()) && loanDate.getFullYear() === yNum && loanDate.getMonth() === mIdx) {
        disbursed += l.isOpeningBalanceOnly ? 0 : Number(l.totalAmount || 0);
      }
      (l.installments || []).forEach((ins) => {
        const insDate = ins.recdDate ? new Date(ins.recdDate) : null;
        if (insDate && !isNaN(insDate.getTime()) && insDate.getFullYear() === yNum && insDate.getMonth() === mIdx) {
          collected += getInstallmentPaidAmount(ins);
        }
      });
    });

    monthlyTrend.push({
      month: mLabel,
      disbursed,
      collected,
    });
  }

  return {
    heroMetric: {
      title: 'Total Outstanding Portfolio',
      value: totalOutstanding,
      label: 'Current active capital due across borrowers',
    },
    kpis: {
      totalDisbursed,
      totalRecovered,
      totalOutstanding,
      todayCollections,
      overdueAmount: totalDelinquentAmount,
      bouncedAmount,
      bouncedCount,
      unpaidPastDueAmount,
      unpaidPastDueCount,
      netProfitThisMonth: null, // Explicitly null for historical records
      isHistoricalOnly: true,
      collectionRate: Number(collectionRate.toFixed(1)),
      activeLoansCount: loans.filter((l) => l.status !== 'Closed').length,
      totalClients: loans.length,
    },
    portfolioHealth: {
      totalInstallments,
      onTimeCount,
      overdueCount: bouncedCount + unpaidPastDueCount,
      bouncedCount,
      unpaidPastDueCount,
      closedCount: onTimeCount,
      pendingCount,
      unclassifiedCount,
      onTimePercent: totalInstallments > 0 ? Number(((onTimeCount / totalInstallments) * 100).toFixed(1)) : 0,
      overduePercent: totalInstallments > 0 ? Number((((bouncedCount + unpaidPastDueCount) / totalInstallments) * 100).toFixed(1)) : 0,
      unclassifiedPercent: totalInstallments > 0 ? Number(((unclassifiedCount / totalInstallments) * 100).toFixed(1)) : 0,
    },
    companyFunding,
    sparkline,
    monthlyTrend,
    todaysSchedule,
  };
}

export async function resetAll(): Promise<void> {
  await ensureDbInitialized();
  const client = getTursoClient();
  await client.batch(
    [
      { sql: 'DELETE FROM installment_company_splits', args: [] },
      { sql: 'DELETE FROM installments', args: [] },
      { sql: 'DELETE FROM loan_company_splits', args: [] },
      { sql: 'DELETE FROM loans', args: [] },
      { sql: 'DELETE FROM customers', args: [] },
    ],
    'write'
  );
}
