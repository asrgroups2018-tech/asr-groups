import { NextRequest, NextResponse } from 'next/server';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { createManualReceipt, deleteManualReceipt, getManualReceipts, updateManualReceipt } from '@/lib/server/manualReceipts';
import { getAssignedPartnerLoans } from '@/lib/server/partnerScope';

export async function GET(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const receipts = await getManualReceipts();
    if (auth.user.partnerCompanyId) {
      const scoped = await getAssignedPartnerLoans(auth.user);
      if (!scoped) return NextResponse.json({ success: false, error: 'The assigned partner company is unavailable.' }, { status: 404 });
      const loanIds = new Set(scoped.loans.map((loan) => loan.id));
      return NextResponse.json({ success: true, data: receipts.filter((receipt) => receipt.loanId && loanIds.has(receipt.loanId)) });
    }
    return NextResponse.json({ success: true, data: receipts });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load saved receipts.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const receipt = await createManualReceipt(body, auth.user);
    return NextResponse.json({ success: true, data: receipt }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to save receipt.';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) return NextResponse.json({ success: false, error: 'Receipt id is required.' }, { status: 400 });
    const receipt = await updateManualReceipt(id, body, auth.user);
    return NextResponse.json({ success: true, data: receipt });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to update receipt.';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const id = String(request.nextUrl.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ success: false, error: 'Receipt id is required.' }, { status: 400 });
    await deleteManualReceipt(id, auth.user);
    return NextResponse.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to delete receipt.';
    return NextResponse.json({ success: false, error: message }, { status: 400 });
  }
}
