/** Local gift / contribution pools — collect for a gift, track who’s in. */

export type GiftContributor = {
  id: string;
  name: string;
  /** Amount they put in (₹). */
  amount: number;
  contactId?: string;
};

export type SavedGiftPool = {
  id: string;
  title: string;
  /** Target amount; 0 means open-ended. */
  goal: number;
  note: string;
  contributors: GiftContributor[];
  createdAt: string;
  updatedAt: string;
};

export type GiftPoolProgress = {
  raised: number;
  goal: number;
  remaining: number;
  percent: number;
  contributorCount: number;
  complete: boolean;
  openEnded: boolean;
};

const STORAGE_KEY = 'udharwale-gift-pools-v1';
const MAX_CONTRIBUTORS = 40;
const MAX_MONEY = 10_000_000;

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100 + (value >= 0 ? 1e-8 : -1e-8)) / 100;
}

export function formatInr(amount: number): string {
  return roundMoney(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

export function moneyInputValue(amount: number): string {
  const cents = Math.round(roundMoney(amount) * 100);
  if (cents % 100 === 0) return String(cents / 100);
  return (cents / 100).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

function newPoolId() {
  return `gift_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeContributors(list: GiftContributor[]): GiftContributor[] {
  return list.slice(0, MAX_CONTRIBUTORS).map((c, index) => ({
    id: c.id || `c${index + 1}`,
    name: (c.name || `Friend ${index + 1}`).slice(0, 28),
    amount: roundMoney(Math.max(0, Number(c.amount) || 0)),
    contactId: c.contactId,
  }));
}

function normalizePool(raw: Partial<SavedGiftPool>): SavedGiftPool | null {
  if (!raw || typeof raw !== 'object') return null;
  if (!Array.isArray(raw.contributors)) return null;
  const goal = roundMoney(Math.max(0, Number(raw.goal) || 0));
  if (goal > MAX_MONEY) return null;
  const now = new Date().toISOString();
  return {
    id: String(raw.id || newPoolId()),
    title: String(raw.title || 'Gift pool').slice(0, 48) || 'Gift pool',
    goal,
    note: String(raw.note || '').slice(0, 120),
    contributors: sanitizeContributors(raw.contributors as GiftContributor[]),
    createdAt: String(raw.createdAt || now),
    updatedAt: String(raw.updatedAt || now),
  };
}

function writeAll(pools: SavedGiftPool[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pools));
  } catch {
    /* ignore quota */
  }
}

export function listGiftPools(): SavedGiftPool[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => normalizePool(item as Partial<SavedGiftPool>))
      .filter((p): p is SavedGiftPool => Boolean(p))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch {
    return [];
  }
}

export function getGiftPool(id: string): SavedGiftPool | null {
  return listGiftPools().find((p) => p.id === id) || null;
}

export function saveGiftPool(pool: SavedGiftPool): SavedGiftPool {
  const normalized = normalizePool({
    ...pool,
    updatedAt: new Date().toISOString(),
  });
  if (!normalized) throw new Error('Invalid gift pool');
  const all = listGiftPools();
  const idx = all.findIndex((p) => p.id === normalized.id);
  if (idx >= 0) all[idx] = normalized;
  else all.unshift(normalized);
  writeAll(all);
  return normalized;
}

export function createGiftPool(input: {
  title: string;
  goal?: number;
  note?: string;
  contributors?: GiftContributor[];
}): SavedGiftPool {
  const now = new Date().toISOString();
  return saveGiftPool({
    id: newPoolId(),
    title: input.title,
    goal: input.goal || 0,
    note: input.note || '',
    contributors: input.contributors || [],
    createdAt: now,
    updatedAt: now,
  });
}

export function deleteGiftPool(id: string) {
  writeAll(listGiftPools().filter((p) => p.id !== id));
}

export function renameGiftPool(id: string, title: string) {
  const pool = getGiftPool(id);
  if (!pool) return null;
  return saveGiftPool({ ...pool, title: title.slice(0, 48) || pool.title });
}

export function giftPoolProgress(pool: SavedGiftPool): GiftPoolProgress {
  const raised = roundMoney(
    pool.contributors.reduce((sum, c) => sum + (Number(c.amount) || 0), 0)
  );
  const goal = roundMoney(pool.goal);
  const openEnded = goal <= 0;
  const remaining = openEnded ? 0 : roundMoney(Math.max(0, goal - raised));
  const percent = openEnded
    ? raised > 0
      ? 100
      : 0
    : Math.min(100, Math.round((raised / goal) * 100));
  return {
    raised,
    goal,
    remaining,
    percent,
    contributorCount: pool.contributors.filter((c) => c.amount > 0 || c.name.trim()).length,
    complete: !openEnded && raised >= goal,
    openEnded,
  };
}

function bytesToBase64Url(bytes: Uint8Array) {
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(code: string) {
  const padded = code.replace(/-/g, '+').replace(/_/g, '/');
  const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

type EncodedPool = {
  t: string;
  g: number;
  n?: string;
  c: [string, number][];
};

export function encodeGiftPool(pool: Pick<SavedGiftPool, 'title' | 'goal' | 'note' | 'contributors'>): string {
  const payload: EncodedPool = {
    t: (pool.title || 'Gift pool').trim().slice(0, 48) || 'Gift pool',
    g: roundMoney(Math.max(0, pool.goal)),
    n: pool.note?.trim().slice(0, 120) || undefined,
    c: pool.contributors.slice(0, MAX_CONTRIBUTORS).map((person, index) => [
      (person.name.trim() || `Friend ${index + 1}`).slice(0, 28),
      roundMoney(Math.max(0, person.amount)),
    ]),
  };
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
}

export function decodeGiftPool(code: string): Omit<SavedGiftPool, 'id' | 'createdAt' | 'updatedAt'> | null {
  try {
    const clean = String(code || '').trim();
    if (!clean || clean.length > 5000) return null;
    const json = new TextDecoder().decode(base64UrlToBytes(clean));
    const data = JSON.parse(json) as Partial<EncodedPool>;
    if (!data || typeof data.g !== 'number' || !Array.isArray(data.c)) return null;
    if (data.c.length > MAX_CONTRIBUTORS) return null;
    const goal = roundMoney(data.g);
    if (goal < 0 || goal > MAX_MONEY) return null;
    const contributors: GiftContributor[] = data.c.map((row, index) => {
      if (!Array.isArray(row) || row.length < 2) throw new Error('bad contributor');
      const amount = Number(row[1]);
      if (!Number.isFinite(amount) || amount < 0 || amount > MAX_MONEY) throw new Error('bad amount');
      return {
        id: `c${index + 1}`,
        name: String(row[0] || `Friend ${index + 1}`).slice(0, 28),
        amount: roundMoney(amount),
      };
    });
    return {
      title: String(data.t || 'Gift pool').slice(0, 48) || 'Gift pool',
      goal,
      note: String(data.n || '').slice(0, 120),
      contributors: sanitizeContributors(contributors),
    };
  } catch {
    return null;
  }
}

export function giftPoolSharePath(code: string) {
  return `/gift?g=${code}`;
}

export function formatGiftShareText(pool: SavedGiftPool, url?: string) {
  const progress = giftPoolProgress(pool);
  let text = `Hi!\n\nWe're collecting for: ${pool.title}\n`;
  if (pool.note.trim()) text += `${pool.note.trim()}\n`;
  text += `\n`;
  if (progress.openEnded) {
    text += `Raised so far: ₹${formatInr(progress.raised)}\n`;
  } else {
    text += `Goal: ₹${formatInr(progress.goal)}\n`;
    text += `Raised: ₹${formatInr(progress.raised)} (${progress.percent}%)\n`;
    if (!progress.complete) text += `Still needed: ₹${formatInr(progress.remaining)}\n`;
    else text += `Goal reached — thank you!\n`;
  }
  if (pool.contributors.length) {
    text += `\nContributors:\n`;
    pool.contributors.forEach((c) => {
      text += `• ${c.name}: ₹${formatInr(c.amount)}\n`;
    });
  }
  if (url) text += `\nSee the pool:\n${url}\n`;
  text += `\nCollected on Udharwale — free to use for now.`;
  return text;
}

export const GIFT_POOL_LIMITS = {
  maxContributors: MAX_CONTRIBUTORS,
  maxMoney: MAX_MONEY,
};
