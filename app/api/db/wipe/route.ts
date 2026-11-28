import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import Contact from '@/models/Contact';
import Trip from '@/models/Trip';
import { getAuthenticatedUserId } from '@/lib/session';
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
      'db-wipe',
      5,
      HOUR,
      'Too many wipe requests. Try again later.'
    );
    if (userLimited) return userLimited;

    await connectToDatabase();
    await Promise.all([
      Contact.deleteMany({ userId }),
      Trip.deleteMany({ userId }),
    ]);

    return NextResponse.json({ success: true, message: 'Database wiped clean successfully' });
  } catch (error: any) {
    console.error('Error wiping database:', error);
    return NextResponse.json(
      { error: 'Failed to wipe database' },
      { status: 500 }
    );
  }
}
