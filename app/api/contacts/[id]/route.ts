import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import Contact from '@/models/Contact';
import { getAuthenticatedUserId } from '@/lib/session';
import { normalizePhone } from '@/lib/phone';
import { serializeContactForUser } from '@/lib/ledger-access';
import { normalizeAvatarSeed } from '@/lib/avatar-presets';
import { isValidUpiId, normalizeUpiId } from '@/lib/upi';

export const dynamic = 'force-dynamic';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const { id } = await params;
    const body = await req.json();
    const { name, phone, email, dueDate, avatarSeed, upiId } = body;

    const contact = await Contact.findOne({ id, userId });

    if (!contact) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    const $set: Record<string, unknown> = {};
    const $unset: Record<string, 1> = {};

    if (name !== undefined) $set.name = name;
    if (phone !== undefined) $set.phone = normalizePhone(phone) || phone;

    // Empty string must clear email — JSON omits `undefined`, so the client sends "".
    // Assigning undefined on a mongoose doc does not remove the field; $unset does.
    if (Object.prototype.hasOwnProperty.call(body, 'email')) {
      const nextEmail =
        email === null || email === undefined ? '' : String(email).toLowerCase().trim();
      if (nextEmail) $set.email = nextEmail;
      else $unset.email = 1;
    }

    if (dueDate !== undefined) {
      $set.dueDate =
        typeof dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) ? dueDate : null;
    }

    if (upiId !== undefined) {
      if (upiId === null || String(upiId).trim() === '') {
        $unset.upiId = 1;
      } else {
        const next = normalizeUpiId(String(upiId));
        if (!isValidUpiId(next)) {
          return NextResponse.json({ error: 'Enter a valid UPI ID (e.g. name@oksbi)' }, { status: 400 });
        }
        $set.upiId = next;
      }
    }

    if (avatarSeed !== undefined) {
      // Linked friends keep their account avatar in the UI; local seed is a tiny preset id only.
      $set.avatarSeed = normalizeAvatarSeed(avatarSeed);
    }

    const update: Record<string, unknown> = {};
    if (Object.keys($set).length) update.$set = $set;
    if (Object.keys($unset).length) update.$unset = $unset;

    if (Object.keys(update).length) {
      await Contact.updateOne({ _id: contact._id }, update);
    }

    const refreshed = await Contact.findById(contact._id);
    if (!refreshed) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    return NextResponse.json(serializeContactForUser(refreshed, 'owner'));
  } catch (error: any) {
    console.error('Error updating contact:', error);
    return NextResponse.json(
      { error: 'Failed to update contact' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await connectToDatabase();
    const { id } = await params;

    const result = await Contact.deleteOne({ id, userId });

    if (result.deletedCount === 0) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: 'Contact deleted successfully' });
  } catch (error: any) {
    console.error('Error deleting contact:', error);
    return NextResponse.json(
      { error: 'Failed to delete contact' },
      { status: 500 }
    );
  }
}
