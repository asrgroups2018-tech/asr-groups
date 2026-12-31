import { getTursoClient } from './turso';
import { initializeSchema } from './schema';
import { AuditActor, Cheque, ChequeActor, ChequeStatus } from '@/lib/types';
import { logAudit } from './administration';
import { updateLoanInstallment } from './loans';
import { isPaidStatus } from '@/lib/utils/statusMapping';
import { randomUUID } from 'node:crypto';

let schemaInitialized = false;

async function ensureDbInitialized() {
  if (schemaInitialized) return;
  const client = getTursoClient();
  try {
    await initializeSchema(client);
    schemaInitialized = true;
  } catch (err) {
    console.error('Turso Schema initialization warning:', err);
  }
}

export function mapChequeRow(row: any): Cheque {
  const mapActor = (prefix: 'created_by' | 'deposited_by'): ChequeActor | null => {
    if (!row[`${prefix}_id`] && !row[`${prefix}_name`] && !row[`${prefix}_email`]) return null;
    return {
      id: String(row[`${prefix}_id`] || ''),
      name: String(row[`${prefix}_name`] || ''),
      email: String(row[`${prefix}_email`] || ''),
    };
  };

  return {
    id: String(row.id),
    chequeNumber: String(row.cheque_number || ''),
    customerId: row.customer_id ? String(row.customer_id) : null,
    customerName: String(row.customer_name || ''),
    amount: Number(row.amount || 0),
    depositDate: String(row.deposit_date || ''),
    status: (row.status as ChequeStatus) || 'Pending',
    depositedAt: row.deposited_at ? String(row.deposited_at) : null,
    createdBy: mapActor('created_by'),
    depositedBy: mapActor('deposited_by'),
    createdAt: String(row.created_at || ''),
  };
}

function mapLoanInstallmentToCheque(
  row: any,
  depositActors: Map<string, ChequeActor>,
  loanSplitsMap: Map<string, NonNullable<Cheque['loanSplits']>>,
  instSplitsMap: Map<string, Record<string, number>>
): Cheque {
  const instId = String(row.inst_id);
  const loanId = String(row.loan_id);
  const emiAmount = Math.max(0, Number(row.amount_due || 0));
  const rawPaid = Math.max(Number(row.paid_amount || 0), Number(row.payments_sum || 0));
  const paidAmount = Math.min(emiAmount, Math.max(0, rawPaid));
  const remainingAmount = Math.max(0, emiAmount - paidAmount);
  const instStatus = String(row.inst_status || 'Pending');
  const isSettled = isPaidStatus(instStatus) || (emiAmount > 0 && paidAmount >= emiAmount);
  const depositDate = String(row.deposit_date || row.due_date || '').trim();
  const depositedAt = isSettled ? String(row.recd_date || row.deposit_date || row.due_date || '').trim() || null : null;
  const depositedBy = isSettled ? depositActors.get(instId) || null : null;

  return {
    id: instId,
    installmentId: instId,
    loanId,
    loanCodeNo: row.loan_code_no ? String(row.loan_code_no) : null,
    loanTotalAmount: row.loan_total_amount != null ? Number(row.loan_total_amount || 0) : null,
    seqNo: Number(row.seq_no || 0),
    dueDate: String(row.due_date || ''),
    emiAmount,
    paidAmount,
    remainingAmount,
    installmentStatus: instStatus,
    loanSplits: loanSplitsMap.get(loanId) || [],
    companySplits: instSplitsMap.get(instId) || {},
    chequeNumber: String(row.chq_no || '').trim(),
    customerId: row.customer_id ? String(row.customer_id) : null,
    customerName: String(row.customer_name || ''),
    customerCodeNo: row.customer_code_no ? String(row.customer_code_no) : null,
    customerPlace: row.customer_place ? String(row.customer_place) : null,
    amount: isSettled ? emiAmount : remainingAmount > 0 ? remainingAmount : emiAmount,
    depositDate,
    followUpDate: row.follow_up_date ? String(row.follow_up_date).trim() || null : null,
    status: isSettled ? 'Deposited' : 'Pending',
    depositedAt,
    createdBy: null,
    depositedBy,
    createdAt: String(row.created_at || ''),
  };
}

