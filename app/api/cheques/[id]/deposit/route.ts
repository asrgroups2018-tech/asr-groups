import { NextRequest, NextResponse } from 'next/server';
import { markChequeDeposited } from '@/lib/server/cheques';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { getChequeById } from '@/lib/server/cheques';
import { queueMutationForApproval } from '@/lib/server/approvalWorkflow';

export const dynamic = 'force-dynamic';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await context.params;
    let depositedAt: string | undefined;
    let confirmedAmount: number | undefined;
    let followUpDate: string | undefined;

    try {
      const body = await request.json();
      depositedAt = body?.depositedAt;
      if (body?.confirmedAmount !== undefined && body?.confirmedAmount !== null) {
        confirmedAmount = Number(body.confirmedAmount);
      }
      if (typeof body?.followUpDate === 'string' && body.followUpDate.trim()) {
        followUpDate = body.followUpDate.trim();
      }
    } catch {
      // Body is optional
    }

    const existing = await getChequeById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Cheque not found.' }, { status: 404 });
    }
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Cheque Deposit',
      title: `Deposit cheque: #${existing.chequeNumber} (${existing.loanCodeNo || existing.loanId || existing.customerName})`,
      entityType: 'cheque',
      entityId: id,
      amount: confirmedAmount !== undefined && confirmedAmount > 0 ? confirmedAmount : existing.amount,
      beforePayload: existing,
      proposedPayload: { chequeId: id, depositedAt, confirmedAmount, followUpDate },
    });
    if (queued) return queued;

    const updated = await markChequeDeposited(id, depositedAt, auth.user, confirmedAmount, followUpDate);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Cheque not found or update failed' }, { status: 404 });
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    console.error('Error marking cheque deposited:', err);
    const msg = err instanceof Error ? err.message : String(err || 'Could not deposit cheque');
    const isValidation =
      msg.includes('mismatch') ||
      msg.includes('already deposited') ||
      msg.includes('missing') ||
      msg.includes('pending amount') ||
      msg.includes('exceeds') ||
      msg.includes('Follow-up') ||
      msg.includes('greater than');
    return NextResponse.json({ success: false, error: msg }, { status: isValidation ? 400 : 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return POST(request, context);
}
