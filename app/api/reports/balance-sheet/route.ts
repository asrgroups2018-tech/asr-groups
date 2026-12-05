import { NextRequest, NextResponse } from 'next/server';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { createBalanceSheet, getBalanceSheet, getBalanceSheets, parseBalanceSheetPayload, updateBalanceSheet } from '@/lib/server/balanceSheet';
import { getAssignedPartnerCompany } from '@/lib/server/partnerScope';

function scopeDocumentToCompany(document: Awaited<ReturnType<typeof getBalanceSheet>>, companyId: string) {
  return {
    ...document,
    entries: document.entries.filter((entry) => entry.companyId === companyId),
  };
}

export async function GET(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const requested = await getBalanceSheet(searchParams.get('id') || undefined);
    const documents = await getBalanceSheets();
    if (auth.user.partnerCompanyId) {
      const company = await getAssignedPartnerCompany(auth.user);
      if (!company) return NextResponse.json({ success: false, error: 'The assigned partner company is unavailable.' }, { status: 404 });
      return NextResponse.json({
        success: true,
        data: scopeDocumentToCompany(requested, company.id),
        documents: documents.map((document) => scopeDocumentToCompany(document, company.id)),
      });
    }
    return NextResponse.json({ success: true, data: requested, documents });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to load balance sheet.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json().catch(() => ({}));
    return NextResponse.json({ success: true, data: await createBalanceSheet(body, auth.user) });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to create balance sheet.' }, { status: 400 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    const document = parseBalanceSheetPayload(await request.json());
    if (!document) return NextResponse.json({ success: false, error: 'A valid balance sheet document is required.' }, { status: 400 });
    return NextResponse.json({ success: true, data: await updateBalanceSheet(document, auth.user) });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unable to save balance sheet.' }, { status: 500 });
  }
}