async function fetchChequeSplitMaps(client: ReturnType<typeof getTursoClient>) {
  const loanSplitsMap = new Map<string, NonNullable<Cheque['loanSplits']>>();
  const instSplitsMap = new Map<string, Record<string, number>>();
  try {
    const [lcsRes, icsRes] = await Promise.all([
      client.execute(`
        SELECT lcs.id, lcs.loan_id, lcs.company_id, lcs.split_percent, lcs.split_amount,
               co.short_code, co.name AS company_name, co.is_outside_party
        FROM loan_company_splits lcs
        JOIN companies co ON co.id = lcs.company_id
        ORDER BY lcs.split_amount DESC, co.short_code ASC
      `),
      client.execute(`
        SELECT ics.installment_id, ics.amount, co.short_code
        FROM installment_company_splits ics
        JOIN companies co ON co.id = ics.company_id
        ORDER BY co.short_code ASC
      `),
    ]);

    for (const r of lcsRes.rows) {
      const lid = String(r.loan_id);
      const list = loanSplitsMap.get(lid) || [];
      list.push({
        id: String(r.id),
        companyId: String(r.company_id),
        companyCode: String(r.short_code || ''),
        companyName: String(r.company_name || r.short_code || ''),
        splitPercent: Number(r.split_percent || 0),
        splitAmount: Number(r.split_amount || 0),
        isOutsideParty: Boolean(r.is_outside_party),
      });
      loanSplitsMap.set(lid, list);
    }

    for (const r of icsRes.rows) {
      const iid = String(r.installment_id);
      const code = String(r.short_code || '');
      if (!code) continue;
      const obj = instSplitsMap.get(iid) || {};
      obj[code] = Number(r.amount || 0);
      instSplitsMap.set(iid, obj);
    }
  } catch {
    // Non-fatal split lookup
  }
  return { loanSplitsMap, instSplitsMap };
}

async function fetchDepositActorMap(client: ReturnType<typeof getTursoClient>): Promise<Map<string, ChequeActor>> {
  const actorMap = new Map<string, ChequeActor>();
  try {
    const res = await client.execute(`
      SELECT a.target, a.actor_id, a.actor_name, u.email AS actor_email
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.actor_id
      WHERE a.action = 'Deposited Cheque'
      ORDER BY a.timestamp DESC
    `);
    for (const r of res.rows) {
      const target = String(r.target || '');
      const match = target.match(/\[INST:([^\]]+)\]/);
      if (match?.[1] && !actorMap.has(match[1])) {
        actorMap.set(match[1], {
          id: String(r.actor_id || ''),
          name: String(r.actor_name || ''),
          email: String(r.actor_email || ''),
        });
      }
    }
  } catch {
    // Non-fatal; audit actor enrichment is optional
  }
  return actorMap;
}

const LOAN_CHEQUE_SELECT = `
  SELECT
    i.id AS inst_id,
    i.loan_id,
    i.seq_no,
    i.row_type,
    i.due_date,
    i.amount_due,
    i.paid_amount,
    i.status AS inst_status,
    i.recd_date,
    i.follow_up_date,
    i.chq_no,
    i.payment_through,
    i.deposit_date,
    i.remarks,
    i.created_at,
    l.code_no AS loan_code_no,
    l.total_amount AS loan_total_amount,
    l.customer_id,
    l.status AS loan_status,
    c.name AS customer_name,
    c.code_no AS customer_code_no,
    c.place AS customer_place,
    COALESCE(ip.sum_paid, 0) AS payments_sum
  FROM installments i
  JOIN loans l ON l.id = i.loan_id
  JOIN customers c ON c.id = l.customer_id
  LEFT JOIN (
    SELECT installment_id, SUM(amount) AS sum_paid
    FROM installment_payments
    GROUP BY installment_id
  ) ip ON ip.installment_id = i.id
  WHERE (
    UPPER(TRIM(COALESCE(i.payment_through, ''))) = 'CHEQUE'
    OR (COALESCE(TRIM(i.chq_no), '') != '' AND UPPER(TRIM(COALESCE(i.payment_through, ''))) IN ('', 'CHEQUE'))
  )
`;

