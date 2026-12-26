import { NextRequest, NextResponse } from 'next/server';
import { updateLoanInstallment } from '@/lib/server/loans';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { queueMutationForApproval } from '@/lib/server/approvalWorkflow';

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ installmentId: string }> }
) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const { installmentId } = await context.params;
    const body = await req.json();
    const { status, recdDate, followUpDate, amountDue, paidAmount, addPaymentAmount, payments, dueDate, paymentThrough, chqNo, depositDate, registerCode, borrowerCode, depName, place, remarks, companySplits } = body;

    if (!installmentId) {
      return NextResponse.json(
        { success: false, error: 'Installment ID is required.' },
        { status: 400 }
      );
    }

    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Collection Correction',
      title: `Update installment: ${installmentId}`,
      entityType: 'historical_receipt',
      entityId: installmentId,
      beforePayload: null,
      proposedPayload: { installmentId, updates: { status, recdDate, followUpDate, amountDue, paidAmount, addPaymentAmount, payments, dueDate, paymentThrough, chqNo, depositDate, registerCode, borrowerCode, depName, place, remarks, companySplits } },
    });
    if (queued) return queued;

    const updated = await updateLoanInstallment(installmentId, {
      status,
      recdDate,
      followUpDate,
      amountDue: amountDue !== undefined ? Number(amountDue) : undefined,
      paidAmount: paidAmount !== undefined ? Number(paidAmount) : undefined,
      addPaymentAmount: addPaymentAmount !== undefined ? Number(addPaymentAmount) : undefined,
      payments: Array.isArray(payments) ? payments : undefined,
      dueDate,
      paymentThrough,
      chqNo,
      depositDate,
      registerCode,
      borrowerCode,
      depName,
      place,
      remarks,
      companySplits,
    }, auth.user);

    if (!updated) {
      return NextResponse.json(
        { success: false, error: 'Installment not found.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Server error' }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ installmentId: string }> }
) {
  return PATCH(req, context);
}
