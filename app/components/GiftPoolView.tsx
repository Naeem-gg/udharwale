'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Gift,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import CreatorCredit from './CreatorCredit';
import { useHistoryLayer } from '@/lib/useHistoryLayer';
import type { Contact } from './types';
import {
  GIFT_POOL_LIMITS,
  type GiftContributor,
  type SavedGiftPool,
  createGiftPool,
  decodeGiftPool,
  deleteGiftPool,
  encodeGiftPool,
  formatGiftShareText,
  formatInr,
  giftPoolProgress,
  giftPoolSharePath,
  listGiftPools,
  moneyInputValue,
  renameGiftPool,
  roundMoney,
  saveGiftPool,
} from '@/lib/gift-pool';

type View = 'list' | 'detail' | 'link';

function parseMoney(raw: string) {
  const cleaned = raw.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
  if (!cleaned || cleaned === '.') return 0;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return 0;
  return roundMoney(Math.min(value, GIFT_POOL_LIMITS.maxMoney));
}

function sanitizeMoneyInput(raw: string) {
  return raw.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
}

function newContributorId() {
  return `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
}

export default function GiftPoolView({
  standalone = false,
  contacts = [],
  userName = 'You',
  onBack,
}: {
  standalone?: boolean;
  contacts?: Contact[];
  userName?: string;
  onBack?: () => void;
}) {
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>('list');
  const [pools, setPools] = useState<SavedGiftPool[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('Gift pool');
  const [goalText, setGoalText] = useState('');
  const [note, setNote] = useState('');
  const [contributors, setContributors] = useState<GiftContributor[]>([]);
  const [amountText, setAmountText] = useState<Record<string, string>>({});
  const [origin, setOrigin] = useState('');
  const [linkOnly, setLinkOnly] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [copied, setCopied] = useState<'link' | 'text' | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [friendPickerOpen, setFriendPickerOpen] = useState(false);
  const [friendQuery, setFriendQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useHistoryLayer(friendPickerOpen, () => {
    setFriendPickerOpen(false);
    setFriendQuery('');
  });
  useHistoryLayer(!!confirmDeleteId, () => setConfirmDeleteId(null));
  useHistoryLayer(!!renamingId, () => {
    setRenamingId(null);
    setRenameText('');
  });

  const refreshList = () => setPools(listGiftPools());

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === 'function');
    refreshList();

    const code = new URLSearchParams(window.location.search).get('g');
    if (code) {
      const decoded = decodeGiftPool(code);
      if (decoded) {
        setTitle(decoded.title);
        setGoalText(decoded.goal > 0 ? moneyInputValue(decoded.goal) : '');
        setNote(decoded.note);
        setContributors(decoded.contributors);
        setAmountText(
          Object.fromEntries(
            decoded.contributors.map((c) => [c.id, c.amount ? moneyInputValue(c.amount) : ''])
          )
        );
        setActiveId(null);
        setLinkOnly(true);
        setView('link');
      } else {
        setLinkError(true);
      }
    }
    setReady(true);
  }, []);

  const draftPool: SavedGiftPool = useMemo(
    () => ({
      id: activeId || 'draft',
      title: title.trim() || 'Gift pool',
      goal: parseMoney(goalText),
      note: note.trim(),
      contributors: contributors.map((c) => ({
        ...c,
        amount: parseMoney(amountText[c.id] ?? moneyInputValue(c.amount)),
      })),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [activeId, title, goalText, note, contributors, amountText]
  );

  const progress = giftPoolProgress(draftPool);
  const shareCode = encodeGiftPool(draftPool);
  const shareUrl = origin ? `${origin}${giftPoolSharePath(shareCode)}` : giftPoolSharePath(shareCode);
  const shareText = formatGiftShareText(draftPool, shareUrl);

  const friendOptions = useMemo(() => {
    const q = friendQuery.trim().toLowerCase();
    const taken = new Set(
      contributors.map((c) => (c.contactId || c.name.trim().toLowerCase())).filter(Boolean)
    );
    return contacts
      .filter((c) => {
        if (taken.has(c.id) || taken.has(c.name.trim().toLowerCase())) return false;
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || c.phone.includes(q);
      })
      .slice(0, 40);
  }, [contacts, contributors, friendQuery]);

  const persistIfOwned = (next: Partial<SavedGiftPool> & { contributors?: GiftContributor[] }) => {
    if (linkOnly || !activeId) return;
    const current = pools.find((p) => p.id === activeId);
    if (!current) return;
    const saved = saveGiftPool({
      ...current,
      title: next.title ?? title,
      goal: next.goal ?? parseMoney(goalText),
      note: next.note ?? note,
      contributors: next.contributors ?? draftPool.contributors,
    });
    setPools((prev) => prev.map((p) => (p.id === saved.id ? saved : p)));
  };

  const handleNew = () => {
    const created = createGiftPool({
      title: 'New gift pool',
      goal: 0,
      note: '',
      contributors: [{ id: newContributorId(), name: userName || 'You', amount: 0 }],
    });
    refreshList();
    openSaved(created.id);
  };

  const openSaved = (id: string) => {
    const pool = pools.find((p) => p.id === id) || listGiftPools().find((p) => p.id === id);
    if (!pool) return;
    setActiveId(pool.id);
    setTitle(pool.title);
    setGoalText(pool.goal > 0 ? moneyInputValue(pool.goal) : '');
    setNote(pool.note);
    setContributors(pool.contributors);
    setAmountText(
      Object.fromEntries(pool.contributors.map((c) => [c.id, c.amount ? moneyInputValue(c.amount) : '']))
    );
    setLinkOnly(false);
    setView('detail');
  };

  const addBlankContributor = () => {
    if (contributors.length >= GIFT_POOL_LIMITS.maxContributors) return;
    const id = newContributorId();
    const next = [...contributors, { id, name: '', amount: 0 }];
    setContributors(next);
    setAmountText((prev) => ({ ...prev, [id]: '' }));
    persistIfOwned({ contributors: next });
  };

  const addFriend = (contact: Contact) => {
    if (contributors.length >= GIFT_POOL_LIMITS.maxContributors) return;
    const id = newContributorId();
    const next = [
      ...contributors,
      { id, name: contact.name, amount: 0, contactId: contact.id },
    ];
    setContributors(next);
    setAmountText((prev) => ({ ...prev, [id]: '' }));
    setFriendPickerOpen(false);
    setFriendQuery('');
    persistIfOwned({ contributors: next });
  };

  const updateContributorName = (id: string, name: string) => {
    const next = contributors.map((c) => (c.id === id ? { ...c, name } : c));
    setContributors(next);
  };

  const commitContributorName = (id: string) => {
    persistIfOwned({
      contributors: contributors.map((c) =>
        c.id === id
          ? { ...c, name: c.name.trim() || 'Friend', amount: parseMoney(amountText[id] || '') }
          : { ...c, amount: parseMoney(amountText[c.id] || '') }
      ),
    });
  };

  const updateAmount = (id: string, raw: string) => {
    const cleaned = sanitizeMoneyInput(raw);
    setAmountText((prev) => ({ ...prev, [id]: cleaned }));
  };

  const commitAmount = (id: string) => {
    const amount = parseMoney(amountText[id] || '');
    const next = contributors.map((c) => (c.id === id ? { ...c, amount } : c));
    setContributors(next);
    setAmountText((prev) => ({ ...prev, [id]: amount ? moneyInputValue(amount) : '' }));
    persistIfOwned({ contributors: next });
  };

  const removeContributor = (id: string) => {
    const next = contributors.filter((c) => c.id !== id);
    setContributors(next);
    persistIfOwned({ contributors: next });
  };

  const commitMeta = () => {
    persistIfOwned({
      title: title.trim() || 'Gift pool',
      goal: parseMoney(goalText),
      note: note.trim(),
      contributors: draftPool.contributors,
    });
  };

  const saveLinkLocally = () => {
    const created = createGiftPool({
      title: draftPool.title,
      goal: draftPool.goal,
      note: draftPool.note,
      contributors: draftPool.contributors,
    });
    refreshList();
    setLinkOnly(false);
    openSaved(created.id);
  };

  const copyShare = async (kind: 'link' | 'text') => {
    try {
      await navigator.clipboard.writeText(kind === 'link' ? shareUrl : shareText);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      /* ignore */
    }
  };

  const sharePool = async () => {
    if (!canShare) {
      await copyShare('text');
      return;
    }
    try {
      await navigator.share({ title: draftPool.title, text: shareText });
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') await copyShare('text');
    }
  };

  const headerBack = () => {
    if (view === 'detail' || view === 'link') {
      return (
        <button
          type="button"
          onClick={() => {
            if (linkOnly && standalone) {
              window.location.href = '/dashboard?tab=shared&tool=gift';
              return;
            }
            commitMeta();
            setView('list');
            setActiveId(null);
            setLinkOnly(false);
            refreshList();
          }}
          className="flex h-10 w-10 items-center justify-center rounded-full"
          style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border-soft)' }}
          aria-label="Back"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      );
    }
    if (onBack) {
      return (
        <button
          type="button"
          onClick={onBack}
          className="flex h-10 w-10 items-center justify-center rounded-full"
          style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)', border: '1px solid var(--border-soft)' }}
          aria-label="Back to Shared"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      );
    }
    return (
      <span
        className="flex h-10 w-10 items-center justify-center rounded-full"
        style={{ background: 'rgba(237,73,86,0.12)', color: '#ed4956' }}
      >
        <Gift className="h-5 w-5" />
      </span>
    );
  };

  if (!ready) {
    return (
      <div className="flex flex-1 items-center justify-center" style={{ background: 'var(--bg-base)' }}>
        <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          Loading…
        </p>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden" style={{ background: 'var(--bg-base)' }}>
      <header
        className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
        style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-soft)' }}
      >
        {headerBack()}
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            {view === 'list' ? 'Gift pools' : draftPool.title}
          </p>
          <p className="truncate text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            {view === 'list'
              ? 'Collect together · saved on this phone'
              : linkOnly
                ? 'Shared pool link'
                : progress.openEnded
                  ? `₹${formatInr(progress.raised)} raised`
                  : progress.complete
                    ? 'Goal reached'
                    : `₹${formatInr(progress.raised)} of ₹${formatInr(progress.goal)}`}
          </p>
        </div>
        {view === 'list' ? (
          <button type="button" onClick={handleNew} className="btn-primary !min-h-9 !px-3 !text-xs">
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        ) : null}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {linkError ? (
          <p
            className="mb-3 rounded-xl px-3 py-2 text-xs font-semibold"
            style={{ background: 'rgba(194,59,74,0.1)', color: 'var(--rose)' }}
          >
            That gift link could not be opened.
          </p>
        ) : null}

        {view === 'list' ? (
          <div className="space-y-2">
            {pools.length === 0 ? (
              <div
                className="rounded-2xl px-5 py-10 text-center"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
              >
                <div
                  className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl"
                  style={{ background: 'rgba(237,73,86,0.12)', color: '#ed4956' }}
                >
                  <Gift className="h-6 w-6" />
                </div>
                <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  No gift pools yet
                </p>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                  Collect for a birthday gift, wedding, or farewell — track who put in what.
                </p>
                <button type="button" onClick={handleNew} className="btn-primary mt-5 mx-auto">
                  Start a pool
                </button>
              </div>
            ) : (
              pools.map((pool) => {
                const prog = giftPoolProgress(pool);
                return (
                  <div
                    key={pool.id}
                    className="rounded-2xl px-3 py-3"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
                  >
                    <button type="button" onClick={() => openSaved(pool.id)} className="w-full text-left">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            {pool.title}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                            ₹{formatInr(prog.raised)}
                            {prog.openEnded ? ' raised' : ` / ₹${formatInr(prog.goal)}`}
                            {' · '}
                            {pool.contributors.length} people
                          </p>
                        </div>
                        <p
                          className="shrink-0 text-[11px] font-bold"
                          style={{ color: prog.complete ? 'var(--emerald)' : 'var(--text-secondary)' }}
                        >
                          {prog.openEnded ? 'Open' : prog.complete ? 'Done' : `${prog.percent}%`}
                        </p>
                      </div>
                      {!prog.openEnded ? (
                        <div className="mt-2 h-1 overflow-hidden rounded-full" style={{ background: 'var(--bg-raised)' }}>
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${prog.percent}%`,
                              background: prog.complete ? 'var(--emerald)' : '#ed4956',
                            }}
                          />
                        </div>
                      ) : null}
                    </button>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(pool.id);
                          setRenameText(pool.title);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold"
                        style={{ color: 'var(--text-secondary)', background: 'var(--bg-raised)' }}
                      >
                        <Pencil className="h-3 w-3" />
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(pool.id)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold"
                        style={{ color: 'var(--rose)', background: 'rgba(194,59,74,0.08)' }}
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  </div>
                );
              })
            )}
            <CreatorCredit withProduct className="mt-8 pb-2" />
          </div>
        ) : (
          <div className="space-y-4">
            {/* Progress */}
            <div
              className="rounded-2xl px-4 py-4"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
            >
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: '#ed4956' }}>
                    Raised
                  </p>
                  <p className="mt-1 text-2xl font-extrabold" style={{ color: 'var(--text-primary)' }}>
                    ₹{formatInr(progress.raised)}
                  </p>
                </div>
                <p className="text-sm font-bold" style={{ color: 'var(--text-muted)' }}>
                  {progress.openEnded
                    ? 'No goal set'
                    : progress.complete
                      ? 'Goal reached'
                      : `₹${formatInr(progress.remaining)} to go`}
                </p>
              </div>
              {!progress.openEnded ? (
                <div className="mt-3 h-2 overflow-hidden rounded-full" style={{ background: 'var(--bg-raised)' }}>
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${progress.percent}%`,
                      background: progress.complete ? 'var(--emerald)' : '#ed4956',
                    }}
                  />
                </div>
              ) : null}
            </div>

            {/* Meta */}
            {!linkOnly ? (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    For
                  </label>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onBlur={commitMeta}
                    className="input-field"
                    placeholder="e.g. Rohit’s wedding gift"
                    maxLength={48}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Goal ₹
                    </label>
                    <input
                      inputMode="decimal"
                      value={goalText}
                      onChange={(e) => setGoalText(sanitizeMoneyInput(e.target.value))}
                      onBlur={commitMeta}
                      className="input-field"
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Note
                    </label>
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      onBlur={commitMeta}
                      className="input-field"
                      placeholder="Optional"
                      maxLength={120}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div
                className="rounded-2xl px-4 py-3"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
              >
                {draftPool.note ? (
                  <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
                    {draftPool.note}
                  </p>
                ) : (
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    Shared contribution pool
                  </p>
                )}
                {!progress.openEnded ? (
                  <p className="mt-1 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Goal ₹{formatInr(progress.goal)}
                  </p>
                ) : null}
              </div>
            )}

            {/* Contributors */}
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Contributors
                </p>
                {!linkOnly ? (
                  <div className="flex gap-2">
                    {contacts.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setFriendPickerOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
                        style={{ background: 'var(--bg-raised)', color: 'var(--primary)' }}
                      >
                        <Users className="h-3 w-3" />
                        Friends
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={addBlankContributor}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold"
                      style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)' }}
                    >
                      <Plus className="h-3 w-3" />
                      Add
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2">
                {contributors.length === 0 ? (
                  <p
                    className="rounded-xl px-3 py-3 text-sm"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}
                  >
                    No one yet — add friends as they chip in.
                  </p>
                ) : (
                  contributors.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center gap-2 rounded-2xl px-3 py-2.5"
                      style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
                    >
                      <div className="min-w-0 flex-1">
                        {linkOnly ? (
                          <p className="truncate text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            {c.name || 'Friend'}
                          </p>
                        ) : (
                          <input
                            value={c.name}
                            onChange={(e) => updateContributorName(c.id, e.target.value)}
                            onBlur={() => commitContributorName(c.id)}
                            className="w-full bg-transparent text-sm font-bold outline-none"
                            style={{ color: 'var(--text-primary)' }}
                            placeholder="Name"
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                          ₹
                        </span>
                        {linkOnly ? (
                          <span className="min-w-[4rem] text-right text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            {formatInr(c.amount)}
                          </span>
                        ) : (
                          <input
                            inputMode="decimal"
                            value={amountText[c.id] ?? ''}
                            onChange={(e) => updateAmount(c.id, e.target.value)}
                            onBlur={() => commitAmount(c.id)}
                            className="w-20 bg-transparent text-right text-sm font-bold outline-none"
                            style={{ color: 'var(--text-primary)' }}
                            placeholder="0"
                          />
                        )}
                      </div>
                      {!linkOnly ? (
                        <button
                          type="button"
                          onClick={() => removeContributor(c.id)}
                          className="rounded-lg p-1.5"
                          style={{ color: 'var(--text-faint)' }}
                          aria-label="Remove"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Share */}
            <div
              className="space-y-2 rounded-2xl px-4 py-4"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
            >
              <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                Invite others
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Share the pool link so friends can see the goal and who’s in.
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <button type="button" onClick={() => void sharePool()} className="btn-primary w-full">
                  <Share2 className="h-4 w-4" />
                  Share pool
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyShare('link')}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px solid var(--border-soft)' }}
                  >
                    {copied === 'link' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === 'link' ? 'Copied' : 'Copy link'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyShare('text')}
                    className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl text-xs font-bold"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px solid var(--border-soft)' }}
                  >
                    {copied === 'text' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied === 'text' ? 'Copied' : 'Copy text'}
                  </button>
                </div>
              </div>
              {linkOnly ? (
                <button type="button" onClick={saveLinkLocally} className="btn-primary mt-2 w-full">
                  Save to my pools
                </button>
              ) : null}
            </div>

            <CreatorCredit withProduct className="pt-2 pb-2" />
          </div>
        )}
      </div>

      {friendPickerOpen ? (
        <div className="absolute inset-0 z-40 flex flex-col" style={{ background: 'var(--bg-base)' }}>
          <div
            className="flex items-center gap-2 px-4 py-3"
            style={{ borderBottom: '1px solid var(--border-soft)', background: 'var(--bg-surface)' }}
          >
            <button
              type="button"
              onClick={() => {
                setFriendPickerOpen(false);
                setFriendQuery('');
              }}
              className="rounded-full p-2"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
            <input
              autoFocus
              value={friendQuery}
              onChange={(e) => setFriendQuery(e.target.value)}
              placeholder="Search friends…"
              className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none"
              style={{ color: 'var(--text-primary)' }}
            />
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-3">
            {friendOptions.length === 0 ? (
              <p className="py-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                No matching friends
              </p>
            ) : (
              friendOptions.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => addFriend(c)}
                  className="mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left"
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
                >
                  <span className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                    {c.name}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}

      {renamingId ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.45)' }} onClick={() => setRenamingId(null)} />
          <div
            className="relative w-full max-w-md rounded-t-3xl px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
          >
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Rename pool
            </h3>
            <input
              autoFocus
              value={renameText}
              onChange={(e) => setRenameText(e.target.value)}
              className="input-field mt-3"
              maxLength={48}
            />
            <button
              type="button"
              className="btn-primary mt-4 w-full"
              onClick={() => {
                if (renamingId) {
                  renameGiftPool(renamingId, renameText.trim() || 'Gift pool');
                  refreshList();
                }
                setRenamingId(null);
              }}
            >
              Save
            </button>
          </div>
        </div>
      ) : null}

      {confirmDeleteId ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={() => setConfirmDeleteId(null)} />
          <div
            className="relative w-full max-w-sm rounded-2xl p-5"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
          >
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Delete this pool?
            </h3>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              It will be removed from this phone only.
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="flex-1 rounded-xl py-2.5 text-sm font-bold"
                style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteGiftPool(confirmDeleteId);
                  setConfirmDeleteId(null);
                  refreshList();
                }}
                className="flex-1 rounded-xl py-2.5 text-sm font-bold text-white"
                style={{ background: 'var(--rose)' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
