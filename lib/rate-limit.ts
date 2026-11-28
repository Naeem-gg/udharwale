import { NextResponse } from 'next/server';

export type RateLimitResult = {
  ok: boolean;
  limit: number;
  remaining: number;
  resetAt: number;
};

type Bucket = {
  count: number;
  resetAt: number;
};

const store = new Map<string, Bucket>();
const MAX_KEYS = 12_000;
let opsSinceCleanup = 0;

function cleanup(now: number) {
  for (const [key, bucket] of store) {
    if (bucket.resetAt <= now) store.delete(key);
  }
  // Drop oldest keys if the map is still huge (edge / long-lived process).
  if (store.size > MAX_KEYS) {
    const overflow = store.size - MAX_KEYS;
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

/**
 * Fixed-window counter. Good enough to blunt abuse on serverless
 * (per-instance). Prefer Redis/Upstash later for multi-region hard caps.
 */
export function takeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now()
): RateLimitResult {
  opsSinceCleanup += 1;
  if (opsSinceCleanup >= 200) {
    opsSinceCleanup = 0;
    cleanup(now);
  }

  const existing = store.get(key);
  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    store.set(key, { count: 1, resetAt });
    return { ok: true, limit, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (existing.count >= limit) {
    return { ok: false, limit, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    ok: true,
    limit,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first.slice(0, 128);
  }

  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 128);

  const cf = req.headers.get('cf-connecting-ip')?.trim();
  if (cf) return cf.slice(0, 128);

  return 'unknown';
}

export function rateLimitHeaders(result: RateLimitResult): HeadersInit {
  const retryAfter = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
    ...(result.ok ? {} : { 'Retry-After': String(retryAfter) }),
  };
}

export function tooManyRequestsResponse(
  result: RateLimitResult,
  message = 'Too many requests. Please try again shortly.'
) {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: rateLimitHeaders(result),
    }
  );
}

/** Enforce a named bucket; returns a 429 response or null when allowed. */
export function enforceRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  message?: string
): NextResponse | null {
  const result = takeRateLimit(key, limit, windowMs);
  if (result.ok) return null;
  return tooManyRequestsResponse(result, message);
}
