'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  Copy,
  Link2,
  Pencil,
  Plus,
  Share2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import BrandMark from './BrandMark';
import CreatorCredit from './CreatorCredit';
import { useHistoryLayer } from '@/lib/useHistoryLayer';
import type { Contact } from './types';
import {
  BILL_SPLIT_LIMITS,
  type BillPerson,
  type SavedSplit,
  billSharePath,
  createSavedSplit,
  decodeBill,
  deleteSplit,
  draftFromSaved,
  encodeBill,
  formatBillShareText,
  formatInr,
  getSavedSplit,
  listSavedSplits,
  moneyInputValue,
  renameSplit,
  roundMoney,
  saveDraftAsSplit,
  saveSplit,
  settleBill,
  splitProgress,
  toggleTransferSettled,
  transferKey,
} from '@/lib/bill-split';

const YOU_ID = 'you';

type FriendPick = { id: string; name: string; contactId?: string; subtitle?: string };
type View = 'list' | 'detail' | 'link';

function letterName(index: number) {
  return index < 26 ? String.fromCharCode(65 + index) : `P${index + 1}`;
}

function isPlaceholderName(name: string) {
  const trimmed = name.trim();
  return /^[A-Z]$/.test(trimmed) || /^P\d+$/i.test(trimmed) || /^Friend\s*\d+$/i.test(trimmed);
}

function normalizeName(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function parseMoney(raw: string) {
  const cleaned = raw.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
  if (!cleaned || cleaned === '.') return 0;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < 0) return 0;
  return roundMoney(Math.min(value, BILL_SPLIT_LIMITS.maxMoney));
}

function sanitizeMoneyInput(raw: string) {
  return raw.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
}

function initials(name: string) {
  return (name.trim().charAt(0) || '?').toUpperCase();
}

