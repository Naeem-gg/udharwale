/** Equal bill split + the fewest payments that settle it. */

export type BillPerson = {
  id: string;
  name: string;
  paid: number;
  /** Optional link to an Udharwale friend (client-only; not required in share links). */
  contactId?: string;
};

export type BillDraft = {
  title: string;
  total: number;
  people: BillPerson[];
};

/** On-device saved split (settlement checkmarks stay local). */
export type SavedSplit = {
  id: string;
  title: string;
  total: number;
  people: BillPerson[];
  /** Transfer keys marked paid, e.g. `fromId→toId`. */
  settledKeys: string[];
  createdAt: string;
  updatedAt: string;
};

export type SplitProgress = {
  totalTransfers: number;
  settledCount: number;
  remainingCount: number;
  settledAmount: number;
  remainingAmount: number;
  totalDebt: number;
  allSettled: boolean;
};

export type SettledPerson = {
  id: string;
  name: string;
  paid: number;
  share: number;
  /** paid − share. Positive means they are owed money. */
  net: number;
};

export type BillTransfer = {
  fromId: string;
  from: string;
  toId: string;
  to: string;
  amount: number;
};

export type BillResult = {
  people: SettledPerson[];
  transfers: BillTransfer[];
  total: number;
  paidTotal: number;
  /** True when every share is the same rupee amount. */
  evenSplit: boolean;
  /** Typical share, or the average when paisa remainder makes shares differ by ₹0.01. */
  perHead: number;
  balanced: boolean;
  /** paidTotal − bill. Negative means the payments are short. */
  gap: number;
};

const MAX_PEOPLE = 16;
const MAX_MONEY = 10_000_000;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100 + (value >= 0 ? 1e-8 : -1e-8)) / 100;
}

/** A stable text value for money inputs, without binary float tails. */
export function moneyInputValue(amount: number): string {
  const cents = Math.round(roundMoney(amount) * 100);
  if (!cents) return '';
  const rupees = Math.floor(Math.abs(cents) / 100);
  const paise = Math.abs(cents) % 100;
  const text = paise ? `${rupees}.${String(paise).padStart(2, '0')}` : String(rupees);
  return cents < 0 ? `-${text}` : text;
}

export function formatInr(amount: number): string {
  const rounded = roundMoney(amount);
  const hasPaise = Math.round(Math.abs(rounded) * 100) % 100 !== 0;
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/** Split a rupee total into `count` shares that add back up exactly. */
export function equalShares(total: number, count: number): number[] {
  if (count <= 0) return [];
  const cents = Math.round(roundMoney(total) * 100);
  const base = Math.floor(cents / count);
  let remainder = cents - base * count;
  return Array.from({ length: count }, () => {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder -= 1;
    return (base + extra) / 100;
  });
}

function uniqueLabels(people: BillPerson[]): string[] {
  const cleaned = people.map((person, index) => person.name.trim() || `Person ${index + 1}`);
  const totals = new Map<string, number>();
  cleaned.forEach((name) => totals.set(name, (totals.get(name) || 0) + 1));
  const seen = new Map<string, number>();
  return cleaned.map((name) => {
    if ((totals.get(name) || 0) < 2) return name;
    const next = (seen.get(name) || 0) + 1;
    seen.set(name, next);
    return `${name} (${next})`;
  });
}

/**
 * Greedy settlement: largest debtor pays the largest creditor until both sides are clear.
 * For the dinner example (A 700, B 300, C 500, D 0, E 0 on ₹1,500) this is
 * D→A 300, E→A 100, E→C 200.
 */
export function settleBill(draft: BillDraft): BillResult {
  const total = roundMoney(Math.max(0, draft.total));
  const labels = uniqueLabels(draft.people);
  const shares = equalShares(total, draft.people.length);

  const people: SettledPerson[] = draft.people.map((person, index) => {
    const paid = roundMoney(Math.max(0, person.paid));
    const share = shares[index] ?? 0;
    return {
      id: person.id,
      name: labels[index] || `Person ${index + 1}`,
      paid,
      share,
      net: roundMoney(paid - share),
    };
  });

  const paidTotal = roundMoney(people.reduce((sum, person) => sum + person.paid, 0));
  const gap = roundMoney(paidTotal - total);
  const balanced = Math.abs(gap) <= 0.009 && total > 0 && people.length >= 2;
  const uniqueShareCount = new Set(people.map((person) => person.share)).size;
  const perHead = people.length ? roundMoney(total / people.length) : 0;

  const debtors = people
    .filter((person) => person.net < -0.009)
    .map((person) => ({ id: person.id, name: person.name, balance: roundMoney(-person.net) }))
    .sort((a, b) => b.balance - a.balance);

  const creditors = people
    .filter((person) => person.net > 0.009)
    .map((person) => ({ id: person.id, name: person.name, balance: roundMoney(person.net) }))
    .sort((a, b) => b.balance - a.balance);

  const transfers: BillTransfer[] = [];
  if (balanced) {
    let debtorIndex = 0;
    let creditorIndex = 0;
    while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
      const debtor = debtors[debtorIndex];
      const creditor = creditors[creditorIndex];
      const amount = roundMoney(Math.min(debtor.balance, creditor.balance));
      if (amount > 0.009) {
        transfers.push({
          fromId: debtor.id,
          from: debtor.name,
          toId: creditor.id,
          to: creditor.name,
          amount,
        });
      }
      debtor.balance = roundMoney(debtor.balance - amount);
      creditor.balance = roundMoney(creditor.balance - amount);
      if (debtor.balance <= 0.009) debtorIndex += 1;
      if (creditor.balance <= 0.009) creditorIndex += 1;
    }
  }

  return {
    people,
    transfers,
    total,
    paidTotal,
    evenSplit: uniqueShareCount <= 1,
    perHead,
    balanced,
    gap,
  };
}

