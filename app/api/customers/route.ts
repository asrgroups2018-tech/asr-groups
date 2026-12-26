import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/server/db';
import { authorizeRouteRequest } from '@/lib/server/authorization';
import { queueMutationForApproval } from '@/lib/server/approvalWorkflow';
import { getAssignedPartnerLoans } from '@/lib/server/partnerScope';

import { CUSTOMER_ROLE_ID } from '@/lib/types';

export async function GET(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q') || undefined;
    const withLoans = searchParams.get('withLoans') === '1';

    if (auth.user.partnerCompanyId) {
      const scoped = await getAssignedPartnerLoans(auth.user, q);
      if (!scoped) return NextResponse.json({ success: false, error: 'The assigned partner company is unavailable.' }, { status: 404 });
      const customerIds = new Set(scoped.loans.map((loan) => loan.customerId));
      const customers = await db.getCustomers(q);
      const filteredCustomers = customers.filter((customer) => customerIds.has(customer.id));
      return NextResponse.json({
        success: true,
        data: filteredCustomers,
        ...(withLoans ? { loans: scoped.loans } : {}),
      });
    }

    const isCustomer = auth.user?.isCustomer || auth.user?.primaryRoleId === CUSTOMER_ROLE_ID;
    const customers = await db.getCustomers(q);
    if (!withLoans) {
      return NextResponse.json({ success: true, data: customers });
    }
    const loans = await db.getLoans(q, isCustomer ? auth.user?.customerId : undefined);
    return NextResponse.json({ success: true, data: customers, loans });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    const name = body.name || body.fullName;
    if (!name) {
      return NextResponse.json(
        { success: false, error: 'Customer name is required.' },
        { status: 400 }
      );
    }
    const closingBalance = body.closingBalance === undefined || body.closingBalance === '' ? 0 : Number(body.closingBalance);
    if (!Number.isFinite(closingBalance) || closingBalance < 0) {
      return NextResponse.json({ success: false, error: 'Closing Balance must be a valid non-negative amount.' }, { status: 400 });
    }
    const customerPayload = {
      name: String(name).trim(),
      place: body.place ?? body.address,
      codeNo: body.codeNo || body.code,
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
      notes: body.notes,
      closingBalance,
    };
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Customer Creation',
      title: `Create customer: ${name}`,
      entityType: 'customer',
      entityId: 'PENDING',
      beforePayload: null,
      proposedPayload: customerPayload,
    });
    if (queued) return queued;
    const created = await db.createCustomer(customerPayload, auth.user);
    return NextResponse.json({ success: true, data: created });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ success: false, error: 'Customer ID required.' }, { status: 400 });
    }
    const existing = await db.getCustomerById(body.id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Customer not found.' }, { status: 404 });
    }
    const updates = body.updates || body;
    if (Object.prototype.hasOwnProperty.call(updates, 'name') && !String(updates.name || '').trim()) {
      return NextResponse.json({ success: false, error: 'Customer name cannot be empty.' }, { status: 400 });
    }
    if (Object.prototype.hasOwnProperty.call(updates, 'closingBalance') && updates.closingBalance !== undefined && updates.closingBalance !== '') {
      const numericClosing = Number(updates.closingBalance);
      if (!Number.isFinite(numericClosing) || numericClosing < 0) {
        return NextResponse.json({ success: false, error: 'Closing Balance must be a valid non-negative amount.' }, { status: 400 });
      }
    }
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Customer Update',
      title: `Update customer: ${existing.name}`,
      entityType: 'customer',
      entityId: existing.id,
      beforePayload: existing,
      proposedPayload: { customerId: existing.id, updates },
    });
    if (queued) return queued;
    const updated = await db.updateCustomer(existing.id, updates, auth.user);
    if (!updated) {
      return NextResponse.json({ success: false, error: 'Customer not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const auth = await authorizeRouteRequest(req);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Customer ID required.' }, { status: 400 });
    }
    const existing = await db.getCustomerById(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Customer not found.' }, { status: 404 });
    }
    const queued = await queueMutationForApproval({
      actor: auth.user,
      changeType: 'Customer Deletion',
      title: `Delete customer: ${existing.name}`,
      entityType: 'customer',
      entityId: id,
      beforePayload: existing,
      proposedPayload: { customerId: id },
    });
    if (queued) return queued;
    const success = await db.deleteCustomer(id, auth.user);
    return NextResponse.json({ success });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
