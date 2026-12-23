import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/server/db';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { queueMutationForApproval } from '@/lib/server/approvalWorkflow';
import { getAssignedPartnerCompany } from '@/lib/server/partnerScope';

export async function GET(request: NextRequest) {
  const auth = await authorizeRouteRequest(request);
  if (!auth.ok) return auth.response;
  try {
    if (auth.user.partnerCompanyId) {
      const company = await getAssignedPartnerCompany(auth.user);
      return NextResponse.json({ success: true, data: company ? [company] : [] });
    }
    const companies = await db.getCompanies();
    return NextResponse.json({ success: true, data: companies });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unable to load companies.' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const name = body.name || body.companyName;
    const shortCode = body.shortCode || body.code || name;

    if (!name || !shortCode) {
      return NextResponse.json(
        { success: false, error: 'Company Name and Short Code are required.' },
        { status: 400 }
      );
    }
    const openingBalance = body.openingBalance === '' || body.openingBalance === null || body.openingBalance === undefined
      ? 0
      : Number(body.openingBalance);
    if (!Number.isFinite(openingBalance) || openingBalance < 0) {
      return NextResponse.json(
        { success: false, error: 'Opening Balance must be a valid non-negative amount.' },
        { status: 400 }
      );
    }
    const openingBalanceType: 'DEBIT' | 'CREDIT' =
      body.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT';
    const proposedPayload = {
      name,
      shortCode,
      isOutsideParty: !!body.isOutsideParty,
      openingBalance,
      openingBalanceType,
      gstNumber: body.gstNumber,
      ownerName: body.ownerName,
      phoneCountryCode: body.phoneCountryCode,
      phone: body.phone,
      address: body.address,
      aadhaarNumber: body.aadhaarNumber,
      panNumber: body.panNumber,
      bankAccountName: body.bankAccountName,
      bankName: body.bankName,
      bankBranch: body.bankBranch,
      bankAccountNumber: body.bankAccountNumber,
      ifscCode: body.ifscCode,
      micrCode: body.micrCode,
      upiId: body.upiId,
      extraBankAccounts: body.extraBankAccounts,
      notes: body.notes,
    };
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Company Creation',
      title: `Create company: ${shortCode}`,
      entityType: 'company',
      entityId: 'PENDING',
      beforePayload: null,
      proposedPayload,
    });
    if (queued) return queued;
    const created = await db.createCompany(proposedPayload, auth.user);
    return NextResponse.json({ success: true, data: created });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unable to create company.' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Company ID is required' }, { status: 400 });
    }
    const existing = await db.getCompanyById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Company not found.' }, { status: 404 });
    }
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Company Deletion',
      title: `Delete company: ${existing.name}`,
      entityType: 'company',
      entityId: id,
      beforePayload: existing,
      proposedPayload: { companyId: id },
    });
    if (queued) return queued;
    const deleted = await db.deleteCompany(id, auth.user);
    return NextResponse.json({ success: true, data: { id, deleted } });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unable to delete company.' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return NextResponse.json({ success: false, error: 'Company ID is required.' }, { status: 400 });
    }
    const existing = await db.getCompanyById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Company not found.' }, { status: 404 });
    }

    const updates = body.updates || body;
    if (Object.prototype.hasOwnProperty.call(updates, 'name') && !String(updates.name || '').trim()) {
      return NextResponse.json({ success: false, error: 'Company Name cannot be empty.' }, { status: 400 });
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'shortCode')) {
      const nextCode = String(updates.shortCode || '').trim().toUpperCase();
      if (!nextCode) {
        return NextResponse.json({ success: false, error: 'Short Code cannot be empty.' }, { status: 400 });
      }
      const allCompanies = await db.getCompanies();
      const collision = allCompanies.find(
        (c) => c.id !== existing.id && c.shortCode.toUpperCase() === nextCode
      );
      if (collision) {
        return NextResponse.json(
          { success: false, error: `Short Code "${nextCode}" is already assigned to ${collision.name}.` },
          { status: 400 }
        );
      }
    }
    if (
      Object.prototype.hasOwnProperty.call(updates, 'openingBalance') &&
      updates.openingBalance !== undefined &&
      updates.openingBalance !== ''
    ) {
      const numericOpening = Number(updates.openingBalance);
      if (!Number.isFinite(numericOpening) || numericOpening < 0) {
        return NextResponse.json(
          { success: false, error: 'Opening Balance must be a valid non-negative amount.' },
          { status: 400 }
        );
      }
    }

    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Company Update',
      title: `Update company: ${existing.name}`,
      entityType: 'company',
      entityId: existing.id,
      beforePayload: existing,
      proposedPayload: { companyId: existing.id, updates },
    });
    if (queued) return queued;

    const updated = await db.updateCompany(existing.id, updates, auth.user);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Company not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unable to update company details.' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    if (body && typeof body.updates === 'object' && body.updates !== null) {
      const id = String(body.id || '').trim();
      if (!id) {
        return NextResponse.json({ success: false, error: 'Company ID is required.' }, { status: 400 });
      }
      const existing = await db.getCompanyById(id);
      if (!existing) {
        return NextResponse.json({ success: false, error: 'Company not found.' }, { status: 404 });
      }
      const updates = body.updates;
      if (Object.prototype.hasOwnProperty.call(updates, 'name') && !String(updates.name || '').trim()) {
        return NextResponse.json({ success: false, error: 'Company Name cannot be empty.' }, { status: 400 });
      }
      if (Object.prototype.hasOwnProperty.call(updates, 'shortCode')) {
        const nextCode = String(updates.shortCode || '').trim().toUpperCase();
        if (!nextCode) {
          return NextResponse.json({ success: false, error: 'Short Code cannot be empty.' }, { status: 400 });
        }
        const allCompanies = await db.getCompanies();
        const collision = allCompanies.find(
          (c) => c.id !== existing.id && c.shortCode.toUpperCase() === nextCode
        );
        if (collision) {
          return NextResponse.json(
            { success: false, error: `Short Code "${nextCode}" is already assigned to ${collision.name}.` },
            { status: 400 }
          );
        }
      }
      if (
        Object.prototype.hasOwnProperty.call(updates, 'openingBalance') &&
        updates.openingBalance !== undefined &&
        updates.openingBalance !== ''
      ) {
        const numericOpening = Number(updates.openingBalance);
        if (!Number.isFinite(numericOpening) || numericOpening < 0) {
          return NextResponse.json(
            { success: false, error: 'Opening Balance must be a valid non-negative amount.' },
            { status: 400 }
          );
        }
      }
      const queued = await queueMutationForApproval({
        actor: auth.user,
        changeType: 'Company Update',
        title: `Update company: ${existing.name}`,
        entityType: 'company',
        entityId: existing.id,
        beforePayload: existing,
        proposedPayload: { companyId: existing.id, updates },
      });
      if (queued) return queued;

      const updated = await db.updateCompany(existing.id, updates, auth.user);
      if (!updated) {
        return NextResponse.json({ success: false, error: 'Company not found.' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: updated });
    }

    const id = String(body.id || '').trim();
    const openingBalance = body.openingBalance === '' || body.openingBalance === null || body.openingBalance === undefined
      ? 0
      : Number(body.openingBalance);
    if (!id || !Number.isFinite(openingBalance) || openingBalance < 0) {
      return NextResponse.json({ success: false, error: 'Company ID and a valid non-negative Opening Balance are required.' }, { status: 400 });
    }
    const existing = await db.getCompanyById(id);
    if (!existing) return NextResponse.json({ success: false, error: 'Company not found.' }, { status: 404 });
    const updated = await db.updateCompanyOpeningBalance(id, openingBalance, body.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT', auth.user);
    return NextResponse.json({ success: true, data: updated });
  } catch (err: unknown) {
    return NextResponse.json({ success: false, error: err instanceof Error ? err.message : 'Unable to update company opening balance.' }, { status: 500 });
  }
}