export function transferKey(fromId: string, toId: string): string {
  return `${fromId}\u2192${toId}`;
}

export function splitProgress(result: BillResult, settledKeys: string[] = []): SplitProgress {
  const keys = new Set(settledKeys);
  let settledCount = 0;
  let settledAmount = 0;
  let remainingAmount = 0;
  result.transfers.forEach((transfer) => {
    const key = transferKey(transfer.fromId, transfer.toId);
    if (keys.has(key)) {
      settledCount += 1;
      settledAmount = roundMoney(settledAmount + transfer.amount);
    } else {
      remainingAmount = roundMoney(remainingAmount + transfer.amount);
    }
  });
  const totalTransfers = result.transfers.length;
  return {
    totalTransfers,
    settledCount,
    remainingCount: Math.max(0, totalTransfers - settledCount),
    settledAmount,
    remainingAmount,
    totalDebt: roundMoney(settledAmount + remainingAmount),
    allSettled: totalTransfers === 0 || settledCount === totalTransfers,
  };
}

export function formatBillShareText(
  draft: BillDraft,
  url?: string,
  settledKeys: string[] = []
): string {
  const result = settleBill(draft);
  const progress = splitProgress(result, settledKeys);
  const keys = new Set(settledKeys);
  const title = draft.title.trim() || 'Bill';
  let text = `*${title}* — ₹${formatInr(result.total)}\n`;
  text += `${result.people.length} people`;
  text += result.evenSplit
    ? ` · ₹${formatInr(result.perHead)} each\n`
    : ` · about ₹${formatInr(result.perHead)} each\n`;
  text += `━━━━━━━━━━━━━━━━\n`;
  text += `*Who paid the bill*\n`;
  result.people.forEach((person) => {
    text += `• ${person.name}: ₹${formatInr(person.paid)} (share ₹${formatInr(person.share)})\n`;
  });
  text += `\n*Who owes whom*\n`;
  if (!result.balanced) {
    const short = result.gap < 0;
    text += short
      ? `Payments are short by ₹${formatInr(Math.abs(result.gap))}.\n`
      : `Payments are over by ₹${formatInr(result.gap)}.\n`;
  } else if (result.transfers.length === 0) {
    text += `Everyone already paid their share.\n`;
  } else {
    result.transfers.forEach((transfer) => {
      const done = keys.has(transferKey(transfer.fromId, transfer.toId));
      text += `• ${transfer.from} → ${transfer.to}: ₹${formatInr(transfer.amount)} (${done ? 'paid' : 'remaining'})\n`;
    });
    text += `\nProgress: ₹${formatInr(progress.settledAmount)} of ₹${formatInr(progress.totalDebt)} settled\n`;
  }
  if (url) text += `\n${url}\n`;
  text += `\nSettled with Udharwale by Naeem Navjivan · Naeem9g1`;
  return text;
}

