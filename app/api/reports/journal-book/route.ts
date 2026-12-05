import { NextRequest, NextResponse } from 'next/server';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { createJournalVoucher, deleteJournalVoucher, getJournalBook, updateJournalVoucher } from '@/lib/server/journalBook';

export async function GET(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const data = await getJournalBook(auth.user, {
      fromDate: searchParams.get('fromDate') || '',
      toDate: searchParams.get('toDate') || '',
    });
    return NextResponse.json({ success: true, data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to load Journal Book.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  if (auth.user.partnerCompanyId) return NextResponse.json({ success: false, error: 'Partner accounts have read-only access.' }, { status: 403 });
  try {
    const data = await createJournalVoucher(await request.json(), auth.user);
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to create journal voucher.' }, { status: 400 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  if (auth.user.partnerCompanyId) return NextResponse.json({ success: false, error: 'Partner accounts have read-only access.' }, { status: 403 });
  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) return NextResponse.json({ success: false, error: 'Journal voucher id is required.' }, { status: 400 });
    const data = await updateJournalVoucher(id, body, auth.user);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to update journal voucher.' }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  if (auth.user.partnerCompanyId) return NextResponse.json({ success: false, error: 'Partner accounts have read-only access.' }, { status: 403 });
  try {
    const id = String(request.nextUrl.searchParams.get('id') || '').trim();
    if (!id) return NextResponse.json({ success: false, error: 'Journal voucher id is required.' }, { status: 400 });
    await deleteJournalVoucher(id, auth.user);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to delete journal voucher.' }, { status: 400 });
  }
}
