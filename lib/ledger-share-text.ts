import type { Contact, Transaction } from '@/app/components/types';
import { SITE_NAME } from '@/lib/seo';

function activeTransactions(contact: Contact): Transaction[] {
  return (contact.transactions || [])
    .filter((t) => !t.deletedAt)
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

function money(amount: number) {
  return `₹${Math.abs(amount).toLocaleString('en-IN')}`;
}

export function formatShareBalanceLine(balance: number) {
  if (balance > 0) return `You need to give me ${money(balance)}`;
  if (balance < 0) return `I need to give you ${money(balance)}`;
  return 'All settled — nothing left to pay';
}

function monthHeading(dateStr: string) {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 'Other';
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

function dayLabel(dateStr: string) {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function totals(txs: Transaction[]) {
  let iPaid = 0;
  let youPaid = 0;
  for (const t of txs) {
    if (t.type === 'gave') iPaid += t.amount;
    else youPaid += t.amount;
  }
  return { iPaid, youPaid };
}

/** Short balance-only message. */
export function buildBalanceShareText(
  contact: Contact,
  balance: number,
  shareUrl?: string
) {
  const lines = [
    `Hi ${contact.name},`,
    '',
    'Quick balance between us:',
    '',
    formatShareBalanceLine(balance),
  ];

  if (shareUrl) {
    lines.push('', 'Open our chat:', shareUrl);
  }

  lines.push('', `— ${SITE_NAME}`);
  return lines.join('\n');
}

/**
 * Full ledger message: summary first, then monthly sections with
 * breathing room so long lists stay readable in WhatsApp/SMS.
 */
export function buildLedgerShareText(
  contact: Contact,
  balance: number,
  shareUrl?: string
) {
  const txs = activeTransactions(contact);
  const { iPaid, youPaid } = totals(txs);

  const lines: string[] = [
    `Hi ${contact.name},`,
    '',
    `Our money record on ${SITE_NAME}`,
    '',
    '────────',
    'Summary',
    '────────',
    `I paid:     ${money(iPaid)}`,
    `You paid:   ${money(youPaid)}`,
    `Left now:   ${formatShareBalanceLine(balance)}`,
  ];

  if (txs.length === 0) {
    lines.push('', 'No entries yet.');
  } else {
    lines.push('', '────────', 'Entries', '────────');

    let currentMonth = '';
    for (const t of txs) {
      const month = monthHeading(t.date);
      if (month !== currentMonth) {
        if (currentMonth) lines.push('');
        lines.push(month);
        lines.push('');
        currentMonth = month;
      }

      const who = t.type === 'gave' ? 'I paid' : 'You paid';
      const remark = (t.remark || 'Entry').trim();
      lines.push(`${dayLabel(t.date)}  ·  ${remark}`);
      lines.push(`${who}  ${money(t.amount)}`);
      lines.push('');
    }

    // Drop trailing blank from last entry
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
  }

  if (shareUrl) {
    lines.push('', '────────', 'Open our chat:', shareUrl);
  }

  lines.push('', `— ${SITE_NAME}`);
  return lines.join('\n');
}