const STORAGE_KEY = 'udharwale-splits-v2';
const LEGACY_KEY = 'udharwale-splits-v1';

function newSplitId() {
  return `spl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizePeople(people: BillPerson[]): BillPerson[] {
  return people.slice(0, MAX_PEOPLE).map((person, index) => ({
    id: person.id || `p${index + 1}`,
    name: (person.name || `Person ${index + 1}`).slice(0, 24),
    paid: roundMoney(Math.max(0, Number(person.paid) || 0)),
    contactId: person.contactId,
  }));
}

function normalizeSaved(raw: Partial<SavedSplit>): SavedSplit | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.people) || raw.people.length < 2) return null;
  const total = roundMoney(Number(raw.total) || 0);
  if (total < 0 || total > MAX_MONEY) return null;
  const now = new Date().toISOString();
  return {
    id: String(raw.id || newSplitId()),
    title: String(raw.title || 'Bill').slice(0, 40) || 'Bill',
    total,
    people: sanitizePeople(raw.people as BillPerson[]),
    settledKeys: Array.isArray(raw.settledKeys)
      ? raw.settledKeys.map(String).filter(Boolean)
      : [],
    createdAt: String(raw.createdAt || now),
    updatedAt: String(raw.updatedAt || now),
  };
}

function writeAll(splits: SavedSplit[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(splits));
  } catch {
    /* ignore quota */
  }
}

function migrateLegacyOnce(): SavedSplit[] {
  if (typeof window === 'undefined') return [];
  try {
    const legacyRaw = localStorage.getItem(LEGACY_KEY);
    if (!legacyRaw) return [];
    const legacy = JSON.parse(legacyRaw) as { code?: string; title?: string; at?: number }[];
    if (!Array.isArray(legacy)) return [];
    const migrated: SavedSplit[] = [];
    legacy.forEach((item) => {
      if (!item?.code) return;
      const draft = decodeBill(item.code);
      if (!draft) return;
      const at = item.at ? new Date(item.at).toISOString() : new Date().toISOString();
      migrated.push({
        id: newSplitId(),
        title: (item.title || draft.title || 'Bill').slice(0, 40),
        total: draft.total,
        people: sanitizePeople(draft.people),
        settledKeys: [],
        createdAt: at,
        updatedAt: at,
      });
    });
    localStorage.removeItem(LEGACY_KEY);
    return migrated;
  } catch {
    return [];
  }
}

export function listSavedSplits(): SavedSplit[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const migrated = migrateLegacyOnce();
      if (migrated.length) writeAll(migrated);
      return migrated;
    }
    const parsed = JSON.parse(raw) as Partial<SavedSplit>[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeSaved)
      .filter((item): item is SavedSplit => Boolean(item))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function getSavedSplit(id: string): SavedSplit | null {
  return listSavedSplits().find((item) => item.id === id) || null;
}

export function draftFromSaved(split: SavedSplit): BillDraft {
  return {
    title: split.title,
    total: split.total,
    people: split.people.map((person) => ({ ...person })),
  };
}

export function createSavedSplit(input?: Partial<BillDraft>): SavedSplit {
  const now = new Date().toISOString();
  const people =
    input?.people && input.people.length >= 2
      ? sanitizePeople(input.people)
      : [
          { id: 'p1', name: 'A', paid: 0 },
          { id: 'p2', name: 'B', paid: 0 },
        ];
  const split: SavedSplit = {
    id: newSplitId(),
    title: (input?.title || 'New split').slice(0, 40),
    total: roundMoney(Math.max(0, Number(input?.total) || 0)),
    people,
    settledKeys: [],
    createdAt: now,
    updatedAt: now,
  };
  const all = listSavedSplits().filter((item) => item.id !== split.id);
  writeAll([split, ...all]);
  return split;
}

export function saveSplit(split: SavedSplit): SavedSplit {
  const next: SavedSplit = {
    ...split,
    title: (split.title || 'Bill').slice(0, 40) || 'Bill',
    total: roundMoney(Math.max(0, split.total)),
    people: sanitizePeople(split.people),
    settledKeys: Array.from(new Set(split.settledKeys || [])),
    updatedAt: new Date().toISOString(),
  };
  // Drop settlement keys that no longer match current transfers
  const result = settleBill(draftFromSaved(next));
  const valid = new Set(result.transfers.map((t) => transferKey(t.fromId, t.toId)));
  next.settledKeys = next.settledKeys.filter((key) => valid.has(key));

  const all = listSavedSplits().filter((item) => item.id !== next.id);
  writeAll([next, ...all]);
  return next;
}

export function renameSplit(id: string, title: string): SavedSplit | null {
  const current = getSavedSplit(id);
  if (!current) return null;
  return saveSplit({ ...current, title: title.trim().slice(0, 40) || current.title });
}

export function deleteSplit(id: string): boolean {
  const all = listSavedSplits();
  const next = all.filter((item) => item.id !== id);
  if (next.length === all.length) return false;
  writeAll(next);
  return true;
}

export function toggleTransferSettled(id: string, fromId: string, toId: string): SavedSplit | null {
  const current = getSavedSplit(id);
  if (!current) return null;
  const key = transferKey(fromId, toId);
  const has = current.settledKeys.includes(key);
  const settledKeys = has
    ? current.settledKeys.filter((item) => item !== key)
    : [...current.settledKeys, key];
  return saveSplit({ ...current, settledKeys });
}

export function saveDraftAsSplit(draft: BillDraft, settledKeys: string[] = []): SavedSplit {
  const created = createSavedSplit(draft);
  return saveSplit({ ...created, settledKeys: Array.from(new Set(settledKeys)) });
}

type EncodedBill = {
  t: string;
  b: number;
  p: [string, number][];
};

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function encodeBill(draft: BillDraft): string {
  const payload: EncodedBill = {
    t: (draft.title || 'Bill').trim().slice(0, 40) || 'Bill',
    b: roundMoney(draft.total),
    p: draft.people.slice(0, MAX_PEOPLE).map((person, index) => [
      (person.name.trim() || `Person ${index + 1}`).slice(0, 24),
      roundMoney(Math.max(0, person.paid)),
    ]),
  };
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeBill(code: string): BillDraft | null {
  try {
    const clean = String(code || '').trim();
    if (!clean || clean.length > 4000) return null;
    const json = new TextDecoder().decode(base64UrlToBytes(clean));
    const data = JSON.parse(json) as Partial<EncodedBill>;
    if (!data || typeof data.b !== 'number' || !Array.isArray(data.p)) return null;
    if (data.p.length < 2 || data.p.length > MAX_PEOPLE) return null;
    const total = roundMoney(data.b);
    if (total <= 0 || total > MAX_MONEY) return null;

    const people: BillPerson[] = data.p.map((row, index) => {
      if (!Array.isArray(row) || row.length < 2) throw new Error('bad person');
      const paid = Number(row[1]);
      if (!Number.isFinite(paid) || paid < 0 || paid > MAX_MONEY) throw new Error('bad amount');
      return {
        id: `p${index + 1}`,
        name: String(row[0] ?? '').slice(0, 24),
        paid: roundMoney(paid),
      };
    });

    return {
      title: String(data.t || 'Bill').slice(0, 40) || 'Bill',
      total,
      people,
    };
  } catch {
    return null;
  }
}

export function billSharePath(code: string): string {
  return `/split?b=${code}`;
}

export const BILL_SPLIT_LIMITS = {
  minPeople: 2,
  maxPeople: MAX_PEOPLE,
  maxMoney: MAX_MONEY,
};
