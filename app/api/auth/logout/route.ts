import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/server/db';
import { getRequestUser } from '@/lib/server/authorization';

export async function POST(request: NextRequest) {
  try {
    const sessionToken = request.headers.get('x-asr-session')?.trim();
    if (sessionToken && await getRequestUser(request)) {
      await db.revokeAuthSession(sessionToken);
    }
  } catch (error) {
    console.error('Logout error:', error);
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set('asr_session', '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return response;
}
