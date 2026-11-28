import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import Contact from '@/models/Contact';
import { getAuthenticatedUserId } from '@/lib/session';
import { MINUTE, rateLimitUserAction } from '@/lib/api-rate-limit';

export const dynamic = 'force-dynamic';

const MAX_BULK_CONTACTS = 50;
const MAX_TX_PER_CONTACT = 100;

export async function POST(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userLimited = rateLimitUserAction(
      userId,
      'contacts-bulk',
      6,
      MINUTE,
      'Too many bulk imports. Slow down a bit.'
    );
    if (userLimited) return userLimited;

    await connectToDatabase();
    const body = await req.json();

    if (!Array.isArray(body.contacts)) {
      return NextResponse.json(
        { error: 'Invalid payload: "contacts" must be an array' },
        { status: 400 }
      );
    }

    if (body.contacts.length > MAX_BULK_CONTACTS) {
      return NextResponse.json(
        { error: `You can import at most ${MAX_BULK_CONTACTS} contacts at a time` },
        { status: 400 }
      );
    }

    const insertedContacts = [];

    // Process each contact
    for (const contactData of body.contacts) {
      const { id, name, phone, email, transactions, createdAt } = contactData;

      if (!id || !name || !phone) {
        continue; // Skip invalid contacts
      }

      const loggedAt = createdAt || new Date().toISOString();
      const rawTx = Array.isArray(transactions) ? transactions.slice(0, MAX_TX_PER_CONTACT) : [];
      const normalizedTransactions = rawTx.map((tx: any) => ({
        ...tx,
        createdAt: tx?.createdAt || loggedAt,
      }));

      // We will try to insert and catch duplicate key errors if 'id' is duplicate.
      const newContact = new Contact({
        id,
        userId,
        name,
        phone,
        email: email || undefined,
        transactions: normalizedTransactions,
        createdAt: loggedAt
      });

      try {
        await newContact.save();
        insertedContacts.push(newContact);
      } catch (err: any) {
        // If duplicate id, it throws E11000. Just ignore and skip saving duplicates.
        if (err.code !== 11000) {
          console.error('Error saving individual contact:', err);
        }
      }
    }

    return NextResponse.json({ insertedCount: insertedContacts.length, contacts: insertedContacts }, { status: 201 });
  } catch (error: any) {
    console.error('Error in bulk contacts import:', error);
    return NextResponse.json(
      { error: 'Failed to import contacts' },
      { status: 500 }
    );
  }
}