export async function getCheques(filters?: {
  status?: string;
  query?: string;
  startDate?: string;
  endDate?: string;
}): Promise<Cheque[]> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const [res, depositActors, splits] = await Promise.all([
    client.execute(`${LOAN_CHEQUE_SELECT} ORDER BY COALESCE(NULLIF(TRIM(i.deposit_date), ''), i.due_date) ASC, i.seq_no ASC, i.id ASC`),
    fetchDepositActorMap(client),
    fetchChequeSplitMaps(client),
  ]);

  let list = res.rows.map((row) =>
    mapLoanInstallmentToCheque(row, depositActors, splits.loanSplitsMap, splits.instSplitsMap)
  );

  if (filters?.status && filters.status !== 'ALL') {
    list = list.filter((c) => c.status === filters.status);
  }
  if (filters?.startDate) {
    list = list.filter((c) => c.depositDate && c.depositDate >= filters.startDate!);
  }
  if (filters?.endDate) {
    list = list.filter((c) => c.depositDate && c.depositDate <= filters.endDate!);
  }
  if (filters?.query) {
    const q = filters.query.toLowerCase();
    list = list.filter(
      (c) =>
        c.chequeNumber.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        (c.loanCodeNo || '').toLowerCase().includes(q) ||
        (c.loanId || '').toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
    );
  }

  return list;
}

export async function getChequeById(id: string): Promise<Cheque | null> {
  await ensureDbInitialized();
  const client = getTursoClient();
  const [res, depositActors, splits] = await Promise.all([
    client.execute({
      sql: `${LOAN_CHEQUE_SELECT} AND LOWER(i.id) = LOWER(?) LIMIT 1`,
      args: [id.trim()],
    }),
    fetchDepositActorMap(client),
    fetchChequeSplitMaps(client),
  ]);
  if (res.rows.length === 0) return null;
  return mapLoanInstallmentToCheque(res.rows[0], depositActors, splits.loanSplitsMap, splits.instSplitsMap);
}

export async function updateChequeDetails(
  id: string,
  updates: { chequeNumber?: string; depositDate?: string },
  actor: AuditActor
): Promise<Cheque | null> {
  await ensureDbInitialized();
  const existing = await getChequeById(id);
  if (!existing) return null;

  const nextChqNo = updates.chequeNumber !== undefined ? updates.chequeNumber.trim() : existing.chequeNumber;
  const nextDepositDate = updates.depositDate !== undefined ? updates.depositDate.trim() : existing.depositDate;

  if (existing.status === 'Deposited' && !nextChqNo) {
    throw new Error('Cheque number cannot be removed from an already deposited cheque.');
  }

  const updated = await updateLoanInstallment(
    existing.id,
    {
      chqNo: nextChqNo,
      depositDate: nextDepositDate || null,
      paymentThrough: 'Cheque',
    },
    actor
  );

  if (!updated) {
    throw new Error('Failed to update cheque details on the linked loan installment.');
  }

  await logAudit({
    actorId: actor.id,
    actorName: actor.name,
    actorRoleId: actor.primaryRoleId,
    action: 'Updated Installment',
    target: `Cheque ${nextChqNo ? `#${nextChqNo}` : 'Unnumbered'} (${existing.customerName} · ${existing.loanCodeNo || existing.loanId} EMI #${existing.seqNo})`,
    beforeVal: `Chq: ${existing.chequeNumber || 'Missing'}, Deposit Date: ${existing.depositDate || '—'}`,
    afterVal: `Chq: ${nextChqNo || 'Missing'}, Deposit Date: ${nextDepositDate || '—'}`,
    isSensitive: false,
  });

  return await getChequeById(existing.id);
}

