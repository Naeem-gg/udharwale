import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { getAuthenticatedUserId } from '@/lib/session';
import { clearSampleDataForUser } from '@/lib/seed-sample-data';
import { HOUR, rateLimitUserAction } from '@/lib/api-rate-limit';

export const dynamic = 'force-dynamic';

export async function POST() {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userLimited = rateLimitUserAction(
      userId,
      'sample-clear',
      10,
      HOUR,
      'Too many clear-sample requests. Try again later.'
    );
    if (userLimited) return userLimited;

    await connectToDatabase();
    const result = await clearSampleDataForUser(userId);

    return NextResponse.json({
      success: true,
      message: 'Sample examples removed',
      ...result,
    });
  } catch (error) {
    console.error('Clear sample data error:', error);
    return NextResponse.json({ error: 'Failed to clear sample data' }, { status: 500 });
  }
}
