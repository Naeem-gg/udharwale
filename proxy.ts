import { NextResponse, type NextRequest } from 'next/server';
import { rateLimitApiRequest } from '@/lib/api-rate-limit';

export function proxy(req: NextRequest) {
  const limited = rateLimitApiRequest(req);
  if (limited) return limited;
  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