export async function createCheque(data: {
  chequeNumber: string;
  customerId?: string | null;
  customerName: string;
  amount: number;
  depositDate: string;
}, actor: AuditActor): Promise<Cheque> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const chequeNum = data.chequeNumber.trim();
  const custName = data.customerName.trim().toUpperCase();
  const amt = Number(data.amount) || 0;
  const depDate = data.depositDate.trim();

  if (!chequeNum) throw new Error('Cheque number is required.');
  if (!custName) throw new Error('Customer name is required.');
  if (amt <= 0) throw new Error('Amount must be greater than 0.');
  if (!depDate) throw new Error('Date to deposit is required.');

  const now = new Date().toISOString();
  const year = depDate.slice(0, 4) || String(new Date().getUTCFullYear());
  const id = `CHQ-${year}-${randomUUID()}`;

  await logAudit({
    actorId: actor.id,
    actorName: actor.name,
    actorRoleId: actor.primaryRoleId,
    action: 'Logged Cheque',
    target: `Cheque ${chequeNum} (${custName})`,
    beforeVal: '-',
    afterVal: `Amount: ₹${amt.toLocaleString('en-IN')}, Date to Deposit: ${depDate}`,
    isSensitive: false,
  });

  // Cheques are managed dynamically inside Loan installments.
  return {
    id,
    chequeNumber: chequeNum,
    customerId: data.customerId || null,
    customerName: custName,
    amount: amt,
    depositDate: depDate,
    status: 'Pending',
    depositedAt: null,
    createdBy: { id: actor.id, name: actor.name, email: actor.email || '' },
    depositedBy: null,
    createdAt: now,
  };
}

export async function markChequeDeposited(
  id: string,
  depositedAt: string | undefined,
  actor: AuditActor,
  confirmedAmount?: number,
  followUpDate?: string | null
): Promise<Cheque | null> {
  await ensureDbInitialized();
  const existing = await getChequeById(id);
  if (!existing) return null;

  if (existing.status === 'Deposited') {
    throw new Error(`Cheque #${existing.chequeNumber || existing.id} is already deposited and cleared in the loan.`);
  }
  if (!existing.chequeNumber.trim()) {
    throw new Error('Cheque number is missing on this EMI. Please enter the cheque number in the Loan Spreadsheet first.');
  }

  const expectedAmt = Math.round(Number(existing.amount || 0));
  if (expectedAmt <= 0) {
    throw new Error('No pending amount remains on this cheque / EMI.');
  }

  const depositAmt =
    confirmedAmount !== undefined && confirmedAmount !== null && !Number.isNaN(Number(confirmedAmount))
      ? Math.round(Number(confirmedAmount))
      : expectedAmt;

  if (depositAmt <= 0) {
    throw new Error('Confirmed bank amount must be greater than ₹0.');
  }
  if (depositAmt > expectedAmt) {
    throw new Error(
      `Amount exceeds remaining balance: ₹${depositAmt.toLocaleString('en-IN')} entered, pending cheque balance is ₹${expectedAmt.toLocaleString('en-IN')}.`
    );
  }

  const isPartial = depositAmt < expectedAmt;
  const cleanFollowUp = followUpDate ? String(followUpDate).trim() : '';
  if (isPartial && !cleanFollowUp) {
    throw new Error('Follow-up date is required when recording a partial cheque payment.');
  }

  const actualDepositedAt = depositedAt?.trim() || new Date().toISOString().slice(0, 10);
  const remainingAfter = Math.max(0, expectedAmt - depositAmt);

  const updatedInst = await updateLoanInstallment(
    existing.id,
    isPartial
      ? {
          addPaymentAmount: depositAmt,
          recdDate: actualDepositedAt,
          followUpDate: cleanFollowUp,
          paymentThrough: 'Cheque',
          chqNo: existing.chequeNumber,
          remarks: `Partial Cheque #${existing.chequeNumber}: ₹${depositAmt.toLocaleString('en-IN')} (${actualDepositedAt}) · Follow-up: ${cleanFollowUp}`,
        }
      : {
          status: 'Cleared',
          addPaymentAmount: expectedAmt,
          recdDate: actualDepositedAt,
          followUpDate: null,
          depositDate: actualDepositedAt,
          paymentThrough: 'Cheque',
          chqNo: existing.chequeNumber,
          remarks: `Cheque #${existing.chequeNumber} deposited (${actualDepositedAt})`,
        },
    actor
  );

  if (!updatedInst) {
    throw new Error('Failed to update linked loan installment for this cheque.');
  }

  await logAudit({
    actorId: actor.id,
    actorName: actor.name,
    actorRoleId: actor.primaryRoleId,
    action: 'Deposited Cheque',
    target: `Cheque #${existing.chequeNumber} (${existing.customerName} · ${existing.loanCodeNo || existing.loanId} EMI #${existing.seqNo}) [INST:${existing.id}]`,
    beforeVal: `Pending ₹${expectedAmt.toLocaleString('en-IN')}`,
    afterVal: isPartial
      ? `Partial ₹${depositAmt.toLocaleString('en-IN')} on ${actualDepositedAt} · Balance ₹${remainingAfter.toLocaleString('en-IN')} (Follow-up: ${cleanFollowUp})`
      : `Deposited ₹${expectedAmt.toLocaleString('en-IN')} on ${actualDepositedAt} (Loan EMI Cleared)`,
    isSensitive: false,
  });

  return await getChequeById(existing.id);
}