export default function BillSplitView({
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
  const [splits, setSplits] = useState<SavedSplit[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('New split');
  const [totalText, setTotalText] = useState('');
  const [people, setPeople] = useState<BillPerson[]>([
    { id: 'p1', name: 'A', paid: 0 },
    { id: 'p2', name: 'B', paid: 0 },
  ]);
  const [paidText, setPaidText] = useState<Record<string, string>>({});
  const [settledKeys, setSettledKeys] = useState<string[]>([]);
  const [origin, setOrigin] = useState('');
  const [linkOnly, setLinkOnly] = useState(false);
  const [linkError, setLinkError] = useState(false);
  const [copied, setCopied] = useState<'link' | 'text' | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [friendPickerOpen, setFriendPickerOpen] = useState(false);
  const [friendQuery, setFriendQuery] = useState('');
  const [replacePersonId, setReplacePersonId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const skipSave = useRef(false);

  useHistoryLayer(friendPickerOpen, () => {
    setFriendPickerOpen(false);
    setReplacePersonId(null);
    setFriendQuery('');
  });
  useHistoryLayer(Boolean(renamingId), () => {
    setRenamingId(null);
    setRenameText('');
  });
  useHistoryLayer(Boolean(confirmDeleteId), () => setConfirmDeleteId(null));

  const draft = useMemo(
    () => ({
      title: title.trim() || 'Bill',
      total: parseMoney(totalText),
      people: people.map((person) => ({
        ...person,
        paid: parseMoney(paidText[person.id] ?? ''),
      })),
    }),
    [title, totalText, people, paidText]
  );

  const result = useMemo(() => settleBill(draft), [draft]);
  const progress = useMemo(() => splitProgress(result, settledKeys), [result, settledKeys]);

  const refreshList = () => setSplits(listSavedSplits());

  function loadSplit(split: SavedSplit, options?: { linkOnly?: boolean }) {
    skipSave.current = true;
    setActiveId(split.id);
    setTitle(split.title);
    setTotalText(split.total ? moneyInputValue(split.total) : '');
    setPeople(split.people.map((person) => ({ ...person })));
    const paid: Record<string, string> = {};
    split.people.forEach((person) => {
      paid[person.id] = moneyInputValue(person.paid);
    });
    setPaidText(paid);
    setSettledKeys([...(split.settledKeys || [])]);
    setLinkOnly(Boolean(options?.linkOnly));
    setView(options?.linkOnly ? 'link' : 'detail');
    window.setTimeout(() => {
      skipSave.current = false;
    }, 0);
  }

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === 'function');
    const code = new URLSearchParams(window.location.search).get('b');
    if (code) {
      const parsed = decodeBill(code);
      if (parsed) {
        const temp: SavedSplit = {
          id: `link_${Date.now().toString(36)}`,
          title: parsed.title,
          total: parsed.total,
          people: parsed.people,
          settledKeys: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        loadSplit(temp, { linkOnly: true });
      } else {
        setLinkError(true);
        refreshList();
        setView('list');
      }
    } else {
      refreshList();
      setView('list');
    }
    setReady(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave detail edits
  useEffect(() => {
    if (!ready || skipSave.current || linkOnly || !activeId || view !== 'detail') return;
    if (activeId.startsWith('link_')) return;
    const handle = window.setTimeout(() => {
      const saved = saveSplit({
        id: activeId,
        title: draft.title,
        total: draft.total,
        people: draft.people,
        settledKeys,
        createdAt: getSavedSplit(activeId)?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setSettledKeys(saved.settledKeys);
      refreshList();
    }, 280);
    return () => window.clearTimeout(handle);
  }, [ready, linkOnly, activeId, view, draft, settledKeys]);

  const friendOptions = useMemo<FriendPick[]>(() => {
    const you: FriendPick = {
      id: YOU_ID,
      name: userName.trim() || 'You',
      contactId: YOU_ID,
      subtitle: 'You',
    };
    const friends = contacts
      .filter((contact) => !contact.isSample)
      .map((contact) => ({
        id: contact.id,
        name: contact.name,
        contactId: contact.id,
        subtitle: contact.phone,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return [you, ...friends];
  }, [contacts, userName]);

  const filteredFriends = useMemo(() => {
    const q = friendQuery.trim().toLowerCase();
    if (!q) return friendOptions;
    return friendOptions.filter(
      (friend) =>
        friend.name.toLowerCase().includes(q) ||
        (friend.subtitle || '').toLowerCase().includes(q)
    );
  }, [friendOptions, friendQuery]);

  const hasFriends = contacts.some((contact) => !contact.isSample);

  function goList() {
    setView('list');
    setActiveId(null);
    setLinkOnly(false);
    refreshList();
    if (standalone) window.history.replaceState(null, '', '/split');
  }

  function handleNew() {
    const created = createSavedSplit({
      title: 'New split',
      total: 0,
      people: [
        { id: 'p1', name: userName.trim() || 'You', paid: 0, contactId: YOU_ID },
        { id: 'p2', name: 'B', paid: 0 },
      ],
    });
    refreshList();
    loadSplit(created);
  }

  function openSaved(id: string) {
    const split = getSavedSplit(id);
    if (split) loadSplit(split);
  }

  function startRename(split: SavedSplit) {
    setRenamingId(split.id);
    setRenameText(split.title);
  }

  function commitRename() {
    if (!renamingId) return;
    renameSplit(renamingId, renameText);
    setRenamingId(null);
    setRenameText('');
    refreshList();
    if (activeId === renamingId) setTitle(renameText.trim().slice(0, 40) || title);
  }

  function confirmDelete(id: string) {
    deleteSplit(id);
    setConfirmDeleteId(null);
    if (activeId === id) goList();
    else refreshList();
  }

  function addPerson() {
    if (people.length >= BILL_SPLIT_LIMITS.maxPeople) return;
    const index = people.length;
    setPeople((current) => [
      ...current,
      { id: `p${Date.now()}_${index}`, name: letterName(index), paid: 0 },
    ]);
  }

  function removePerson(id: string) {
    if (people.length <= BILL_SPLIT_LIMITS.minPeople) return;
    setPeople((current) => current.filter((person) => person.id !== id));
    setPaidText((current) => {
      const next = { ...current };
      delete next[id];
      return next;
    });
  }

  function personAlreadyAdded(pick: FriendPick, exceptId?: string | null) {
    return people.some((person) => {
      if (exceptId && person.id === exceptId) return false;
      if (pick.contactId && person.contactId === pick.contactId) return true;
      return normalizeName(person.name) === normalizeName(pick.name) && !isPlaceholderName(person.name);
    });
  }

  function applyFriend(pick: FriendPick) {
    if (personAlreadyAdded(pick, replacePersonId)) return;
    const linked = {
      name: pick.name.slice(0, 24),
      contactId: pick.contactId || (pick.id === YOU_ID ? YOU_ID : undefined),
    };
    if (replacePersonId) {
      setPeople((current) =>
        current.map((person) => (person.id === replacePersonId ? { ...person, ...linked } : person))
      );
    } else {
      const blank = people.find((person) => isPlaceholderName(person.name) && !person.contactId);
      if (blank) {
        setPeople((current) =>
          current.map((person) => (person.id === blank.id ? { ...person, ...linked } : person))
        );
      } else if (people.length < BILL_SPLIT_LIMITS.maxPeople) {
        setPeople((current) => [
          ...current,
          {
            id: `friend_${pick.contactId || pick.id}_${Date.now()}`,
            paid: 0,
            ...linked,
          },
        ]);
      }
    }
    setFriendPickerOpen(false);
    setReplacePersonId(null);
    setFriendQuery('');
  }

  function markTransfer(fromId: string, toId: string) {
    if (linkOnly || !activeId || activeId.startsWith('link_')) {
      const key = transferKey(fromId, toId);
      setSettledKeys((current) =>
        current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
      );
      return;
    }
    const updated = toggleTransferSettled(activeId, fromId, toId);
    if (updated) {
      setSettledKeys(updated.settledKeys);
      refreshList();
    }
  }

  function saveLinkLocally() {
    const saved = saveDraftAsSplit(draft, settledKeys);
    refreshList();
    loadSplit(saved);
    if (standalone) {
      window.history.replaceState(null, '', billSharePath(encodeBill(draft)));
    }
  }

  const shareCode = result.balanced ? encodeBill(draft) : '';
  const shareUrl = shareCode ? `${origin}${billSharePath(shareCode)}` : '';
  const shareText = shareUrl ? formatBillShareText(draft, shareUrl, settledKeys) : '';

  async function copyValue(value: string, kind: 'link' | 'text') {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied((current) => (current === kind ? null : current)), 1400);
    } catch {
      setCopied(null);
    }
  }

  async function nativeShare() {
    if (!shareUrl || !navigator.share) return;
    try {
      await navigator.share({
        title: `${draft.title} split`,
        text: formatBillShareText(draft, undefined, settledKeys),
        url: shareUrl,
      });
    } catch {
      /* dismissed */
    }
  }

  const gapLabel =
    draft.total <= 0
      ? 'Add the bill total'
      : result.gap < -0.009
        ? `₹${formatInr(Math.abs(result.gap))} left`
        : result.gap > 0.009
          ? `₹${formatInr(result.gap)} over`
          : 'Balanced';

  if (!ready) {
    return (
      <div className="flex flex-1 items-center justify-center" style={{ background: 'var(--bg-base)' }}>
        <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
          Loading…
        </p>
      </div>
    );
  }

  const headerBack = () => {
    if (view === 'detail' || view === 'link') {
      if (linkOnly && standalone) return null;
      return (
        <button
          type="button"
          onClick={goList}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
          style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
      );
    }
    if (onBack) {
      return (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl"
          style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
          aria-label="Back to Shared"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
      );
    }
    if (standalone) return <BrandMark size={30} />;
    return null;
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden" style={{ background: 'var(--bg-base)' }}>
      <header
        className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
        style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-soft)' }}
      >
        {headerBack()}
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold" style={{ color: 'var(--text-primary)' }}>
            {view === 'list' ? 'Splits' : draft.title || 'Split'}
          </p>
          <p className="truncate text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            {view === 'list'
              ? 'Saved on this phone'
              : linkOnly
                ? 'Shared link'
                : result.balanced
                  ? `${progress.settledCount}/${progress.totalTransfers || 0} settled`
                  : gapLabel}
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
          <p className="mb-3 rounded-xl px-3 py-2 text-xs font-semibold" style={{ background: 'var(--rose-glow)', color: 'var(--rose)' }}>
            That share link could not be opened.
          </p>
        ) : null}

        {view === 'list' ? (
          <div className="space-y-2">
            {splits.length === 0 ? (
              <div className="rounded-2xl px-5 py-10 text-center" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}>
                <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                  No splits yet
                </p>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                  Save a dinner bill, mark who paid whom, and share the link.
                </p>
                <button type="button" onClick={handleNew} className="btn-primary mt-5 mx-auto">
                  Create a split
                </button>
              </div>
            ) : (
              splits.map((split) => {
                const summary = settleBill(draftFromSaved(split));
                const prog = splitProgress(summary, split.settledKeys);
                return (
                  <div
                    key={split.id}
                    className="rounded-2xl px-3 py-3"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
                  >
                    <button type="button" onClick={() => openSaved(split.id)} className="w-full text-left">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                            {split.title}
                          </p>
                          <p className="mt-0.5 text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                            ₹{formatInr(split.total)} · {split.people.length} people
                          </p>
                        </div>
                        <p
                          className="shrink-0 text-[11px] font-bold"
                          style={{ color: prog.allSettled ? 'var(--emerald)' : 'var(--text-secondary)' }}
                        >
                          {summary.transfers.length === 0
                            ? 'Even'
                            : prog.allSettled
                              ? 'All paid'
                              : `${prog.settledCount}/${prog.totalTransfers} paid`}
                        </p>
                      </div>
                      {summary.transfers.length > 0 ? (
                        <div className="mt-2 h-1 overflow-hidden rounded-full" style={{ background: 'var(--bg-raised)' }}>
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${prog.totalDebt > 0 ? (prog.settledAmount / prog.totalDebt) * 100 : 100}%`,
                              background: prog.allSettled ? 'var(--emerald)' : 'var(--primary)',
                            }}
                          />
                        </div>
                      ) : null}
                    </button>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startRename(split)}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold"
                        style={{ color: 'var(--text-secondary)', background: 'var(--bg-raised)' }}
                      >
                        <Pencil className="h-3 w-3" />
                        Rename
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(split.id)}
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
        ) : null}

        {(view === 'detail' || view === 'link') && (
          <div className="space-y-5">
            {/* Bill */}
            <section className="space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Name
                </span>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value.slice(0, 40))}
                  className="input-field font-bold"
                  placeholder="Dinner"
                  disabled={linkOnly}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Bill total
                </span>
                <div className="relative">
                  <span
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    ₹
                  </span>
                  <input
                    inputMode="decimal"
                    value={totalText}
                    onChange={(event) => setTotalText(sanitizeMoneyInput(event.target.value))}
                    className="input-field pl-8 text-lg font-bold tabular-nums"
                    placeholder="0"
                    disabled={linkOnly}
                  />
                </div>
              </label>
              {draft.total > 0 ? (
                <p className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  ₹{formatInr(result.perHead)} each · {people.length} people · {gapLabel}
                </p>
              ) : null}
            </section>

            {/* People — always editable after create */}
            <section>
              <div className="mb-1 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    People
                  </p>
                  <p className="text-[11px] font-semibold" style={{ color: 'var(--text-faint)' }}>
                    {linkOnly ? 'View only on this link' : 'Edit names anytime · amount = what they paid the bill'}
                  </p>
                </div>
                {!linkOnly ? (
                  <div className="flex items-center gap-2">
                    {!standalone ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReplacePersonId(null);
                          setFriendPickerOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold"
                        style={{ color: 'var(--primary)' }}
                      >
                        <Users className="h-3.5 w-3.5" />
                        Friends
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={addPerson}
                      disabled={people.length >= BILL_SPLIT_LIMITS.maxPeople}
                      className="inline-flex items-center gap-1 text-[11px] font-bold disabled:opacity-40"
                      style={{ color: 'var(--primary)' }}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add person
                    </button>
                  </div>
                ) : null}
              </div>

              <div className="overflow-hidden rounded-2xl" style={{ border: '1px solid var(--border-soft)', background: 'var(--bg-surface)' }}>
                <div
                  className="grid grid-cols-[1fr_5.5rem_auto] gap-2 px-3 py-2 text-[10px] font-bold uppercase tracking-wide"
                  style={{ color: 'var(--text-faint)', background: 'var(--bg-raised)' }}
                >
                  <span>Name</span>
                  <span>Paid bill</span>
                  <span className="w-7" />
                </div>
                {people.map((person, index) => (
                  <div
                    key={person.id}
                    className="grid grid-cols-[1fr_5.5rem_auto] items-center gap-2 px-3 py-2.5"
                    style={{ borderTop: '1px solid var(--border-soft)' }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                        style={{ background: 'var(--primary)' }}
                      >
                        {initials(person.name || letterName(index))}
                      </span>
                      <input
                        value={person.name}
                        disabled={linkOnly}
                        onChange={(event) =>
                          setPeople((current) =>
                            current.map((item) =>
                              item.id === person.id
                                ? { ...item, name: event.target.value.slice(0, 24), contactId: undefined }
                                : item
                            )
                          )
                        }
                        onFocus={(event) => {
                          if (isPlaceholderName(event.currentTarget.value)) event.currentTarget.select();
                        }}
                        className="min-w-0 flex-1 rounded-lg px-2 py-1.5 text-sm font-bold outline-none"
                        style={{
                          color: 'var(--text-primary)',
                          background: linkOnly ? 'transparent' : 'var(--bg-raised)',
                        }}
                        placeholder="Type a name"
                        aria-label={`Person ${index + 1} name`}
                      />
                    </div>
                    <div className="relative">
                      <span
                        className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-xs font-bold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        ₹
                      </span>
                      <input
                        inputMode="decimal"
                        disabled={linkOnly}
                        value={paidText[person.id] ?? ''}
                        onChange={(event) =>
                          setPaidText((current) => ({
                            ...current,
                            [person.id]: sanitizeMoneyInput(event.target.value),
                          }))
                        }
                        className="w-full rounded-lg py-1.5 pl-5 pr-2 text-sm font-bold tabular-nums outline-none"
                        style={{ background: 'var(--bg-raised)', color: 'var(--text-primary)' }}
                        placeholder="0"
                        aria-label={`${person.name || letterName(index)} paid toward the bill`}
                      />
                    </div>
                    {!linkOnly && people.length > BILL_SPLIT_LIMITS.minPeople ? (
                      <button
                        type="button"
                        onClick={() => removePerson(person.id)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg"
                        style={{ color: 'var(--text-faint)' }}
                        aria-label={`Remove ${person.name || letterName(index)}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span className="w-7" />
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Settlements */}
            <section>
              <div className="mb-1 flex items-end justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>
                    Settlements
                  </p>
                  <p className="text-[11px] font-semibold" style={{ color: 'var(--text-faint)' }}>
                    Who should pay whom next — mark when money is sent
                  </p>
                </div>
                {result.balanced && result.transfers.length > 0 ? (
                  <p className="text-[11px] font-bold" style={{ color: 'var(--text-secondary)' }}>
                    ₹{formatInr(progress.settledAmount)} / ₹{formatInr(progress.totalDebt)} done
                  </p>
                ) : null}
              </div>

              {!result.balanced ? (
                <p
                  className="rounded-2xl px-4 py-4 text-sm font-semibold"
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', color: 'var(--text-secondary)' }}
                >
                  {draft.total <= 0
                    ? 'Enter the bill total and who paid to see settlements.'
                    : `Collected ₹${formatInr(result.paidTotal)}. ${gapLabel} before we can settle.`}
                </p>
              ) : result.transfers.length === 0 ? (
                <p
                  className="rounded-2xl px-4 py-4 text-sm font-semibold"
                  style={{ background: 'rgba(4,120,87,0.1)', color: 'var(--emerald)' }}
                >
                  Everyone is even — nothing to settle.
                </p>
              ) : (
                <div className="space-y-2">
                  {result.transfers.map((transfer) => {
                    const done = settledKeys.includes(transferKey(transfer.fromId, transfer.toId));
                    return (
                      <div
                        key={`${transfer.fromId}-${transfer.toId}`}
                        className="rounded-2xl px-3 py-3"
                        style={{
                          background: 'var(--bg-surface)',
                          border: `1px solid ${done ? 'rgba(4,120,87,0.28)' : 'var(--border-soft)'}`,
                        }}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                              {transfer.from}
                              <span className="font-semibold" style={{ color: 'var(--text-muted)' }}>
                                {' '}
                                pays{' '}
                              </span>
                              {transfer.to}
                            </p>
                            <p className="mt-0.5 text-base font-extrabold tabular-nums" style={{ color: 'var(--primary)' }}>
                              ₹{formatInr(transfer.amount)}
                            </p>
                          </div>
                          <span
                            className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide"
                            style={{
                              background: done ? 'rgba(4,120,87,0.12)' : 'rgba(194,59,74,0.1)',
                              color: done ? 'var(--emerald)' : 'var(--rose)',
                            }}
                          >
                            {done ? 'Paid' : 'Still due'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => markTransfer(transfer.fromId, transfer.toId)}
                          className="mt-2 w-full rounded-xl py-2 text-xs font-extrabold"
                          style={{
                            background: done ? 'var(--bg-raised)' : 'var(--primary)',
                            color: done ? 'var(--text-secondary)' : 'var(--primary-foreground)',
                          }}
                        >
                          {done ? 'Mark as still due' : 'Mark as paid'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {linkOnly ? (
              <button type="button" onClick={saveLinkLocally} className="btn-primary w-full">
                Save to my splits
              </button>
            ) : null}

            {result.balanced && shareUrl ? (
              <section className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                  className="flex min-h-11 items-center justify-center rounded-xl text-sm font-bold text-white"
                  style={{ background: '#128C7E' }}
                >
                  WhatsApp
                </button>
                <button
                  type="button"
                  onClick={() => void copyValue(shareUrl, 'link')}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold"
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
                >
                  {copied === 'link' ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                  {copied === 'link' ? 'Copied' : 'Copy link'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyValue(shareText, 'text')}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold"
                  style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
                >
                  {copied === 'text' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied === 'text' ? 'Copied' : 'Copy text'}
                </button>
                {canShare ? (
                  <button
                    type="button"
                    onClick={() => void nativeShare()}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
                  >
                    <Share2 className="h-4 w-4" />
                    Share
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={goList}
                    className="flex min-h-11 items-center justify-center rounded-xl text-sm font-bold"
                    style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', color: 'var(--text-secondary)' }}
                  >
                    All splits
                  </button>
                )}
              </section>
            ) : null}

            {standalone && !linkOnly ? (
              <p className="text-center text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                <Link href="/dashboard?tab=shared&tool=split" className="underline-offset-2 hover:underline">
                  Open in Udharwale
                </Link>
              </p>
            ) : null}
          </div>
        )}
      </div>

      {/* Rename sheet */}
      {renamingId ? (
        <div className="absolute inset-0 z-40 flex items-end justify-center">
          <button type="button" className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} aria-label="Close" onClick={() => setRenamingId(null)} />
          <div className="relative w-full rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4" style={{ background: 'var(--bg-surface)' }}>
            <p className="mb-3 text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Rename split
            </p>
            <input
              autoFocus
              value={renameText}
              onChange={(event) => setRenameText(event.target.value.slice(0, 40))}
              className="input-field font-bold"
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitRename();
              }}
            />
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setRenamingId(null)}
                className="flex-1 rounded-xl py-2.5 text-sm font-bold"
                style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)' }}
              >
                Cancel
              </button>
              <button type="button" onClick={commitRename} className="btn-primary flex-1">
                Save
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Delete confirm */}
      {confirmDeleteId ? (
        <div className="absolute inset-0 z-40 flex items-end justify-center">
          <button type="button" className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.4)' }} aria-label="Close" onClick={() => setConfirmDeleteId(null)} />
          <div className="relative w-full rounded-t-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4" style={{ background: 'var(--bg-surface)' }}>
            <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Delete this split?
            </p>
            <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
              Deletes your saved copy on this phone. Any link you already shared keeps working because the bill is packed into the link itself — nothing is stored on our servers.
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
                onClick={() => confirmDelete(confirmDeleteId)}
                className="flex-1 rounded-xl py-2.5 text-sm font-bold text-white"
                style={{ background: 'var(--rose)' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Friend picker */}
      {friendPickerOpen ? (
        <div className="absolute inset-0 z-40 flex items-end justify-center">
          <button
            type="button"
            className="absolute inset-0"
            style={{ background: 'rgba(0,0,0,0.4)' }}
            aria-label="Close"
            onClick={() => {
              setFriendPickerOpen(false);
              setReplacePersonId(null);
            }}
          />
          <div
            className="relative flex max-h-[75%] w-full flex-col overflow-hidden rounded-t-3xl"
            style={{ background: 'var(--bg-surface)' }}
          >
            <div className="flex items-center justify-between px-4 pb-2 pt-4">
              <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                {hasFriends ? 'Add from friends' : 'Add yourself'}
              </p>
              <button type="button" onClick={() => setFriendPickerOpen(false)} style={{ color: 'var(--text-muted)' }}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-4 pb-3">
              <input
                value={friendQuery}
                onChange={(event) => setFriendQuery(event.target.value)}
                className="input-field"
                placeholder="Search…"
              />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {filteredFriends.map((friend) => {
                const added = personAlreadyAdded(friend, replacePersonId);
                return (
                  <button
                    key={friend.id}
                    type="button"
                    disabled={added}
                    onClick={() => applyFriend(friend)}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left disabled:opacity-40"
                  >
                    <span
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ background: 'var(--primary)' }}
                    >
                      {initials(friend.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                        {friend.name}
                      </span>
                      {friend.subtitle ? (
                        <span className="block truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {friend.subtitle}
                        </span>
                      ) : null}
                    </span>
                    {added ? (
                      <span className="text-[11px] font-bold" style={{ color: 'var(--emerald)' }}>
                        Added
                      </span>
                    ) : (
                      <Plus className="h-4 w-4" style={{ color: 'var(--primary)' }} />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
