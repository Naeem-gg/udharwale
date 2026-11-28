import type { NextRequest } from 'next/server';
import {
  enforceRateLimit,
  getClientIp,
  takeRateLimit,
  tooManyRequestsResponse,
  type RateLimitResult,
} from '@/lib/rate-limit';

const MINUTE = 60_000;
const QUARTER_HOUR = 15 * MINUTE;
const HOUR = 60 * MINUTE;

type Policy = {
  name: string;
  limit: number;
  windowMs: number;
  message?: string;
};

/** Path + method specific policies (first match wins). */
const ROUTE_POLICIES: Array<{
  method?: string;
  match: (path: string) => boolean;
  policy: Policy;
}> = [
  {
    method: 'POST',
    match: (p) => p === '/api/auth/signup',
    policy: {
      name: 'signup',
      limit: 8,
      windowMs: QUARTER_HOUR,
      message: 'Too many signups from this network. Try again later.',
    },
  },
  {
    method: 'POST',
    match: (p) => p === '/api/auth/reset-password',
    policy: {
      name: 'reset-password',
      limit: 8,
      windowMs: QUARTER_HOUR,
      message: 'Too many password reset attempts. Try again later.',
    },
  },
  {
    method: 'PUT',
    match: (p) => p === '/api/auth/security',
    policy: {
      name: 'security',
      limit: 12,
      windowMs: QUARTER_HOUR,
      message: 'Too many security changes. Try again later.',
    },
  },
  {
    method: 'POST',
    match: (p) => p.startsWith('/api/auth/'),
    policy: {
      name: 'auth-post',
      limit: 30,
      windowMs: QUARTER_HOUR,
      message: 'Too many login attempts. Try again later.',
    },
  },
  {
    method: 'POST',
    match: (p) => p === '/api/contacts/bulk',
    policy: {
      name: 'contacts-bulk',
      limit: 6,
      windowMs: MINUTE,
      message: 'Too many bulk imports. Slow down a bit.',
    },
  },
  {
    method: 'POST',
    match: (p) => p === '/api/contacts/claim-matches',
    policy: {
      name: 'claim-matches',
      limit: 20,
      windowMs: MINUTE,
    },
  },
  {
    method: 'POST',
    match: (p) => p === '/api/db/wipe' || p === '/api/db/reset',
    policy: {
      name: 'db-destructive',
      limit: 5,
      windowMs: HOUR,
      message: 'Too many wipe/reset requests. Try again later.',
    },
  },
  {
    method: 'POST',
    match: (p) => p === '/api/sample/clear',
    policy: {
      name: 'sample-clear',
      limit: 10,
      windowMs: HOUR,
    },
  },
  {
    method: 'POST',
    match: (p) => /\/api\/share\/[^/]+\/claim$/.test(p),
    policy: {
      name: 'share-claim',
      limit: 20,
      windowMs: MINUTE,
      message: 'Too many claim attempts. Try again shortly.',
    },
  },
  {
    method: 'GET',
    match: (p) => /\/api\/share\/[^/]+$/.test(p) || /\/api\/trips\/share\/[^/]+$/.test(p),
    policy: {
      name: 'public-share-read',
      limit: 90,
      windowMs: MINUTE,
      message: 'Too many link lookups. Try again shortly.',
    },
  },
  {
    method: 'POST',
    match: (p) => /\/share$/.test(p),
    policy: {
      name: 'create-share',
      limit: 30,
      windowMs: MINUTE,
    },
  },
  {
    method: 'POST',
    match: (p) => /\/api\/trips\/share\/[^/]+\/settle$/.test(p),
    policy: {
      name: 'trip-settle',
      limit: 40,
      windowMs: MINUTE,
    },
  },
];

const DEFAULT_WRITE: Policy = {
  name: 'api-write',
  limit: 90,
  windowMs: MINUTE,
};

const DEFAULT_READ: Policy = {
  name: 'api-read',
  limit: 180,
  windowMs: MINUTE,
};

const GLOBAL: Policy = {
  name: 'api-global',
  limit: 300,
  windowMs: MINUTE,
  message: 'Too many requests. Please slow down.',
};

function resolvePolicy(pathname: string, method: string): Policy {
  const upper = method.toUpperCase();
  for (const row of ROUTE_POLICIES) {
    if (row.method && row.method !== upper) continue;
    if (row.match(pathname)) return row.policy;
  }
  if (upper === 'GET' || upper === 'HEAD') return DEFAULT_READ;
  return DEFAULT_WRITE;
}

function fail(
  result: RateLimitResult,
  message?: string
): ReturnType<typeof tooManyRequestsResponse> {
  return tooManyRequestsResponse(result, message);
}

/** IP-based middleware guard for every `/api` request. */
export function rateLimitApiRequest(req: NextRequest) {
  if (req.method === 'OPTIONS') return null;

  const ip = getClientIp(req);
  const pathname = req.nextUrl.pathname;

  const globalResult = takeRateLimit(`ip:${GLOBAL.name}:${ip}`, GLOBAL.limit, GLOBAL.windowMs);
  if (!globalResult.ok) return fail(globalResult, GLOBAL.message);

  const policy = resolvePolicy(pathname, req.method);
  const result = takeRateLimit(`ip:${policy.name}:${ip}`, policy.limit, policy.windowMs);
  if (!result.ok) return fail(result, policy.message);

  return null;
}

/** Extra per-user / per-identifier caps for expensive authenticated actions. */
export function rateLimitUserAction(
  userId: string,
  action: string,
  limit: number,
  windowMs: number,
  message?: string
) {
  return enforceRateLimit(`user:${action}:${userId}`, limit, windowMs, message);
}

export function rateLimitIdentifier(
  kind: string,
  identifier: string,
  limit: number,
  windowMs: number,
  message?: string
) {
  const normalized = identifier.trim().toLowerCase().slice(0, 180);
  if (!normalized) return null;
  return enforceRateLimit(`id:${kind}:${normalized}`, limit, windowMs, message);
}

export { MINUTE, QUARTER_HOUR, HOUR, getClientIp };
