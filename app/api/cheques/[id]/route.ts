import { NextRequest, NextResponse } from 'next/server';
import * as chequeServer from '@/lib/server/cheques';
import { updateLoanInstallment } from '@/lib/server/loans';
import { logAudit } from '@/lib/server/administration';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { queueMutationForApproval } from '@/lib/server/approvalWorkflow';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await context.params;
    const cheque = await chequeServer.getChequeById(id);
    if (!cheque) {
      return NextResponse.json({ success: false, error: 'Cheque not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: cheque });
  } catch (err: unknown) {
    console.error('Error fetching cheque:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to fetch cheque' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const existing = await chequeServer.getChequeById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Cheque not found.' }, { status: 404 });
    }

    const chequeNumber = typeof body.chequeNumber === 'string' ? body.chequeNumber.trim() : undefined;
    const depositDate = typeof body.depositDate === 'string' ? body.depositDate.trim() : undefined;
    if (chequeNumber === undefined && depositDate === undefined) {
      return NextResponse.json({ success: false, error: 'Nothing to update.' }, { status: 400 });
    }

    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Collection Correction',
      title: `Update cheque: ${chequeNumber ? `#${chequeNumber}` : existing.customerName} (${existing.loanCodeNo || existing.loanId} EMI #${existing.seqNo})`,
      entityType: 'cheque',
      entityId: id,
      amount: existing.amount,
      beforePayload: existing,
      proposedPayload: {
        installmentId: id,
        updates: {
          ...(chequeNumber !== undefined ? { chqNo: chequeNumber } : {}),
          ...(depositDate !== undefined ? { depositDate } : {}),
          paymentThrough: 'Cheque',
        },
      },
    });
    if (queued) return queued;

    if (typeof chequeServer.updateChequeDetails === 'function') {
      const updated = await chequeServer.updateChequeDetails(id, { chequeNumber, depositDate }, auth.user);
      return NextResponse.json({ success: true, data: updated });
    }

    const nextChqNo = chequeNumber !== undefined ? chequeNumber : existing.chequeNumber;
    const nextDepositDate = depositDate !== undefined ? depositDate : existing.depositDate;
    if (existing.status === 'Deposited' && !nextChqNo) {
      return NextResponse.json(
        { success: false, error: 'Cheque number cannot be removed from an already deposited cheque.' },
        { status: 400 }
      );
    }
    const instUpdated = await updateLoanInstallment(
      existing.id,
      { chqNo: nextChqNo, depositDate: nextDepositDate || null, paymentThrough: 'Cheque' },
      auth.user
    );
    if (!instUpdated) {
      return NextResponse.json({ success: false, error: 'Failed to update linked loan installment.' }, { status: 500 });
    }
    await logAudit({
      actorId: auth.user.id,
      actorName: auth.user.name,
      actorRoleId: auth.user.primaryRoleId,
      action: 'Updated Installment',
      target: `Cheque ${nextChqNo ? `#${nextChqNo}` : 'Unnumbered'} (${existing.customerName} · ${existing.loanCodeNo || existing.loanId} EMI #${existing.seqNo})`,
      beforeVal: `Chq: ${existing.chequeNumber || 'Missing'}, Deposit Date: ${existing.depositDate || '—'}`,
      afterVal: `Chq: ${nextChqNo || 'Missing'}, Deposit Date: ${nextDepositDate || '—'}`,
      isSensitive: false,
    });
    const refreshed = await chequeServer.getChequeById(id);
    return NextResponse.json({ success: true, data: refreshed });
  } catch (err: unknown) {
    console.error('Error updating cheque details:', err);
    const msg = err instanceof Error ? err.message : 'Could not update cheque details';
    return NextResponse.json({ success: false, error: msg }, { status: msg.includes('cannot') ? 400 : 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await context.params;
    const existing = await chequeServer.getChequeById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Cheque not found.' }, { status: 404 });
    }
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Cheque Deletion',
      title: `Delete cheque: ${existing.chequeNumber}`,
      entityType: 'cheque',
      entityId: id,
      amount: existing.amount,
      beforePayload: existing,
      proposedPayload: { chequeId: id },
    });
    if (queued) return queued;
    const success = await chequeServer.deleteCheque(id, auth.user);
    return NextResponse.json({ success });
  } catch (err: unknown) {
    console.error('Error deleting cheque:', err);
    const msg = err instanceof Error ? err.message : 'Could not remove cheque';
    return NextResponse.json({ success: false, error: msg }, { status: msg.includes('Cannot remove') ? 400 : 500 });
  }
}