export async function deleteCheque(id: string, actor: AuditActor): Promise<boolean> {
  await ensureDbInitialized();
  const client = getTursoClient();

  const existing = await getChequeById(id);
  if (!existing) return false;

  if (existing.status === 'Deposited' || (existing.paidAmount || 0) > 0) {
    throw new Error('Cannot remove a cheque that is already deposited or has recorded payments. Edit it inside the Loan Spreadsheet instead.');
  }

  await client.execute({
    sql: `UPDATE installments SET chq_no = NULL, deposit_date = NULL, payment_through = NULL WHERE id = ?`,
    args: [existing.id],
  });

  await logAudit({
    actorId: actor.id,
    actorName: actor.name,
    actorRoleId: actor.primaryRoleId,
    action: 'Deleted Cheque',
    target: `Cheque #${existing.chequeNumber || 'Unnumbered'} (${existing.customerName} · ${existing.loanCodeNo || existing.loanId} EMI #${existing.seqNo})`,
    beforeVal: `Cheque ₹${existing.amount.toLocaleString('en-IN')}, Status: ${existing.status}`,
    afterVal: 'Cheque details cleared from pending EMI',
    isSensitive: true,
  });

  return true;
}

export async function getChequeStats(): Promise<{
  totalCheques: number;
  pendingCount: number;
  depositedCount: number;
  totalPendingAmount: number;
  totalDepositedAmount: number;
  nearestUpcomingDate: string | null;
}> {
  const all = await getCheques();

  let pendingCount = 0;
  let depositedCount = 0;
  let totalPendingAmount = 0;
  let totalDepositedAmount = 0;
  let nearestUpcomingDate: string | null = null;

  all.forEach((chq) => {
    if (chq.status === 'Pending') {
      pendingCount++;
      totalPendingAmount += chq.amount;
      if (chq.depositDate && (!nearestUpcomingDate || chq.depositDate < nearestUpcomingDate)) {
        nearestUpcomingDate = chq.depositDate;
      }
    } else {
      depositedCount++;
      totalDepositedAmount += chq.amount;
    }
  });

  return {
    totalCheques: all.length,
    pendingCount,
    depositedCount,
    totalPendingAmount,
    totalDepositedAmount,
    nearestUpcomingDate,
  };
}
