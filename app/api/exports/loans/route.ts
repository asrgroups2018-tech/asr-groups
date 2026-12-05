import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/server/db';
import { authorizeRequest } from '@/lib/server/authorization';
import { getAssignedPartnerLoans } from '@/lib/server/partnerScope';

export async function GET(request: NextRequest) {
  const auth = await authorizeRequest(request, 'loans', 'export');
  if (!auth.ok) return auth.response;

  try {
    if (auth.user.partnerCompanyId) {
      const scoped = await getAssignedPartnerLoans(auth.user, request.nextUrl.searchParams.get('q') || undefined);
      if (!scoped) return NextResponse.json({ success: false, error: 'The assigned partner company is unavailable.' }, { status: 404 });
      return NextResponse.json({ success: true, data: scoped.loans }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const loans = await db.getLoans(request.nextUrl.searchParams.get('q') || undefined);
    return NextResponse.json({ success: true, data: loans }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to prepare the export.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
