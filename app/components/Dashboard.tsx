'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { signOut } from 'next-auth/react';
import {
  Contact,
  Transaction,
  ModeType,
  ActiveTab,
  LedgerCategory,
  LEDGER_CATEGORIES,
  LEDGER_CATEGORY_CONFIG,
} from './types';
import TripExpensesView from './TripExpensesView';
import BillSplitViewClient from './BillSplitViewClient';
import GiftPoolViewClient from './GiftPoolViewClient';
import SharedToolsHub from './SharedToolsHub';
import {
  APP_SHARE_TEXT,
  APP_SHARE_TITLE,
  SITE_CREDIT_LINE,
  SITE_URL,
  getAppShareMessage,
  getChatShareMessage,
} from '@/lib/seo';
import { Button } from '@/components/ui/button';
import { useTheme } from '@/app/theme-provider';
import ConfirmDialog from './ConfirmDialog';
import AccountPanel from './AccountPanel';
import ActivityFeed from './ActivityFeed';
import ContactProfilePanel from './ContactProfilePanel';
import AvatarPicker from './AvatarPicker';
import PersonAvatar from './PersonAvatar';
import { presetFromFallback, randomAvatarPreset, type AvatarPresetId } from '@/lib/avatar-presets';
import TransactionShareSheet, {
  type TransactionSharePayload,
} from './TransactionShareSheet';
import LedgerSharePreviewSheet, {
  type LedgerSharePreviewKind,
} from './LedgerSharePreviewSheet';
import {
  buildBalanceShareText,
  buildLedgerShareText,
} from '@/lib/ledger-share-text';
import { buildBalanceReminders, formatReminderLabel } from '@/lib/reminders';
import { digitsOnly, toWhatsAppPhone } from '@/lib/phone';
import { buildUpiPayUrl, phoneToUpiPa, resolveUpiPayee } from '@/lib/upi';
import {
  pushDashboardNav,
  readDashboardNav,
  replaceDashboardNav,
  type DashboardTab,
  type SharedTool,
} from '@/lib/dashboard-nav';
import { useHistoryLayer } from '@/lib/useHistoryLayer';
import {
  clearClientCaches,
  readContactsCache,
  readSessionCache,
  sessionUserKey,
  writeContactsCache,
  writeSessionCache,
} from '@/lib/client-cache';
import {
  AccountPanelSkeleton,
  FriendsListSkeleton,
} from './Skeleton';
import {
  Clock3,
  History,
  Loader2,
  Pencil,
  Share2,
  Trash2,
  X,
} from 'lucide-react';

// Custom CSS-based Confetti Particle component for settlements
interface ConfettiParticle {
  id: number;
  x: number;
  y: number;
  color: string;
  size: number;
  rotation: number;
  speedX: number;
  speedY: number;
}

const getStoredDefaultTxMode = (): ModeType => {
  if (typeof window === 'undefined') return 'Cash';
  const saved = window.localStorage.getItem('udharwale-default-tx-mode');
  return saved === 'Online Transfer' ? 'Online Transfer' : 'Cash';
};

const getStoredCompactLedgerView = () => {
  if (typeof window === 'undefined') return false;
  return window.localStorage.getItem('udharwale-compact-ledger-view') === 'true';
};

export default function Dashboard() {
  const { theme, toggleTheme } = useTheme();

  // --- Persistent State (SSR-safe empty start; hydrate cache after mount) ---
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userPhone, setUserPhone] = useState('');
  const [userAvatarSeed, setUserAvatarSeed] = useState('');
  const [historyTx, setHistoryTx] = useState<Transaction | null>(null);
  const [claimedOnce, setClaimedOnce] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileAvatarSeed, setProfileAvatarSeed] = useState<AvatarPresetId>('uw-a01');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [isSavingTx, setIsSavingTx] = useState(false);
  const [isSharingLink, setIsSharingLink] = useState(false);
  const [pendingWrites, setPendingWrites] = useState(0);
  const userKeyRef = useRef('');
  const contactsRef = useRef<Contact[]>([]);
  contactsRef.current = contacts;

  // Database connection status: connecting, connected, or error
  const [dbStatus, setDbStatus] = useState<'connecting' | 'connected' | 'error'>('connecting');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // --- UI Navigation State ---
  const [activeTab, setActiveTab] = useState<ActiveTab>('ledgers');
  const [sharedTool, setSharedTool] = useState<SharedTool | null>(null);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'ledger'>('list'); // 'list' or 'ledger' for mobile

  // --- Filtering & Sorting State ---
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'credit' | 'debit' | 'settled'>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'name' | 'balance'>('recent');
  const [ledgerSearchQuery, setLedgerSearchQuery] = useState('');
  const [isLedgerSearchOpen, setIsLedgerSearchOpen] = useState(false);

  // --- Modals Toggle ---
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [isEditContactOpen, setIsEditContactOpen] = useState(false);
  const [isAddTransactionOpen, setIsAddTransactionOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isContactMenuOpen, setIsContactMenuOpen] = useState(false);
  const [profileContactId, setProfileContactId] = useState<string | null>(null);
  const [txSharePayload, setTxSharePayload] = useState<TransactionSharePayload | null>(null);
  const [ledgerSharePreview, setLedgerSharePreview] = useState<{
    kind: LedgerSharePreviewKind;
    title: string;
    text: string;
  } | null>(null);
  const [ledgerSharePreparing, setLedgerSharePreparing] = useState(false);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [showBalances, setShowBalances] = useState(false);
  const [peekingContactId, setPeekingContactId] = useState<string | null>(null);
  const [defaultTxMode, setDefaultTxMode] = useState<ModeType>('Cash');
  const [compactLedgerView, setCompactLedgerView] = useState(false);

  // --- Add Transaction Form State ---
  const [txAmount, setTxAmount] = useState('');
  const [txType, setTxType] = useState<'gave' | 'got'>('gave');
  const [txRemark, setTxRemark] = useState('');
  const [txMode, setTxMode] = useState<ModeType>('Cash');
  const [txCategory, setTxCategory] = useState<LedgerCategory>('other');
  const [txDate, setTxDate] = useState('');
  const [txDueDate, setTxDueDate] = useState('');

  // --- Add Contact Form State ---
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactDueDate, setContactDueDate] = useState('');
  const [contactAvatarSeed, setContactAvatarSeed] = useState<AvatarPresetId>('uw-a01');
  const [contactInitialBalance, setContactInitialBalance] = useState('');
  const [contactInitialType, setContactInitialType] = useState<'credit' | 'debit'>('credit');
  const [showAddEmail, setShowAddEmail] = useState(false);
  const [showAddOpeningBalance, setShowAddOpeningBalance] = useState(false);
  const [isImportingContacts, setIsImportingContacts] = useState(false);
  const [isMobileDevice, setIsMobileDevice] = useState(false);
  const [contactsSupported, setContactsSupported] = useState(false);
  const [importStatus, setImportStatus] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  // --- Account Security Form State ---
  const [securityModal, setSecurityModal] = useState<'password' | 'pin' | 'answer' | null>(null);
  const [securityCurrentPassword, setSecurityCurrentPassword] = useState('');
  const [securityPrimaryValue, setSecurityPrimaryValue] = useState('');
  const [securityConfirmValue, setSecurityConfirmValue] = useState('');
  const [isUpdatingSecurity, setIsUpdatingSecurity] = useState(false);

  // --- Confetti Particle System ---
  const [particles, setParticles] = useState<ConfettiParticle[]>([]);
  const confettiInterval = useRef<NodeJS.Timeout | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const confirmResolverRef = useRef<((confirmed: boolean) => void) | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    tone?: 'danger' | 'default';
    extraActions?: { label: string; onClick: () => void }[];
  } | null>(null);

  // --- Fetch Contacts Function (Component Scope for Retry) ---
  const loadContacts = async (opts?: { silent?: boolean }) => {
    const hasWarmData = contactsRef.current.length > 0 || !!opts?.silent;
    if (!hasWarmData) setDbStatus('connecting');
    else setIsRefreshing(true);

    try {
      const res = await fetch('/api/contacts');
      if (res.status === 401) {
        clearClientCaches();
        window.location.href = '/login';
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setContacts(data);
          contactsRef.current = data;
          if (userKeyRef.current) writeContactsCache(userKeyRef.current, data);
        }
        setDbStatus('connected');
      } else if (!hasWarmData) {
        setDbStatus('error');
      }
    } catch (err) {
      console.error('Failed to load contacts from database:', err);
      if (!hasWarmData) setDbStatus('error');
    } finally {
      setIsRefreshing(false);
    }
  };

  const claimMatchingChats = async () => {
    try {
      const res = await fetch('/api/contacts/claim-matches', { method: 'POST' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.linked > 0) {
        showToast(data.message || `${data.linked} shared chats linked`, 'success');
        await loadContacts({ silent: true });
      }
    } catch (err) {
      console.error('claim-matches failed:', err);
    }
  };

  // --- Load Initial Data (hydrate cache after mount, then refresh from API) ---
  useEffect(() => {
    let cancelled = false;

    // Restore prefs + warm cache only on the client (avoids SSR hydration mismatch)
    setDefaultTxMode(getStoredDefaultTxMode());
    setCompactLedgerView(getStoredCompactLedgerView());
    setTxMode(getStoredDefaultTxMode());
    setTxDate(new Date().toISOString().split('T')[0]);
    setContactAvatarSeed(randomAvatarPreset());
    setProfileAvatarSeed(randomAvatarPreset());
    setIsMobileDevice(/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
    setContactsSupported(
      'contacts' in navigator && typeof (navigator as any).contacts?.select === 'function'
    );

    const session = readSessionCache();
    if (session) {
      userKeyRef.current = session.userKey;
      setUserName(session.name);
      setUserEmail(session.email);
      setUserPhone(session.phone || '');
      setUserAvatarSeed(session.avatarSeed || '');
      const cached = readContactsCache<Contact>(session.userKey);
      if (cached?.length) {
        setContacts(cached);
        contactsRef.current = cached;
        setDbStatus('connected');
        setIsRefreshing(true);
      }
    }

    const bootstrap = async () => {
      try {
        const res = await fetch('/api/auth/me');
        if (res.status === 401) {
          clearClientCaches();
          window.location.href = '/login?next=/dashboard';
          return;
        }
        if (!res.ok) throw new Error('API session load failed');
        const data = await res.json();
        if (cancelled || !data?.authenticated) return;

        const key = sessionUserKey(data.user.email, data.user.phone, data.user.name);
        const previousKey = userKeyRef.current;
        userKeyRef.current = key;

        setUserName(data.user.name);
        setUserEmail(data.user.email);
        setUserPhone(data.user.phone || '');
        setUserAvatarSeed(data.user.avatarSeed || '');
        writeSessionCache(key, {
          name: data.user.name,
          email: data.user.email,
          phone: data.user.phone || '',
          avatarSeed: data.user.avatarSeed || undefined,
        });

        if (previousKey && previousKey !== key) {
          setContacts([]);
          contactsRef.current = [];
          setDbStatus('connecting');
        }

        await loadContacts({ silent: true });
        if (!cancelled && !claimedOnce) {
          setClaimedOnce(true);
          await claimMatchingChats();
        }
      } catch (err) {
        console.error('Session authentication check failed:', err);
        if (!cancelled && contactsRef.current.length === 0 && !userKeyRef.current) {
          window.location.href = '/login?next=/dashboard';
        } else {
          setIsRefreshing(false);
        }
      }
    };

    void bootstrap();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    window.localStorage.setItem('udharwale-default-tx-mode', defaultTxMode);
  }, [defaultTxMode]);

  useEffect(() => {
    window.localStorage.setItem('udharwale-compact-ledger-view', String(compactLedgerView));
  }, [compactLedgerView]);

  /** Sync ledgers/tabs from the URL so phone back steps through real history. */
  const applyDashboardNav = React.useCallback(() => {
    const nav = readDashboardNav();
    setActiveTab(nav.tab);
    setSharedTool(nav.tab === 'shared' ? nav.tool : null);
    if (nav.contactId) {
      setSelectedContactId(nav.contactId);
      setMobileView('ledger');
    } else {
      setMobileView('list');
    }
  }, []);

  useEffect(() => {
    applyDashboardNav();
    window.addEventListener('popstate', applyDashboardNav);
    return () => window.removeEventListener('popstate', applyDashboardNav);
  }, [applyDashboardNav]);

  const openContactChat = React.useCallback((contactId: string) => {
    setProfileContactId(null);
    setActiveTab('ledgers');
    setSelectedContactId(contactId);
    setMobileView('ledger');
    const current = readDashboardNav();
    if (current.contactId === contactId && current.tab === 'ledgers') {
      replaceDashboardNav({ tab: 'ledgers', contactId, tripId: null });
    } else {
      pushDashboardNav({ tab: 'ledgers', contactId, tripId: null });
    }
  }, []);

  const openContactProfile = React.useCallback((contactId: string) => {
    setIsContactMenuOpen(false);
    setProfileContactId(contactId);
  }, []);

  const closeContactProfile = React.useCallback(() => {
    setProfileContactId(null);
  }, []);

  const closeContactChat = React.useCallback(() => {
    const { contactId } = readDashboardNav();
    if (contactId && window.history.state && (window.history.state as { __uwNav?: boolean }).__uwNav) {
      window.history.back();
      return;
    }
    setMobileView('list');
    replaceDashboardNav({ tab: 'ledgers', contactId: null, tripId: null });
  }, []);

  const goToTab = React.useCallback((tab: DashboardTab) => {
    setActiveTab(tab);
    setMobileView('list');
    setSharedTool(null);
    const current = readDashboardNav();
    const alreadyOnHub =
      current.tab === tab && !current.contactId && !current.tripId && (tab !== 'shared' || !current.tool);
    if (alreadyOnHub) {
      replaceDashboardNav({ tab, contactId: null, tripId: null, tool: null });
    } else {
      pushDashboardNav({ tab, contactId: null, tripId: null, tool: null });
    }
  }, []);

  const openSharedTool = React.useCallback((tool: SharedTool) => {
    setActiveTab('shared');
    setSharedTool(tool);
    setMobileView('list');
    const current = readDashboardNav();
    if (current.tab === 'shared' && current.tool === tool && !current.tripId) {
      replaceDashboardNav({ tab: 'shared', tool, contactId: null, tripId: null });
    } else {
      pushDashboardNav({ tab: 'shared', tool, contactId: null, tripId: null });
    }
  }, []);

  const backToSharedHub = React.useCallback(() => {
    const current = readDashboardNav();
    if (
      current.tab === 'shared' &&
      (current.tool || current.tripId) &&
      window.history.state &&
      (window.history.state as { __uwNav?: boolean }).__uwNav
    ) {
      window.history.back();
      return;
    }
    setSharedTool(null);
    replaceDashboardNav({ tab: 'shared', tool: null, contactId: null, tripId: null });
  }, []);

  // Reset chat search when switching contacts
  useEffect(() => {
    setLedgerSearchQuery('');
    setIsLedgerSearchOpen(false);
  }, [selectedContactId]);

  // Drop profile if the contact was deleted
  useEffect(() => {
    if (!profileContactId) return;
    if (!contacts.some((c) => c.id === profileContactId)) {
      setProfileContactId(null);
    }
  }, [contacts, profileContactId]);


  const openEditProfile = () => {
    setProfileName(userName);
    setProfilePhone(userPhone);
    setProfileAvatarSeed(
      (userAvatarSeed as AvatarPresetId) ||
        presetFromFallback(userEmail || userPhone || userName || 'you')
    );
    setIsEditProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingProfile(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: profileName,
          phone: profilePhone,
          avatarSeed: profileAvatarSeed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update profile');
      setUserName(data.user.name);
      setUserPhone(data.user.phone || '');
      setUserAvatarSeed(data.user.avatarSeed || profileAvatarSeed);
      const key = sessionUserKey(data.user.email || userEmail, data.user.phone, data.user.name);
      userKeyRef.current = key;
      writeSessionCache(key, {
        name: data.user.name,
        email: data.user.email || userEmail,
        phone: data.user.phone || '',
        avatarSeed: data.user.avatarSeed || profileAvatarSeed,
      });
      setIsEditProfileOpen(false);
      showToast('Profile updated', 'success');
      // Re-claim matches if phone changed
      await claimMatchingChats();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update profile', 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLogout = async () => {
    try {
      clearClientCaches();
      await signOut({ callbackUrl: '/login' });
    } catch (e) {
      console.error(e);
      showToast('An error occurred during log out.', 'error');
    }
  };

  // --- Save Contacts & Configurations ---
  // Note: Contacts are now written directly to Mongoose backend via API endpoints.
  // This helper updates local React state for instantaneous UI responsiveness.
  const saveContactsState = (newContacts: Contact[]) => {
    contactsRef.current = newContacts;
    setContacts(newContacts);
    if (userKeyRef.current) writeContactsCache(userKeyRef.current, newContacts);
  };

  const trackWrite = async <T,>(fn: () => Promise<T>): Promise<T> => {
    setPendingWrites((n) => n + 1);
    try {
      return await fn();
    } finally {
      setPendingWrites((n) => Math.max(0, n - 1));
    }
  };



  // --- Confetti Blast Trigger ---
  const triggerConfetti = () => {
    const colors = ['#10B981', '#3B82F6', '#EF4444', '#F59E0B', '#8B5CF6', '#EC4899'];
    const newParticles: ConfettiParticle[] = [];

    // Generate particles
    for (let i = 0; i < 70; i++) {
      newParticles.push({
        id: Math.random() + i,
        x: window.innerWidth / 2 + (Math.random() - 0.5) * 200,
        y: window.innerHeight * 0.4 + (Math.random() - 0.5) * 100,
        color: colors[Math.floor(Math.random() * colors.length)],
        size: Math.random() * 8 + 6,
        rotation: Math.random() * 360,
        speedX: (Math.random() - 0.5) * 15,
        speedY: (Math.random() - 0.8) * 20, // push upwards
      });
    }

    setParticles(newParticles);

    // Animate particles
    let frames = 0;
    if (confettiInterval.current) clearInterval(confettiInterval.current);

    confettiInterval.current = setInterval(() => {
      setParticles((prev) => {
        const next = prev
          .map((p) => ({
            ...p,
            x: p.x + p.speedX,
            y: p.y + p.speedY,
            speedY: p.speedY + 0.6, // gravity
            rotation: p.rotation + p.speedX,
          }))
          .filter((p) => p.y < window.innerHeight + 100);

        if (next.length === 0 || frames > 120) {
          if (confettiInterval.current) clearInterval(confettiInterval.current);
          return [];
        }
        frames++;
        return next;
      });
    }, 16);
  };

  // --- Clear practice sample friends / trips ---
  const handleClearSampleData = async () => {
    try {
      const clearingSelected = contacts.find((c) => c.id === selectedContactId)?.isSample;
      const res = await fetch('/api/sample/clear', { method: 'POST' });
      if (res.ok) {
        await loadContacts();
        setProfileContactId(null);
        if (clearingSelected) {
          setSelectedContactId(null);
          setMobileView('list');
          replaceDashboardNav({ tab: 'ledgers', contactId: null, tripId: null });
        }
        try {
          localStorage.removeItem('udharwale-trips-v1');
          if (userKeyRef.current) writeContactsCache(userKeyRef.current, contacts.filter((c) => !c.isSample));
        } catch {}
        window.dispatchEvent(new Event('udharwale:sample-cleared'));
        showToast('Sample examples removed', 'success');
      } else {
        showToast('Failed to remove sample data.', 'error');
      }
    } catch (err) {
      console.error('Error clearing sample data:', err);
      showToast('Failed to remove sample data.', 'error');
    }
  };

  // --- Wipe All Data ---
  const handleWipeData = async () => {
    try {
      const res = await fetch('/api/db/wipe', { method: 'POST' });
      if (res.ok) {
        saveContactsState([]);
        setSelectedContactId(null);
        setDbStatus('connected');
        clearClientCaches();
        if (userKeyRef.current) {
          writeSessionCache(userKeyRef.current, {
            name: userName,
            email: userEmail,
            phone: userPhone,
            avatarSeed: userAvatarSeed || undefined,
          });
        }
        showToast('All ledger data wiped', 'success');
      } else {
        showToast('Failed to wipe database on backend.', 'error');
      }
    } catch (err) {
      console.error('Error modifying database state:', err);
      showToast('An error occurred while connecting to the database server.', 'error');
    }
  };

  const hasWarmUi = contacts.length > 0 || !!userName;
  const showBootSkeleton = dbStatus === 'connecting' && !hasWarmUi;
  const showBootError = dbStatus === 'error' && !hasWarmUi;
  const appReady = dbStatus === 'connected' || hasWarmUi;

  // --- Selected Contact Ledger Logic ---
  const selectedContact = useMemo(() => {
    return contacts.find((c) => c.id === selectedContactId) || null;
  }, [contacts, selectedContactId]);

  const profileContact = useMemo(() => {
    return contacts.find((c) => c.id === profileContactId) || null;
  }, [contacts, profileContactId]);

  // Calculate stats for all contacts
  const stats = useMemo(() => {
    let credit = 0; // Owed to you (positive overall contact balance)
    let debit = 0;  // You owe others (negative overall contact balance)

    contacts.forEach((c) => {
      let contactBal = 0;
      c.transactions.forEach((t) => {
        if (t.type === 'gave') contactBal += t.amount;
        else contactBal -= t.amount;
      });

      if (contactBal > 0) {
        credit += contactBal;
      } else if (contactBal < 0) {
        debit += Math.abs(contactBal);
      }
    });

    return {
      totalCredit: credit,
      totalDebit: debit,
      netBalance: credit - debit,
    };
  }, [contacts]);

  const ledgerSummary = useMemo(() => {
    const transactionCount = contacts.reduce((sum, contact) => sum + contact.transactions.length, 0);
    const allDates = contacts.flatMap((contact) => [
      contact.createdAt,
      ...contact.transactions.map((transaction) => transaction.date),
    ]);
    const lastActivity = allDates.length
      ? new Date(Math.max(...allDates.map((date) => new Date(date).getTime())))
      : null;

    return {
      contactCount: contacts.length,
      transactionCount,
      lastActivity,
    };
  }, [contacts]);

  // Individual Contact balances computed
  const getContactBalance = (contact: Contact) => {
    let bal = 0;
    contact.transactions.forEach((t) => {
      if (t.type === 'gave') bal += t.amount;
      else bal -= t.amount;
    });
    return bal;
  };

  const getContactLastActivity = (contact: Contact) => {
    if (contact.transactions.length === 0) return new Date(contact.createdAt);
    const dates = contact.transactions.map((t) => new Date(t.date));
    return new Date(Math.max(...dates.map(d => d.getTime())));
  };

  // --- Filter and Sort Contacts ---
  const filteredContacts = useMemo(() => {
    return contacts
      .filter((c) => {
        const matchesSearch =
          c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
          c.phone.includes(searchQuery);

        const bal = getContactBalance(c);
        if (statusFilter === 'all') return matchesSearch;
        if (statusFilter === 'credit') return matchesSearch && bal > 0;
        if (statusFilter === 'debit') return matchesSearch && bal < 0;
        if (statusFilter === 'settled') return matchesSearch && bal === 0;

        return matchesSearch;
      })
      .sort((a, b) => {
        if (sortBy === 'name') {
          return a.name.localeCompare(b.name);
        }
        if (sortBy === 'balance') {
          return Math.abs(getContactBalance(b)) - Math.abs(getContactBalance(a));
        }
        // default recent activity
        return getContactLastActivity(b).getTime() - getContactLastActivity(a).getTime();
      });
  }, [contacts, searchQuery, statusFilter, sortBy]);

  // --- Filtered transactions within selected contact (chat order: oldest → newest) ---
  const filteredTransactions = useMemo(() => {
    if (!selectedContact) return [];
    return selectedContact.transactions
      .filter((t) => {
        if (!ledgerSearchQuery) return true;
        const query = ledgerSearchQuery.toLowerCase();
        return (
          t.remark.toLowerCase().includes(query) ||
          t.mode.toLowerCase().includes(query) ||
          t.amount.toString().includes(query)
        );
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [selectedContact, ledgerSearchQuery]);

  // Group ledger txs by date for PhonePe/GPay-style middle date chips
  const chatTransactionGroups = useMemo(() => {
    const groups: { date: string; items: Transaction[] }[] = [];
    for (const tx of filteredTransactions) {
      const last = groups[groups.length - 1];
      if (last && last.date === tx.date) {
        last.items.push(tx);
      } else {
        groups.push({ date: tx.date, items: [tx] });
      }
    }
    return groups;
  }, [filteredTransactions]);

  useEffect(() => {
    if (!selectedContactId || !chatScrollRef.current) return;
    const el = chatScrollRef.current;
    requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
  }, [selectedContactId, filteredTransactions.length, ledgerSearchQuery]);

  // --- Mode + ledger category distribution for Overview ---
  const categoryDistribution = useMemo(() => {
    const distribution: Record<ModeType, number> = {
      Cash: 0,
      'Online Transfer': 0,
    };
    const ledgerCategories: Record<LedgerCategory, number> = {
      food: 0,
      travel: 0,
      rent: 0,
      business: 0,
      personal: 0,
      other: 0,
    };
    let grandTotal = 0;

    contacts.forEach((c) => {
      c.transactions.forEach((t) => {
        const mode = t.mode === 'Online Transfer' ? 'Online Transfer' : 'Cash';
        distribution[mode] += t.amount;
        const cat = (t.category && LEDGER_CATEGORIES.includes(t.category) ? t.category : 'other') as LedgerCategory;
        ledgerCategories[cat] += t.amount;
        grandTotal += t.amount;
      });
    });

    return { distribution, ledgerCategories, grandTotal };
  }, [contacts]);

  const balanceReminders = useMemo(
    () => buildBalanceReminders(contacts, { upcomingDays: 14 }),
    [contacts]
  );

  // --- Handlers: Add/Edit Friend ---
  const handleAddContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim() || !contactPhone.trim() || isSavingContact) return;

    const newContactId = 'c_' + Date.now();
    const newTransactions: Transaction[] = [];

    // If initial balance is set
    const initBal = parseFloat(contactInitialBalance);
    if (!isNaN(initBal) && initBal > 0) {
      const nowIso = new Date().toISOString();
      newTransactions.push({
        id: 't_' + Date.now(),
        amount: initBal,
        type: contactInitialType === 'credit' ? 'gave' : 'got',
        remark: 'Starting Balance',
        date: nowIso.split('T')[0],
        createdAt: nowIso,
        mode: 'Cash',
      });
    }

    const newContact: Contact = {
      id: newContactId,
      name: contactName.trim(),
      phone: contactPhone.trim(),
      email: contactEmail.trim() || undefined,
      avatarSeed: contactAvatarSeed,
      transactions: newTransactions,
      createdAt: new Date().toISOString(),
    };

    const snapshot = contactsRef.current;
    const payload = { ...newContact };
    setIsSavingContact(true);
    saveContactsState([newContact, ...snapshot]);
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setContactAvatarSeed(randomAvatarPreset());
    setContactInitialBalance('');
    setContactInitialType('credit');
    setShowAddEmail(false);
    setShowAddOpeningBalance(false);
    setIsAddContactOpen(false);
    openContactChat(newContactId);

    const syncAdd = () =>
      trackWrite(async () => {
        const res = await fetch('/api/contacts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(errorData.error || 'Server error');
        }
        const saved = await res.json().catch(() => payload);
        saveContactsState(
          contactsRef.current.map((c) => (c.id === newContactId ? { ...c, ...saved } : c))
        );
      });

    try {
      await syncAdd();
    } catch (err) {
      console.error('Error adding contact to backend:', err);
      saveContactsState(snapshot);
      setSelectedContactId(null);
      setMobileView('list');
      replaceDashboardNav({ tab: 'ledgers', contactId: null, tripId: null });
      showToast(err instanceof Error ? err.message : 'Could not add friend', 'error', {
        action: {
          label: 'Retry',
          onClick: () => {
            setContactName(payload.name);
            setContactPhone(payload.phone);
            setContactEmail(payload.email || '');
            setContactAvatarSeed((payload.avatarSeed as AvatarPresetId) || randomAvatarPreset());
            setIsAddContactOpen(true);
          },
        },
      });
    } finally {
      setIsSavingContact(false);
    }
  };

  const handleEditContactSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedContactId || !contactName.trim() || !contactPhone.trim() || isSavingContact) return;

    const contactId = selectedContactId;
    const patch = {
      name: contactName.trim(),
      phone: contactPhone.trim(),
      email: contactEmail.trim(),
      dueDate: contactDueDate || null,
      avatarSeed: contactAvatarSeed,
    };
    const snapshot = contactsRef.current;
    const optimistic = snapshot.map((c) =>
      c.id === contactId
        ? {
            ...c,
            name: patch.name,
            phone: patch.phone,
            email: patch.email || undefined,
            avatarSeed: patch.avatarSeed,
            dueDate: patch.dueDate,
          }
        : c
    );

    setIsSavingContact(true);
    saveContactsState(optimistic);
    setIsEditContactOpen(false);

    try {
      await trackWrite(async () => {
        const res = await fetch(`/api/contacts/${contactId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(errorData.error || 'Server error');
        }
        const updatedContact = await res.json();
        saveContactsState(
          contactsRef.current.map((c) =>
            c.id === contactId
              ? {
                  ...c,
                  name: updatedContact.name,
                  phone: updatedContact.phone,
                  email: updatedContact.email || undefined,
                  upiId: updatedContact.upiId || undefined,
                  upiLocked: updatedContact.upiLocked,
                  avatarSeed: updatedContact.avatarSeed || patch.avatarSeed,
                  avatarLocked: updatedContact.avatarLocked,
                  dueDate: updatedContact.dueDate || null,
                }
              : c
          )
        );
      });
    } catch (err) {
      console.error('Error updating contact:', err);
      saveContactsState(snapshot);
      showToast(err instanceof Error ? err.message : 'Could not update contact', 'error', {
        action: {
          label: 'Retry',
          onClick: () => {
            const c = snapshot.find((x) => x.id === contactId);
            if (c) openEditContactFor({ ...c, ...patch, email: patch.email || undefined });
          },
        },
      });
    } finally {
      setIsSavingContact(false);
    }
  };

  const openAddFriends = () => {
    setIsAddContactOpen(true);
    setImportStatus(null);
    setContactAvatarSeed(randomAvatarPreset());
    setShowAddEmail(false);
    setShowAddOpeningBalance(false);
    setContactEmail('');
    setContactInitialBalance('');
    setContactInitialType('credit');
  };

  const handleImportContacts = async () => {
    if (!('contacts' in navigator && 'ContactsManager' in window)) {
      setImportStatus({ type: 'error', message: 'Not supported on this browser.' });
      return;
    }

    setIsImportingContacts(true);
    setImportStatus(null);

    try {
      const props = ['name', 'tel'];
      const supportedProps = await (navigator as any).contacts.getProperties();
      if (!supportedProps.includes('name') || !supportedProps.includes('tel')) {
        throw new Error('Required contact properties not supported');
      }

      // Always allow multi-select; user can still pick just one friend.
      const importedContacts = await (navigator as any).contacts.select(props, { multiple: true });

      if (!importedContacts || importedContacts.length === 0) {
        setIsImportingContacts(false);
        setImportStatus({ type: 'info', message: 'No contacts selected.' });
        return;
      }

      const newContacts = [];
      for (const ic of importedContacts) {
        const name = ic.name?.[0];
        const phone = ic.tel?.[0];
        if (name && phone) {
          const newContactId = 'c_' + Date.now() + Math.random().toString(36).substr(2, 9);
          newContacts.push({
            id: newContactId,
            name: name,
            phone: phone.replace(/[^0-9+]/g, ''),
            transactions: [],
            createdAt: new Date().toISOString(),
          });
        }
      }

      if (newContacts.length > 0) {
        let addedCount = 0;
        for (const c of newContacts) {
          const res = await fetch('/api/contacts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(c),
          });
          if (res.ok) addedCount++;
        }

        saveContactsState([...newContacts, ...contacts]);
        setImportStatus({
          type: 'success',
          message: addedCount === 1 ? 'Added 1 friend.' : `Added ${addedCount} friends.`,
        });
        if (addedCount === 1) {
          setIsAddContactOpen(false);
          openContactChat(newContacts[0].id);
        } else if (addedCount > 1) {
          setIsAddContactOpen(false);
        }
      } else {
        setImportStatus({ type: 'error', message: 'Selected contacts must have a name and phone number.' });
      }
    } catch (err: any) {
      console.error('Contact import error:', err);
      if (err.name === 'SecurityError' || err.name === 'NotAllowedError') {
        setImportStatus({
          type: 'error',
          message: 'Permission denied or blocked. Enable contacts permission in browser settings.',
        });
      } else {
        setImportStatus({ type: 'error', message: err.message || 'Unknown error occurred during import.' });
      }
    } finally {
      setIsImportingContacts(false);
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    const confirmed = await confirmAction({
      title: 'Delete contact?',
      message: 'This will permanently delete this contact and all their ledger history.',
      confirmLabel: 'Delete Contact',
      tone: 'danger',
    });
    if (!confirmed) return;

    const snapshot = contactsRef.current;
    const remaining = snapshot.filter((c) => c.id !== contactId);
    saveContactsState(remaining);
    setSelectedContactId(null);
    setProfileContactId(null);
    setMobileView('list');
    replaceDashboardNav({ tab: 'ledgers', contactId: null, tripId: null });

    try {
      await trackWrite(async () => {
        const res = await fetch(`/api/contacts/${contactId}`, { method: 'DELETE' });
        if (!res.ok) {
          const errorData = await res.json().catch(() => ({}));
          throw new Error(errorData.error || 'Server error');
        }
      });
    } catch (err) {
      console.error('Error deleting contact from backend:', err);
      saveContactsState(snapshot);
      showToast(err instanceof Error ? err.message : 'Could not delete contact', 'error', {
        action: { label: 'Retry', onClick: () => void handleDeleteContact(contactId) },
      });
    }
  };

  // --- Handlers: Transactions ---
  const handleOpenAddTx = (type: 'gave' | 'got') => {
    setTxType(type);
    setTxAmount('');
    setTxRemark('');
    setTxMode(defaultTxMode);
    setTxCategory('other');
    setTxDate(new Date().toISOString().split('T')[0]);
    setTxDueDate('');
    setEditingTransaction(null);
    setIsAddTransactionOpen(true);
  };

  const handleOpenEditTx = (tx: Transaction) => {
    setEditingTransaction(tx);
    setTxAmount(tx.amount.toString());
    setTxType(tx.type);
    setTxRemark(tx.remark);
    setTxMode(tx.mode);
    setTxCategory(
      tx.category && LEDGER_CATEGORIES.includes(tx.category) ? tx.category : 'other'
    );
    setTxDate(tx.date);
    setTxDueDate(tx.dueDate || '');
    setIsAddTransactionOpen(true);
  };

  const handleTransactionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedContactId || !txAmount || isSavingTx) return;

    const amt = parseFloat(txAmount);
    if (isNaN(amt) || amt <= 0) return;

    const contactId = selectedContactId;
    const txDesc = txRemark.trim() || 'No description';
    const editing = editingTransaction;
    const snapshot = contactsRef.current;

    const body = {
      amount: amt,
      type: txType,
      remark: txDesc,
      mode: txMode,
      category: txCategory,
      date: txDate,
      dueDate: txDueDate || null,
    };

    setIsSavingTx(true);

    if (editing) {
      const optimisticTx: Transaction = {
        ...editing,
        ...body,
        updatedAt: new Date().toISOString(),
      };
      const optimistic = snapshot.map((c) => {
        if (c.id !== contactId) return c;
        return {
          ...c,
          transactions: c.transactions.map((t) => (t.id === editing.id ? optimisticTx : t)),
        };
      });
      saveContactsState(optimistic);
      setIsAddTransactionOpen(false);
      setEditingTransaction(null);
      const editedContact = optimistic.find((c) => c.id === contactId);
      if (editedContact && getContactBalance(editedContact) === 0) {
        setTimeout(() => triggerConfetti(), 150);
      }

      try {
        await trackWrite(async () => {
          const res = await fetch(`/api/contacts/${contactId}/transactions/${editing.id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          if (!res.ok) throw new Error('Failed to update entry');
          const updatedTx = await res.json();
          saveContactsState(
            contactsRef.current.map((c) => {
              if (c.id !== contactId) return c;
              return {
                ...c,
                transactions: c.transactions.map((t) => (t.id === editing.id ? updatedTx : t)),
              };
            })
          );
        });
      } catch (err) {
        console.error('Error updating transaction:', err);
        saveContactsState(snapshot);
        showToast('Could not update entry', 'error', {
          action: {
            label: 'Retry',
            onClick: () => handleOpenEditTx(editing),
          },
        });
      } finally {
        setIsSavingTx(false);
      }
      return;
    }

    const newTxId = 'tx_' + Date.now();
    const optimisticTx: Transaction = {
      id: newTxId,
      ...body,
      createdAt: new Date().toISOString(),
    };
    const optimistic = snapshot.map((c) => {
      if (c.id !== contactId) return c;
      return { ...c, transactions: [...c.transactions, optimisticTx] };
    });
    saveContactsState(optimistic);
    setIsAddTransactionOpen(false);
    setEditingTransaction(null);
    const createdContact = optimistic.find((c) => c.id === contactId);
    if (createdContact && getContactBalance(createdContact) === 0) {
      setTimeout(() => triggerConfetti(), 150);
    }

    try {
      await trackWrite(async () => {
        const res = await fetch(`/api/contacts/${contactId}/transactions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: newTxId, ...body }),
        });
        if (!res.ok) throw new Error('Failed to record entry');
        const createdTx = await res.json();
        saveContactsState(
          contactsRef.current.map((c) => {
            if (c.id !== contactId) return c;
            return {
              ...c,
              transactions: c.transactions.map((t) => (t.id === newTxId ? createdTx : t)),
            };
          })
        );
      });
    } catch (err) {
      console.error('Error submitting transaction:', err);
      saveContactsState(snapshot);
      showToast('Could not save entry', 'error', {
        action: {
          label: 'Retry',
          onClick: () => {
            setTxAmount(String(amt));
            setTxType(txType);
            setTxRemark(txDesc === 'No description' ? '' : txDesc);
            setTxMode(txMode);
            setTxCategory(txCategory);
            setTxDate(txDate);
            setTxDueDate(txDueDate);
            setEditingTransaction(null);
            setIsAddTransactionOpen(true);
          },
        },
      });
    } finally {
      setIsSavingTx(false);
    }
  };

  const handleDeleteTransaction = async (txId: string) => {
    if (!selectedContactId) return;
    const confirmed = await confirmAction({
      title: 'Delete transaction?',
      message: 'The entry is soft-deleted and kept in change history so both sides stay accountable.',
      confirmLabel: 'Delete Transaction',
      tone: 'danger',
    });
    if (!confirmed) return;

    const contactId = selectedContactId;
    const snapshot = contactsRef.current;
    const optimistic = snapshot.map((c) => {
      if (c.id !== contactId) return c;
      return {
        ...c,
        transactions: c.transactions.filter((t) => t.id !== txId),
      };
    });
    saveContactsState(optimistic);
    setIsAddTransactionOpen(false);
    setEditingTransaction(null);
    setDetailTx(null);

    try {
      await trackWrite(async () => {
        const res = await fetch(`/api/contacts/${contactId}/transactions/${txId}`, {
          method: 'DELETE',
        });
        if (!res.ok) throw new Error('Failed to delete entry');
      });
    } catch (err) {
      console.error('Error deleting transaction:', err);
      saveContactsState(snapshot);
      showToast('Could not delete entry', 'error', {
        action: { label: 'Retry', onClick: () => void handleDeleteTransaction(txId) },
      });
    }
  };

  const handleRecordTripSettlement = async (
    contactId: string,
    amount: number,
    type: 'gave' | 'got',
    remark: string
  ): Promise<{ ok: boolean; txId?: string; error?: string }> => {
    const newTxId = 'tx_' + Date.now();
    const today = new Date().toISOString().split('T')[0];

    try {
      const res = await fetch(`/api/contacts/${contactId}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: newTxId,
          amount,
          type,
          remark,
          mode: defaultTxMode || 'Online Transfer',
          category: 'travel',
          date: today,
        }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { ok: false, error: body.error || 'Failed to record on ledger' };
      }

      const createdTx = await res.json();
      const txId = createdTx?.id || newTxId;
      const updatedContacts = contacts.map((c) => {
        if (c.id !== contactId) return c;
        return {
          ...c,
          transactions: [...c.transactions, createdTx],
        };
      });
      saveContactsState(updatedContacts);
      return { ok: true, txId };
    } catch (err) {
      console.error('Error recording trip settlement to ledger:', err);
      return { ok: false, error: 'Could not reach the server' };
    }
  };

  const handleEnsureTripContact = async (
    name: string,
    phone?: string
  ): Promise<Contact | null> => {
    const trimmed = name.trim();
    if (!trimmed) return null;

    const existing = contacts.find(
      (c) => c.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (existing) return existing;

    const newContactId = 'c_' + Date.now();
    const phoneVal = (phone || '').trim() || `9${String(Date.now()).slice(-9)}`;
    const avatarSeed = randomAvatarPreset();
    const newContact: Contact = {
      id: newContactId,
      name: trimmed,
      phone: phoneVal,
      avatarSeed,
      transactions: [],
      createdAt: new Date().toISOString(),
    };

    try {
      const res = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newContact),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        showToast(body.error || 'Could not create contact', 'error');
        return null;
      }
      const saved = await res.json().catch(() => newContact);
      const merged = { ...newContact, ...saved };
      saveContactsState([merged, ...contacts]);
      return merged;
    } catch (err) {
      console.error('Error creating trip contact:', err);
      showToast('Could not create contact', 'error');
      return null;
    }
  };

  const handleUnlinkPeer = async () => {
    if (!selectedContactId || selectedContact?.role === 'peer') return;
    const confirmed = await confirmAction({
      title: 'Unlink shared access?',
      message: 'They will lose edit access until they claim this chat again with a matching phone/email.',
      confirmLabel: 'Unlink',
      tone: 'danger',
    });
    if (!confirmed) return;
    const contactId = selectedContactId;
    const snapshot = contactsRef.current;
    saveContactsState(
      snapshot.map((c) =>
        c.id === contactId ? { ...c, peerLinked: false, peerUserId: undefined } : c
      )
    );
    try {
      await trackWrite(async () => {
        const res = await fetch(`/api/contacts/${contactId}/unlink`, { method: 'POST' });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || 'Failed to unlink');
        }
        await loadContacts({ silent: true });
      });
    } catch (err) {
      saveContactsState(snapshot);
      showToast(err instanceof Error ? err.message : 'Failed to unlink', 'error', {
        action: { label: 'Retry', onClick: () => void handleUnlinkPeer() },
      });
    }
  };

  const handleRestoreTransaction = async (txId: string) => {
    if (!selectedContactId) return;
    const contactId = selectedContactId;
    setHistoryTx(null);
    showToast('Restoring entry…', 'info', { durationMs: 1400 });
    try {
      await trackWrite(async () => {
        const res = await fetch(`/api/contacts/${contactId}/transactions/${txId}/restore`, {
          method: 'POST',
        });
        if (!res.ok) throw new Error('Restore failed');
        await loadContacts({ silent: true });
      });
      showToast('Transaction restored', 'success');
    } catch {
      showToast('Could not restore transaction', 'error', {
        action: { label: 'Retry', onClick: () => void handleRestoreTransaction(txId) },
      });
    }
  };

  const handleOpenSettlement = (mode: 'full' | 'partial') => {
    if (!selectedContact) return;
    const balance = getContactBalance(selectedContact);
    if (balance === 0) return;

    const settleAmount = Math.abs(balance);
    const settleType = balance > 0 ? 'got' : 'gave';

    setTxAmount(mode === 'full' ? settleAmount.toString() : '');
    setTxType(settleType);
    setTxRemark(mode === 'full' ? '🤝 Full Settlement' : '🤝 Partial Settlement');
    setTxMode('Cash');
    setTxCategory('personal');
    setTxDate(new Date().toISOString().split('T')[0]);
    setTxDueDate('');
    setEditingTransaction(null);
    setIsAddTransactionOpen(true);
  };

  const getOrCreateShareUrl = async (contactId: string) => {
    const res = await fetch(`/api/contacts/${contactId}/share`, { method: 'POST' });
    if (!res.ok) {
      throw new Error('Failed to create chat link');
    }
    const data = await res.json();
    // Keep token on local contact so later shares are instant
    if (data.shareToken) {
      setContacts((prev) => {
        const next = prev.map((c) => (c.id === contactId ? { ...c, shareToken: data.shareToken } : c));
        if (userKeyRef.current) writeContactsCache(userKeyRef.current, next);
        return next;
      });
    }
    return String(data.shareUrl || '');
  };

  const buildReminderMessage = (contact: Contact, shareUrl?: string, dueLabel?: string) => {
    const balance = getContactBalance(contact);
    if (balance === 0) return '';

    const name = contact.name;
    const amount = `₹${Math.abs(balance).toLocaleString('en-IN')}`;
    const dueLine = dueLabel ? `\nDue: ${dueLabel}` : '';
    const myMobile = digitsOnly(userPhone).slice(-10);

    let text =
      balance > 0
        ? `Hi ${name},\n\nJust reminding you — ${amount} is still left from your side.${dueLine}\n\nSend it whenever you can. Thank you!`
        : `Hi ${name},\n\nJust a quick note — I still have to give you ${amount}.${dueLine}\n\nI'll send it soon. Thanks!`;

    if (balance > 0 && myMobile.length === 10 && !myMobile.startsWith('00000')) {
      text += `\n\nPay on UPI to my number: ${myMobile}`;
    }

    if (shareUrl) {
      text += `\n\nSee our chat here:\n${shareUrl}`;
    }

    return text;
  };

  const openEditContactFor = (contact: Contact) => {
    setContactName(contact.name);
    setContactPhone(contact.phone);
    setContactEmail(contact.email || '');
    setContactDueDate(contact.dueDate || '');
    setContactAvatarSeed(
      (contact.avatarSeed as AvatarPresetId) || presetFromFallback(contact.id)
    );
    setIsEditContactOpen(true);
  };

  const handlePayViaUpi = (contactId?: string) => {
    const contact =
      (contactId ? contacts.find((c) => c.id === contactId) : null) || selectedContact;
    if (!contact) return;

    const balance = getContactBalance(contact);
    if (!(balance < 0)) {
      showToast('UPI pay is for balances you owe', 'info');
      return;
    }
    if (contact.isSample) {
      showToast('Sample friends can’t be paid on UPI', 'info');
      return;
    }

    const amount = Math.abs(balance);
    const pa = resolveUpiPayee({ phone: contact.phone, upiId: contact.upiId });
    if (!pa) {
      showToast('Add their mobile number to pay on UPI', 'warn');
      if (contact.role !== 'peer') {
        openContactChat(contact.id);
        openEditContactFor(contact);
      }
      return;
    }

    const url = buildUpiPayUrl({
      pa,
      am: amount,
      pn: contact.name,
      tn: `Udharwale · ${userName || 'Settle'}`,
    });
    if (!url) {
      showToast('Could not open UPI — check their mobile number', 'error');
      return;
    }

    window.location.href = url;
    const viaMobile = Boolean(phoneToUpiPa(contact.phone || ''));
    showToast(
      viaMobile
        ? 'Opening UPI with their mobile number — tap Settle after paying'
        : 'After paying, tap Settle to record it',
      'info'
    );
  };

  const copyTextToClipboard = async (text: string, successMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg, 'success');
      return true;
    } catch (err) {
      console.error('Copy failed', err);
      showToast('Could not copy message', 'error');
      return false;
    }
  };

  const handleShareApp = async () => {
    const url = SITE_URL;
    const message = getAppShareMessage(url);
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({
          title: APP_SHARE_TITLE,
          text: APP_SHARE_TEXT,
          url,
        });
        return;
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      console.error('Share app failed', err);
    }
    await copyTextToClipboard(message, 'Invite link copied — paste it anywhere');
  };

  const handleWhatsAppReminder = async (contactId?: string, dueLabel?: string) => {
    const contact =
      (contactId ? contacts.find((c) => c.id === contactId) : null) || selectedContact;
    if (!contact) return;
    if (contact.isSample) {
      showToast('Sample friends can’t be reminded on WhatsApp', 'info');
      return;
    }
    const waPhone = toWhatsAppPhone(contact.phone || '');
    if (!waPhone) {
      showToast('Add a valid phone number to remind on WhatsApp', 'warn');
      return;
    }
    try {
      const shareUrl = await getOrCreateShareUrl(contact.id);
      const msg = buildReminderMessage(contact, shareUrl, dueLabel);
      if (!msg) return;

      const whatsappUrl = `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(msg)}`;
      window.open(whatsappUrl, '_blank');
    } catch (err) {
      console.error(err);
      showToast('Could not prepare reminder link', 'error');
    }
  };

  const handleCopyReminder = async (contactId?: string, dueLabel?: string) => {
    const contact =
      (contactId ? contacts.find((c) => c.id === contactId) : null) || selectedContact;
    if (!contact) return;
    try {
      const shareUrl = await getOrCreateShareUrl(contact.id);
      const msg = buildReminderMessage(contact, shareUrl, dueLabel);
      if (!msg) return;
      await copyTextToClipboard(msg, 'Reminder copied — paste it anywhere');
    } catch (err) {
      console.error(err);
      showToast('Could not prepare reminder link', 'error');
    }
  };

  const handleCopyChatLink = async () => {
    if (!selectedContact || isSharingLink) return;
    setIsSharingLink(true);
    try {
      const shareUrl = await getOrCreateShareUrl(selectedContact.id);
      await copyTextToClipboard(shareUrl, 'Chat link copied');
    } catch (err) {
      console.error(err);
      showToast('Could not create chat link', 'error', {
        action: { label: 'Retry', onClick: () => void handleCopyChatLink() },
      });
    } finally {
      setIsSharingLink(false);
    }
  };

  /** Share message body only — do not also pass `url` or apps paste the link twice. */
  const sharePreparedText = async (title: string, text: string) => {
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, text });
      } else {
        await copyTextToClipboard(text, 'Message copied — paste it anywhere');
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        console.error('Share failed', err);
        showToast('Could not share message', 'error');
      }
    }
  };

  const handleShareChatLinkPromo = async (contactId?: string) => {
    const contact =
      (contactId ? contacts.find((c) => c.id === contactId) : null) || selectedContact;
    if (!contact || isSharingLink) return;
    setIsSharingLink(true);
    try {
      const shareUrl = await getOrCreateShareUrl(contact.id);
      const text = getChatShareMessage(shareUrl);
      await sharePreparedText(`Chat with ${contact.name}`, text);
    } catch (err) {
      console.error(err);
      showToast('Could not prepare chat link', 'error', {
        action: { label: 'Retry', onClick: () => void handleShareChatLinkPromo(contact.id) },
      });
    } finally {
      setIsSharingLink(false);
    }
  };

  const openLedgerSharePreview = async (kind: LedgerSharePreviewKind) => {
    if (!selectedContact) return;
    setLedgerSharePreparing(true);
    setLedgerSharePreview({
      kind,
      title: kind === 'balance' ? `Balance with ${selectedContact.name}` : `Money record with ${selectedContact.name}`,
      text: '',
    });
    try {
      const shareUrl = await getOrCreateShareUrl(selectedContact.id);
      const balance = getContactBalance(selectedContact);
      const text =
        kind === 'balance'
          ? buildBalanceShareText(selectedContact, balance, shareUrl)
          : buildLedgerShareText(selectedContact, balance, shareUrl);
      setLedgerSharePreview({
        kind,
        title: kind === 'balance' ? `Balance with ${selectedContact.name}` : `Money record with ${selectedContact.name}`,
        text,
      });
    } catch (err) {
      console.error(err);
      setLedgerSharePreview(null);
      showToast('Could not prepare message', 'error', {
        action: { label: 'Retry', onClick: () => void openLedgerSharePreview(kind) },
      });
    } finally {
      setLedgerSharePreparing(false);
    }
  };

  const formatChatDateLabel = (dateStr: string) => {
    const date = new Date(`${dateStr}T00:00:00`);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const target = new Date(date);
    target.setHours(0, 0, 0, 0);

    if (target.getTime() === today.getTime()) return 'Today';
    if (target.getTime() === yesterday.getTime()) return 'Yesterday';
    return date.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() !== today.getFullYear() ? 'numeric' : undefined,
    });
  };

  const formatEventDate = (dateStr: string) =>
    new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

  const formatLoggedAt = (iso?: string) => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  // ─── Toast System ───────────────────────────────────────────────────────
  type ToastItem = {
    id: number;
    type: 'success' | 'error' | 'info' | 'warn';
    msg: string;
    leaving?: boolean;
    action?: { label: string; onClick: () => void };
  };
  const [toasts, setToasts] = React.useState<ToastItem[]>([]);
  const toastCounter = React.useRef(0);
  const dismissToast = React.useCallback((id: number) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 300);
  }, []);
  const showToast = React.useCallback((
    msg: string,
    type: 'success' | 'error' | 'info' | 'warn' = 'info',
    opts?: { action?: { label: string; onClick: () => void }; durationMs?: number }
  ) => {
    const id = ++toastCounter.current;
    setToasts((prev) => [...prev, { id, type, msg, action: opts?.action }]);
    const duration = opts?.durationMs ?? (opts?.action ? 8000 : type === 'error' ? 5200 : 3800);
    setTimeout(() => dismissToast(id), duration);
  }, [dismissToast]);

  const confirmAction = React.useCallback((options: {
    title: string;
    message: string;
    confirmLabel?: string;
    tone?: 'danger' | 'default';
    extraActions?: { label: string; onClick: () => void }[];
  }) => {
    setConfirmDialog(options);
    return new Promise<boolean>((resolve) => {
      confirmResolverRef.current = resolve;
    });
  }, []);

  const closeConfirmDialog = React.useCallback((confirmed: boolean) => {
    confirmResolverRef.current?.(confirmed);
    confirmResolverRef.current = null;
    setConfirmDialog(null);
  }, []);

  const downloadTextFile = (filename: string, content: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportBackup = () => {
    const backup = {
      app: SITE_CREDIT_LINE,
      exportedAt: new Date().toISOString(),
      user: { name: userName, email: userEmail },
      settings: { theme, defaultTxMode, compactLedgerView, showBalances },
      stats,
      contacts,
    };

    downloadTextFile(
      `udharwale-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(backup, null, 2),
      'application/json'
    );
    showToast('Backup downloaded as JSON', 'success');
  };

  const handleExportCsv = () => {
    if (contacts.length === 0) {
      showToast('Add at least one contact before exporting CSV.', 'warn');
      return;
    }

    const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const rows = [
      ['Contact', 'Phone', 'Email', 'Transaction Date', 'Logged At', 'Type', 'Mode', 'Category', 'Remark', 'Amount'],
      ...contacts.flatMap((contact) =>
        contact.transactions.length > 0
          ? contact.transactions.map((transaction) => [
            contact.name,
            contact.phone,
            contact.email || '',
            transaction.date,
            transaction.createdAt || '',
            transaction.type === 'gave' ? 'You gave' : 'You got',
            transaction.mode,
            LEDGER_CATEGORY_CONFIG[
              transaction.category && LEDGER_CATEGORIES.includes(transaction.category)
                ? transaction.category
                : 'other'
            ].label,
            transaction.remark,
            transaction.amount,
          ])
          : [[contact.name, contact.phone, contact.email || '', '', '', '', '', '', 'No transactions yet', '']]
      ),
    ];

    downloadTextFile(
      `udharwale-ledger-${new Date().toISOString().slice(0, 10)}.csv`,
      rows.map((row) => row.map(escapeCsv).join(',')).join('\n'),
      'text/csv'
    );
    showToast('Ledger downloaded for Excel (.csv)', 'success');
  };

  const handleExportTxt = () => {
    if (contacts.length === 0) {
      showToast('Nothing to download yet.', 'warn');
      return;
    }

    const lines: string[] = [
      `${SITE_CREDIT_LINE} — Full ledger export`,
      `Exported: ${new Date().toLocaleString('en-IN')}`,
      `User: ${userName || 'Unknown'}${userEmail ? ` <${userEmail}>` : ''}`,
      `Contacts: ${contacts.length}`,
      '',
    ];

    contacts.forEach((contact, index) => {
      const balance = getContactBalance(contact);
      lines.push(`${index + 1}. ${contact.name}`);
      lines.push(`   Phone: ${contact.phone || '—'}`);
      if (contact.email) lines.push(`   Email: ${contact.email}`);
      lines.push(
        `   Balance: ${
          balance === 0
            ? 'Settled'
            : balance > 0
              ? `Owes you ₹${Math.abs(balance).toLocaleString('en-IN')}`
              : `You owe ₹${Math.abs(balance).toLocaleString('en-IN')}`
        }`
      );
      if (contact.transactions.length === 0) {
        lines.push('   Transactions: none');
      } else {
        lines.push('   Transactions:');
        contact.transactions.forEach((tx) => {
          const category =
            LEDGER_CATEGORY_CONFIG[
              tx.category && LEDGER_CATEGORIES.includes(tx.category) ? tx.category : 'other'
            ].label;
          lines.push(
            `   - ${tx.date} | ${tx.type === 'gave' ? 'Gave' : 'Got'} ₹${Number(tx.amount).toLocaleString('en-IN')} | ${tx.mode} | ${category} | ${tx.remark || '—'}`
          );
        });
      }
      lines.push('');
    });

    downloadTextFile(
      `udharwale-ledger-${new Date().toISOString().slice(0, 10)}.txt`,
      lines.join('\n'),
      'text/plain'
    );
    showToast('Ledger downloaded as text (.txt)', 'success');
  };

  const handleCopyLedgerSummary = async () => {
    const summary = [
      `${SITE_CREDIT_LINE} — Ledger Summary`,
      `User: ${userName || 'Unknown'}${userEmail ? ` <${userEmail}>` : ''}`,
      `Contacts: ${ledgerSummary.contactCount}`,
      `Transactions: ${ledgerSummary.transactionCount}`,
      `You'll receive: ₹${stats.totalCredit.toLocaleString('en-IN')}`,
      `You owe: ₹${stats.totalDebit.toLocaleString('en-IN')}`,
      `Net balance: ${stats.netBalance >= 0 ? '+' : '-'}₹${Math.abs(stats.netBalance).toLocaleString('en-IN')}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(summary);
      showToast('Ledger summary copied', 'success');
    } catch {
      showToast('Could not copy summary', 'error');
    }
  };

  const handlePrintLedgerPdf = () => {
    const rows = contacts.flatMap((contact) =>
      contact.transactions.map((transaction) => ({
        contact: contact.name,
        phone: contact.phone,
        date: transaction.date,
        loggedAt: formatLoggedAt(transaction.createdAt) || '—',
        type: transaction.type === 'gave' ? 'You gave' : 'You got',
        mode: transaction.mode,
        category:
          LEDGER_CATEGORY_CONFIG[
            transaction.category && LEDGER_CATEGORIES.includes(transaction.category)
              ? transaction.category
              : 'other'
          ].label,
        remark: transaction.remark,
        amount: transaction.amount,
      }))
    );

    const popup = window.open('about:blank', '_blank');
    if (!popup) {
      showToast('Pop-up blocked. Allow pop-ups to print or save the PDF.', 'warn');
      return;
    }

    const escapeHtml = (value: string | number) =>
      String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

    popup.document.open();
    popup.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Udharwale Ledger Export</title>
          <style>
            body { font-family: Arial, sans-serif; color: #111827; margin: 32px; }
            h1 { margin: 0 0 4px; font-size: 26px; }
            button { cursor: pointer; }
            .muted { color: #64748b; font-size: 12px; }
            .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin: 24px 0; }
            .stat { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
            .label { color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: 700; }
            .value { font-size: 18px; font-weight: 800; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 12px; }
            th, td { border-bottom: 1px solid #e2e8f0; padding: 8px; text-align: left; }
            th { background: #f8fafc; font-size: 10px; text-transform: uppercase; color: #475569; }
            .amount { text-align: right; font-weight: 700; }
            @media print { button { display: none; } body { margin: 20px; } }
          </style>
        </head>
        <body>
          <button onclick="window.print()" style="float:right;padding:8px 12px;border:1px solid #cbd5e1;border-radius:8px;background:white;color:#111827;font-weight:700;">Print / Save PDF</button>
          <h1>Udharwale Ledger</h1>
          <div class="muted">Exported ${new Date().toLocaleString('en-IN')} · ${escapeHtml(userName || 'Account')} · ${escapeHtml(SITE_CREDIT_LINE)}</div>
          <div class="stats">
            <div class="stat"><div class="label">Contacts</div><div class="value">${ledgerSummary.contactCount}</div></div>
            <div class="stat"><div class="label">Transactions</div><div class="value">${ledgerSummary.transactionCount}</div></div>
            <div class="stat"><div class="label">Net Balance</div><div class="value">${stats.netBalance >= 0 ? '+' : '-'}₹${Math.abs(stats.netBalance).toLocaleString('en-IN')}</div></div>
          </div>
          <table>
            <thead>
              <tr><th>Transaction Date</th><th>Logged At</th><th>Contact</th><th>Type</th><th>Mode</th><th>Category</th><th>Remark</th><th class="amount">Amount</th></tr>
            </thead>
            <tbody>
              ${rows.length === 0
        ? '<tr><td colspan="8">No transactions yet.</td></tr>'
        : rows.map((row) => `
                  <tr>
                    <td>${escapeHtml(row.date)}</td>
                    <td>${escapeHtml(row.loggedAt)}</td>
                    <td>${escapeHtml(row.contact)}<div class="muted">${escapeHtml(row.phone)}</div></td>
                    <td>${escapeHtml(row.type)}</td>
                    <td>${escapeHtml(row.mode)}</td>
                    <td>${escapeHtml(row.category)}</td>
                    <td>${escapeHtml(row.remark)}</td>
                    <td class="amount">₹${row.amount.toLocaleString('en-IN')}</td>
                  </tr>
                `).join('')}
            </tbody>
          </table>
          <p class="muted" style="margin-top:24px;">${escapeHtml(SITE_CREDIT_LINE)}</p>
        </body>
      </html>
    `);
    popup.document.close();
    popup.focus();
    popup.setTimeout(() => popup.print(), 300);
    showToast('Printable ledger opened. Choose Save as PDF in the print dialog.', 'success');
  };

  const handleRestoreBackupFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const backupContacts = parsed?.contacts;

      if (!Array.isArray(backupContacts)) {
        showToast('Invalid backup file: contacts array missing.', 'error');
        return;
      }

      const confirmed = await confirmAction({
        title: 'Restore backup?',
        message: `This will import ${backupContacts.length} contact(s). Existing duplicate IDs will be skipped by the server.`,
        confirmLabel: 'Restore Backup',
        tone: 'default',
      });
      if (!confirmed) return;

      const res = await fetch('/api/contacts/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacts: backupContacts }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        showToast(data?.error || 'Failed to restore backup.', 'error');
        return;
      }

      const data = await res.json();
      await loadContacts();
      showToast(`Restored ${data.insertedCount || 0} contact(s) from backup`, 'success');
    } catch (error) {
      console.error('Restore backup failed:', error);
      showToast('Could not read this backup file.', 'error');
    }
  };

  const openSecurityModal = (type: 'password' | 'pin' | 'answer') => {
    setSecurityModal(type);
    setSecurityCurrentPassword('');
    setSecurityPrimaryValue('');
    setSecurityConfirmValue('');
  };

  const closeSecurityModal = () => {
    if (isUpdatingSecurity) return;
    setSecurityModal(null);
    setSecurityCurrentPassword('');
    setSecurityPrimaryValue('');
    setSecurityConfirmValue('');
  };

  const getPasswordScore = (value: string) => {
    return [
      value.length >= 8,
      /[A-Z]/.test(value),
      /[0-9]/.test(value),
      /[^A-Za-z0-9]/.test(value),
    ].filter(Boolean).length;
  };

  const handleSecurityUpdate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!securityModal) return;

    if (!securityCurrentPassword) {
      showToast('Enter your current password first.', 'warn');
      return;
    }

    if (!securityPrimaryValue) {
      showToast('Enter the new security value.', 'warn');
      return;
    }

    if (securityPrimaryValue !== securityConfirmValue) {
      showToast('Confirmation does not match.', 'warn');
      return;
    }

    const payload: {
      currentPassword: string;
      newPassword?: string;
      recoveryPin?: string;
      securityAnswer?: string;
    } = { currentPassword: securityCurrentPassword };

    if (securityModal === 'password') {
      if (securityPrimaryValue.length < 8) {
        showToast('New password must be at least 8 characters.', 'warn');
        return;
      }
      payload.newPassword = securityPrimaryValue;
    }

    if (securityModal === 'pin') {
      if (!/^\d{4}$/.test(securityPrimaryValue)) {
        showToast('Recovery PIN must be exactly 4 digits.', 'warn');
        return;
      }
      payload.recoveryPin = securityPrimaryValue;
    }

    if (securityModal === 'answer') {
      if (securityPrimaryValue.trim().length < 2) {
        showToast('Recovery answer is too short.', 'warn');
        return;
      }
      payload.securityAnswer = securityPrimaryValue;
    }

    setIsUpdatingSecurity(true);

    try {
      const res = await fetch('/api/auth/security', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || 'Could not update security settings.', 'error');
        return;
      }

      showToast('Account security updated', 'success');
      setSecurityModal(null);
      setSecurityCurrentPassword('');
      setSecurityPrimaryValue('');
      setSecurityConfirmValue('');
    } catch (error) {
      console.error('Security update failed:', error);
      showToast('Could not update security settings.', 'error');
    } finally {
      setIsUpdatingSecurity(false);
    }
  };

  const securityModalCopy = securityModal
    ? {
      password: {
        title: 'Change Password',
        description: 'Create a new password for your account. You will need your current password to confirm this change.',
        label: 'New Password',
        confirmLabel: 'Confirm New Password',
        placeholder: 'At least 8 characters',
        type: 'password',
        inputMode: undefined,
        maxLength: undefined,
        saveLabel: 'Save Password',
      },
      pin: {
        title: 'Update Recovery PIN',
        description: 'Replace the 4-digit PIN used during account recovery.',
        label: 'New Recovery PIN',
        confirmLabel: 'Confirm Recovery PIN',
        placeholder: '4 digits',
        type: 'password',
        inputMode: 'numeric' as const,
        maxLength: 4,
        saveLabel: 'Save PIN',
      },
      answer: {
        title: 'Update Recovery Answer',
        description: 'Replace your recovery answer with something memorable but hard to guess.',
        label: 'New Recovery Answer',
        confirmLabel: 'Confirm Recovery Answer',
        placeholder: 'Your private answer',
        type: 'text',
        inputMode: undefined,
        maxLength: undefined,
        saveLabel: 'Save Answer',
      },
    }[securityModal]
    : null;
  const passwordScore = getPasswordScore(securityPrimaryValue);
  const isChatOpen = activeTab === 'ledgers' && mobileView === 'ledger' && !!selectedContactId;

  // Phone/PWA back closes overlays; chat/trips use URL history (dashboard-nav)
  useHistoryLayer(!!detailTx, () => setDetailTx(null));
  useHistoryLayer(!!txSharePayload, () => setTxSharePayload(null));
  useHistoryLayer(!!ledgerSharePreview, () => setLedgerSharePreview(null));
  useHistoryLayer(isAddTransactionOpen, () => {
    setIsAddTransactionOpen(false);
    setEditingTransaction(null);
  });
  useHistoryLayer(isAddContactOpen, () => setIsAddContactOpen(false));
  useHistoryLayer(isEditContactOpen, () => setIsEditContactOpen(false));
  useHistoryLayer(!!historyTx, () => setHistoryTx(null));
  useHistoryLayer(!!securityModal, () => setSecurityModal(null));
  useHistoryLayer(isEditProfileOpen, () => setIsEditProfileOpen(false));
  useHistoryLayer(!!confirmDialog, () => closeConfirmDialog(false));
  useHistoryLayer(isContactMenuOpen, () => setIsContactMenuOpen(false));
  useHistoryLayer(!!profileContactId, () => setProfileContactId(null));

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden relative" style={{ background: 'var(--bg-raised)', fontFamily: "'Outfit', system-ui, sans-serif", color: 'var(--text-primary)' }}>

      {/* ── Toast Container ─────────────────────────── */}
      <div className="toast-container">
        {pendingWrites > 0 ? (
          <div className="toast toast-info" style={{ opacity: 0.95 }}>
            <Loader2 className="w-4 h-4 shrink-0 animate-spin" />
            <span>Saving…</span>
          </div>
        ) : null}
        {toasts.map(t => (
          <div key={t.id} className={`toast toast-${t.type}${t.leaving ? ' leaving' : ''}`}>
            <span className="shrink-0 text-base">
              {t.type === 'success' ? '✅' : t.type === 'error' ? '❌' : t.type === 'warn' ? '⚠️' : 'ℹ️'}
            </span>
            <span className="min-w-0 flex-1">{t.msg}</span>
            {t.action ? (
              <button
                type="button"
                className="shrink-0 text-xs font-extrabold uppercase tracking-wide px-2 py-1 rounded-lg"
                style={{ background: 'var(--bg-raised)', color: 'inherit', border: '1px solid var(--border-soft)' }}
                onClick={() => {
                  const run = t.action?.onClick;
                  dismissToast(t.id);
                  run?.();
                }}
              >
                {t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {confirmDialog && (
        <ConfirmDialog
          title={confirmDialog.title}
          message={confirmDialog.message}
          confirmLabel={confirmDialog.confirmLabel}
          tone={confirmDialog.tone}
          extraActions={confirmDialog.extraActions}
          onCancel={() => closeConfirmDialog(false)}
          onConfirm={() => closeConfirmDialog(true)}
        />
      )}

      <TransactionShareSheet
        open={!!txSharePayload}
        data={txSharePayload}
        onClose={() => setTxSharePayload(null)}
        showToast={showToast}
      />

      <LedgerSharePreviewSheet
        open={!!ledgerSharePreview}
        kind={ledgerSharePreview?.kind || 'balance'}
        contactName={selectedContact?.name || ''}
        text={ledgerSharePreview?.text || ''}
        busy={ledgerSharePreparing}
        onClose={() => setLedgerSharePreview(null)}
        onShare={async () => {
          if (!ledgerSharePreview?.text) return;
          await sharePreparedText(ledgerSharePreview.title, ledgerSharePreview.text);
          setLedgerSharePreview(null);
        }}
        onCopy={async () => {
          if (!ledgerSharePreview?.text) return;
          const ok = await copyTextToClipboard(
            ledgerSharePreview.text,
            'Message copied — paste it anywhere'
          );
          if (ok) setLedgerSharePreview(null);
        }}
      />

      {detailTx && selectedContact && (() => {
        const isGave = detailTx.type === 'gave';
        const accent = isGave ? 'var(--emerald)' : 'var(--rose)';
        const cat =
          LEDGER_CATEGORY_CONFIG[
            detailTx.category && LEDGER_CATEGORIES.includes(detailTx.category)
              ? detailTx.category
              : 'other'
          ];
        const actions = [
          {
            key: 'share',
            label: 'Share',
            icon: Share2,
            color: 'var(--primary)',
            onClick: () => {
              const tx = detailTx;
              const contact = selectedContact;
              setDetailTx(null);
              void (async () => {
                let chatLink: string | null = null;
                try {
                  chatLink = await getOrCreateShareUrl(contact.id);
                } catch {
                  chatLink = null;
                }
                setTxSharePayload({
                  transaction: tx,
                  contactName: contact.name,
                  userName: userName || 'You',
                  contactPhone: contact.phone || null,
                  chatLink,
                });
              })();
            },
          },
          {
            key: 'edit',
            label: 'Edit',
            icon: Pencil,
            color: 'var(--text-secondary)',
            onClick: () => {
              handleOpenEditTx(detailTx);
              setDetailTx(null);
            },
          },
          {
            key: 'history',
            label: 'History',
            icon: History,
            color: 'var(--text-muted)',
            onClick: () => {
              setHistoryTx(detailTx);
              setDetailTx(null);
            },
          },
          {
            key: 'delete',
            label: 'Delete',
            icon: Trash2,
            color: 'var(--rose)',
            onClick: () => {
              const id = detailTx.id;
              setDetailTx(null);
              void handleDeleteTransaction(id);
            },
          },
        ] as const;

        return (
          <div className="fixed inset-0 z-[55] flex items-end sm:items-center justify-center">
            <div
              className="absolute inset-0"
              style={{ background: 'rgba(0,0,0,0.45)' }}
              onClick={() => setDetailTx(null)}
            />
            <div
              className="relative w-full max-w-md rounded-t-[20px] sm:rounded-[20px] overflow-hidden animate-slide-up"
              style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
            >
              <div
                className="flex items-start justify-between gap-3 px-5 pt-4 pb-3"
                style={{ borderBottom: '1px solid var(--border-soft)' }}
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.12em]" style={{ color: accent }}>
                    {isGave ? 'You gave' : 'You got'} · {selectedContact.name}
                  </p>
                  <p className="text-3xl font-bold tabular-nums mt-1 leading-none" style={{ color: accent }}>
                    ₹{detailTx.amount.toLocaleString('en-IN')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailTx(null)}
                  className="h-9 w-9 rounded-xl inline-flex items-center justify-center shrink-0"
                  style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="px-5 py-4 space-y-3">
                {detailTx.remark ? (
                  <p className="text-sm font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                    {detailTx.remark}
                  </p>
                ) : null}

                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'Date', value: formatEventDate(detailTx.date) },
                    { label: 'Mode', value: detailTx.mode === 'Online Transfer' ? 'Online' : 'Cash' },
                    { label: 'Category', value: cat.label },
                    {
                      label: 'Due',
                      value: detailTx.dueDate ? formatEventDate(detailTx.dueDate) : '—',
                    },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="rounded-xl px-3 py-2.5"
                      style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)' }}
                    >
                      <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                        {row.label}
                      </p>
                      <p className="text-sm font-semibold mt-0.5" style={{ color: 'var(--text-primary)' }}>
                        {row.value}
                      </p>
                    </div>
                  ))}
                </div>

                {detailTx.dueDate ? (
                  <p className="text-xs inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                    <Clock3 className="w-3.5 h-3.5" />
                    Due {formatEventDate(detailTx.dueDate)}
                  </p>
                ) : null}
              </div>

              <div
                className="grid grid-cols-4 gap-2 px-4 pt-2"
                style={{
                  borderTop: '1px solid var(--border-soft)',
                  paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))',
                }}
              >
                {actions.map(({ key, label, icon: Icon, color, onClick }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={onClick}
                    className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl active:opacity-80"
                    style={{ background: 'var(--bg-raised)' }}
                  >
                    <span
                      className="h-10 w-10 rounded-full inline-flex items-center justify-center"
                      style={{
                        background: key === 'delete' ? 'rgba(194,59,74,0.1)' : 'var(--bg-surface)',
                        color,
                        border: '1px solid var(--border-soft)',
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                      {label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })()}

      {securityModal && securityModalCopy && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div
            className="absolute inset-0"
            style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(8px)' }}
            onClick={closeSecurityModal}
          />
          <div
            className="relative w-full max-w-md animate-slide-up rounded-t-3xl overflow-hidden"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', boxShadow: '0 24px 80px rgba(0,0,0,0.32)', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="flex items-start justify-between gap-4 px-5 py-4" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--primary)' }}>Security Center</p>
                <h3 className="mt-1 text-lg font-extrabold" style={{ color: 'var(--text-primary)' }}>{securityModalCopy.title}</h3>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>{securityModalCopy.description}</p>
              </div>
              <button
                type="button"
                onClick={closeSecurityModal}
                disabled={isUpdatingSecurity}
                className="p-1.5 rounded-xl transition-colors disabled:opacity-50"
                style={{ color: 'var(--text-muted)', background: 'var(--bg-raised)' }}
                aria-label="Close security dialog"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSecurityUpdate} className="p-5 space-y-4">
              <div className="rounded-2xl p-3 text-xs leading-relaxed" style={{ background: 'rgba(15,118,110,0.08)', border: '1px solid rgba(15,118,110,0.18)', color: 'var(--text-secondary)' }}>
                Confirming your current password keeps sensitive recovery settings from being changed from an unattended session.
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>Current Password</label>
                <input
                  type="password"
                  autoFocus
                  value={securityCurrentPassword}
                  onChange={(event) => setSecurityCurrentPassword(event.target.value)}
                  className="input-field"
                  placeholder="Required to continue"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{securityModalCopy.label}</label>
                <input
                  type={securityModalCopy.type}
                  inputMode={securityModalCopy.inputMode}
                  maxLength={securityModalCopy.maxLength}
                  value={securityPrimaryValue}
                  onChange={(event) => {
                    const nextValue = securityModal === 'pin'
                      ? event.target.value.replace(/[^0-9]/g, '')
                      : event.target.value;
                    setSecurityPrimaryValue(nextValue);
                  }}
                  className="input-field"
                  placeholder={securityModalCopy.placeholder}
                />
              </div>

              {securityModal === 'password' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-4 gap-1">
                    {[0, 1, 2, 3].map((index) => (
                      <div
                        key={index}
                        className="h-1.5 rounded-full"
                        style={{ background: index < passwordScore ? '#00a878' : 'var(--bg-raised)' }}
                      />
                    ))}
                  </div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Stronger passwords use 8+ characters with a mix of uppercase letters, numbers, and symbols.
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{securityModalCopy.confirmLabel}</label>
                <input
                  type={securityModalCopy.type}
                  inputMode={securityModalCopy.inputMode}
                  maxLength={securityModalCopy.maxLength}
                  value={securityConfirmValue}
                  onChange={(event) => {
                    const nextValue = securityModal === 'pin'
                      ? event.target.value.replace(/[^0-9]/g, '')
                      : event.target.value;
                    setSecurityConfirmValue(nextValue);
                  }}
                  className="input-field"
                  placeholder="Re-enter to confirm"
                />
              </div>

              <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
                <Button type="button" variant="secondary" onClick={closeSecurityModal} disabled={isUpdatingSecurity}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isUpdatingSecurity}>
                  {isUpdatingSecurity ? 'Saving...' : securityModalCopy.saveLabel}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSS Confetti Canvas */}
      {/* ── Confetti ─────────────────────────────── */}
      {particles.map((p) => (
        <div key={p.id} className="fixed pointer-events-none z-[60] rounded-sm"
          style={{ left: p.x, top: p.y, width: p.size, height: p.size, backgroundColor: p.color, transform: `rotate(${p.rotation}deg)`, opacity: 0.95 }} />
      ))}

      {/* ══════════════════════════════════════════════════════════
          PHONE APP SHELL (centered on desktop)
      ══════════════════════════════════════════════════════════ */}
      <div className="flex min-h-0 flex-1 justify-center overflow-hidden">
        <div
          className="relative flex h-full min-h-0 w-full max-w-md flex-col overflow-hidden"
          style={{ background: 'var(--bg-base)', borderLeft: '1px solid var(--border-soft)', borderRight: '1px solid var(--border-soft)' }}
        >
          {profileContact && (
            <ContactProfilePanel
              contact={profileContact}
              balance={getContactBalance(profileContact)}
              showBalances={showBalances}
              onToggleBalances={() => setShowBalances((v) => !v)}
              onClose={closeContactProfile}
              onMessage={() => {
                const id = profileContact.id;
                closeContactProfile();
                openContactChat(id);
              }}
              onEdit={
                profileContact.role === 'peer'
                  ? undefined
                  : () => {
                      if (selectedContactId !== profileContact.id) {
                        setSelectedContactId(profileContact.id);
                      }
                      closeContactProfile();
                      openEditContactFor(profileContact);
                    }
              }
              onPayUpi={
                getContactBalance(profileContact) < 0
                  ? () => {
                      closeContactProfile();
                      handlePayViaUpi(profileContact.id);
                    }
                  : undefined
              }
              onCopyPhone={
                profileContact.phone
                  ? async () => {
                      try {
                        await navigator.clipboard.writeText(profileContact.phone);
                        showToast('Phone copied', 'success');
                      } catch {
                        showToast('Could not copy phone', 'error');
                      }
                    }
                  : undefined
              }
              onCall={
                profileContact.phone && !profileContact.isSample
                  ? () => {
                      window.location.href = `tel:${profileContact.phone.replace(/[^\d+]/g, '')}`;
                    }
                  : undefined
              }
              onShareChat={
                profileContact.role === 'peer'
                  ? undefined
                  : () => {
                      const id = profileContact.id;
                      closeContactProfile();
                      void handleShareChatLinkPromo(id);
                    }
              }
              onCopyChatLink={
                profileContact.role === 'peer'
                  ? undefined
                  : async () => {
                      try {
                        const shareUrl = await getOrCreateShareUrl(profileContact.id);
                        await copyTextToClipboard(shareUrl, 'Chat link copied');
                        closeContactProfile();
                      } catch {
                        showToast('Could not create chat link', 'error');
                      }
                    }
              }
              onSettleFull={
                getContactBalance(profileContact) !== 0
                  ? () => {
                      const id = profileContact.id;
                      const balance = getContactBalance(profileContact);
                      closeContactProfile();
                      openContactChat(id);
                      const settleAmount = Math.abs(balance);
                      setTxAmount(settleAmount.toString());
                      setTxType(balance > 0 ? 'got' : 'gave');
                      setTxRemark('🤝 Full Settlement');
                      setTxMode('Cash');
                      setTxCategory('personal');
                      setTxDate(new Date().toISOString().split('T')[0]);
                      setTxDueDate('');
                      setEditingTransaction(null);
                      setIsAddTransactionOpen(true);
                    }
                  : undefined
              }
              onSettlePartial={
                getContactBalance(profileContact) !== 0
                  ? () => {
                      const id = profileContact.id;
                      const balance = getContactBalance(profileContact);
                      closeContactProfile();
                      openContactChat(id);
                      setTxAmount('');
                      setTxType(balance > 0 ? 'got' : 'gave');
                      setTxRemark('🤝 Partial Settlement');
                      setTxMode('Cash');
                      setTxCategory('personal');
                      setTxDate(new Date().toISOString().split('T')[0]);
                      setTxDueDate('');
                      setEditingTransaction(null);
                      setIsAddTransactionOpen(true);
                    }
                  : undefined
              }
              onUnlink={
                (profileContact.role === 'owner' || !profileContact.role) && profileContact.peerLinked
                  ? async () => {
                      const id = profileContact.id;
                      closeContactProfile();
                      setSelectedContactId(id);
                      await Promise.resolve();
                      setSelectedContactId(id);
                      const confirmed = await confirmAction({
                        title: 'Unlink shared access?',
                        message: 'They will lose edit access until they claim this chat again with a matching phone/email.',
                        confirmLabel: 'Unlink',
                        tone: 'danger',
                      });
                      if (!confirmed) return;
                      try {
                        const res = await fetch(`/api/contacts/${id}/unlink`, { method: 'POST' });
                        if (!res.ok) {
                          const body = await res.json().catch(() => ({}));
                          throw new Error(body.error || 'Failed to unlink');
                        }
                        await loadContacts();
                        showToast('Shared access unlinked', 'success');
                      } catch (err) {
                        showToast(err instanceof Error ? err.message : 'Failed to unlink', 'error');
                      }
                    }
                  : undefined
              }
              onDelete={
                profileContact.role === 'peer'
                  ? undefined
                  : async () => {
                      const id = profileContact.id;
                      closeContactProfile();
                      await handleDeleteContact(id);
                    }
              }
            />
          )}

          <main className="flex min-h-0 flex-1 flex-col overflow-hidden">

            {/* Cold-start skeleton — skipped when local cache is warm */}
            {showBootSkeleton && activeTab !== 'settings' && activeTab !== 'shared' && (
              <FriendsListSkeleton />
            )}

            {/* Error state */}
            {showBootError && activeTab !== 'shared' && (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-6">
                <div className="w-16 h-16 rounded-2xl flex items-center justify-center text-sm font-semibold"
                  style={{ background: 'rgba(194,59,74,0.08)', border: '1px solid rgba(194,59,74,0.15)', color: 'var(--rose)' }}>Offline</div>
                <div className="space-y-2">
                  <h3 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Couldn't load your data</h3>
                  <p className="text-sm max-w-xs" style={{ color: 'var(--text-secondary)' }}>Check your internet connection and try again.</p>
                </div>
                <button onClick={() => loadContacts()} className="btn-primary px-8">Retry</button>
              </div>
            )}

            {/* ── FRIENDS LIST (full screen) ─────────────────── */}
            {appReady && activeTab === 'ledgers' && !isChatOpen && (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* App bar */}
                <div className="px-4 pt-3 pb-2 shrink-0" style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-soft)' }}>
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => goToTab('settings')}
                        className="shrink-0 rounded-full"
                        aria-label="Open account"
                        title="Account"
                      >
                        <PersonAvatar
                          name={userName || 'You'}
                          seed={userAvatarSeed || userEmail || userPhone || userName || 'you'}
                          size="md"
                        />
                      </button>
                      <div className="min-w-0">
                        <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Friends</h1>
                        <p className="text-[11px] mt-1 truncate" style={{ color: 'var(--text-muted)' }}>
                          {isRefreshing || dbStatus === 'connecting'
                            ? 'Updating…'
                            : dbStatus === 'error'
                              ? 'Offline copy'
                              : 'Synced'}
                          {' · '}
                          {userName || 'You'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleShareApp()}
                        className="w-10 h-10 rounded-xl flex items-center justify-center"
                        style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)', color: 'var(--text-muted)' }}
                        aria-label="Share Udharwale"
                        title="Share app"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => setShowBalances(!showBalances)}
                        className="w-10 h-10 rounded-xl flex items-center justify-center"
                        style={{ background: showBalances ? 'var(--accent)' : 'var(--bg-raised)', border: '1px solid var(--border-soft)', color: showBalances ? 'var(--primary)' : 'var(--text-muted)' }}
                        aria-label={showBalances ? 'Hide balances' : 'Show balances'}>
                        {showBalances
                          ? <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.543 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                          : <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.29 3.29m0 0a10.05 10.05 0 015.71-1.581c4.478 0 8.268 2.943 9.543 7a9.97 9.97 0 01-1.563 3.029m-5.858-.908a3 3 0 00-4.243-4.243M9.878 9.878l-3.29-3.29" /></svg>}
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }}>
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                      </svg>
                    </div>
                    <input type="text" placeholder="Search friends…" value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-2.5 text-xs rounded-full font-medium outline-none"
                      style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }} />
                  </div>
                </div>

                {contacts.some((c) => c.isSample) ? (
                  <div
                    className="mx-4 mb-1 rounded-xl px-3 py-2.5"
                    style={{
                      background: 'rgba(180,83,9,0.1)',
                      border: '1px dashed rgba(180,83,9,0.35)',
                    }}
                  >
                    <p className="text-[11px] font-bold" style={{ color: '#f58529' }}>
                      Practice examples — not real people
                    </p>
                    <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                      Tap around to learn the app. Remove them anytime from Account.
                    </p>
                  </div>
                ) : null}

                {/* Filter chips */}
                <div className="px-4 py-2 shrink-0 flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                  {(['all', 'credit', 'debit', 'settled'] as const).map(f => (
                    <button key={f} onClick={() => setStatusFilter(f)}
                      className="shrink-0 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wide transition-all"
                      style={{
                        background: statusFilter === f
                          ? f === 'credit' ? 'rgba(16,185,129,0.15)' : f === 'debit' ? 'rgba(244,63,94,0.15)' : f === 'settled' ? 'rgba(15,118,110,0.15)' : 'rgba(15,118,110,0.15)'
                          : 'var(--bg-raised)',
                        color: statusFilter === f
                          ? f === 'credit' ? '#1ec28f' : f === 'debit' ? '#f56073' : f === 'settled' ? 'var(--primary)' : 'var(--primary)'
                          : 'var(--text-muted)',
                        border: `1px solid ${statusFilter === f ? 'rgba(255,255,255,0.1)' : 'var(--border-muted)'}`,
                      }}>
                      {f === 'all' ? 'All' : f === 'credit' ? "You'll get" : f === 'debit' ? 'You owe' : 'Settled'}
                    </button>
                  ))}
                  <div className="flex-1" />
                  <select value={sortBy} onChange={e => setSortBy(e.target.value as typeof sortBy)}
                    className="text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-full outline-none cursor-pointer"
                    style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)', color: 'var(--text-muted)' }}>
                    <option value="recent">Recent</option>
                    <option value="name">Name</option>
                    <option value="balance">Balance</option>
                  </select>
                </div>

                {/* Contact list */}
                <div className="flex-1 overflow-y-auto scrollbar-thin pb-24">
                  {contacts.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center p-8 space-y-4">
                      <div className="w-20 h-20 rounded-3xl flex items-center justify-center text-4xl animate-fade-slide-up"
                        style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)' }}>📖</div>
                      <div className="space-y-1 animate-fade-slide-up" style={{ animationDelay: '0.1s' }}>
                        <p className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>No contacts yet</p>
                        <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Add a friend to start tracking shared balances</p>
                      </div>
                      <button
                        type="button"
                        onClick={openAddFriends}
                        className="group inline-flex items-center gap-2.5 rounded-2xl px-5 py-3 text-sm font-bold animate-fade-slide-up active:scale-[0.98] transition-transform"
                        style={{
                          animationDelay: '0.2s',
                          background: 'linear-gradient(135deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 72%, #00376b) 100%)',
                          color: 'var(--primary-foreground)',
                          boxShadow: '0 8px 24px color-mix(in srgb, var(--primary) 35%, transparent)',
                        }}
                      >
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-xl"
                          style={{ background: 'rgba(255,255,255,0.18)' }}
                          aria-hidden
                        >
                          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 4v16m8-8H4" />
                          </svg>
                        </span>
                        Add friends
                      </button>
                    </div>
                  ) : (() => {
                    const filtered = contacts.filter(c => {
                      const bal = getContactBalance(c);
                      if (statusFilter === 'credit' && bal <= 0) return false;
                      if (statusFilter === 'debit' && bal >= 0) return false;
                      if (statusFilter === 'settled' && bal !== 0) return false;
                      if (searchQuery && !c.name.toLowerCase().includes(searchQuery.toLowerCase()) && !c.phone.includes(searchQuery)) return false;
                      return true;
                    }).sort((a, b) => {
                      if (sortBy === 'name') return a.name.localeCompare(b.name);
                      if (sortBy === 'balance') return Math.abs(getContactBalance(b)) - Math.abs(getContactBalance(a));
                      const lastA = a.transactions.length ? new Date(a.transactions[a.transactions.length - 1].date).getTime() : new Date(a.createdAt).getTime();
                      const lastB = b.transactions.length ? new Date(b.transactions[b.transactions.length - 1].date).getTime() : new Date(b.createdAt).getTime();
                      return lastB - lastA;
                    });

                    return filtered.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-center p-8 space-y-3">
                        <div className="text-3xl">🔍</div>
                        <p className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>No contacts match your filter</p>
                      </div>
                    ) : (
                      <div className="py-2">
                        {filtered.map(contact => {
                          const balance = getContactBalance(contact);
                          const isSelected = selectedContactId === contact.id;
                          const isPeekingThis = peekingContactId === contact.id;
                          const revealed = showBalances || isPeekingThis;
                          const balanceColor = balance > 0 ? '#10b981' : balance < 0 ? '#f43f5e' : 'var(--text-muted)';
                          const borderColor = balance > 0 ? '#10b981' : balance < 0 ? '#f43f5e' : 'transparent';
                          const dueReminder = balanceReminders.find((r) => r.contactId === contact.id);

                          return (
                            <div key={contact.id}
                              className={`flex items-center gap-3 px-4 py-3.5 cursor-pointer transition-all duration-150`}
                              style={{
                                background: isSelected ? 'rgba(15,118,110,0.08)' : 'transparent',
                                borderLeft: `3px solid ${isSelected ? 'var(--primary)' : borderColor}`,
                              }}
                              onClick={() => openContactChat(contact.id)}>

                              <button
                                type="button"
                                className="shrink-0 rounded-full"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openContactProfile(contact.id);
                                }}
                                aria-label={`${contact.name} profile`}
                              >
                                <PersonAvatar
                                  name={contact.name}
                                  seed={contact.avatarSeed || contact.id}
                                  size="md"
                                  ring={isSelected}
                                />
                              </button>

                              {/* Info */}
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <p className="font-bold text-sm truncate" style={{ color: 'var(--text-primary)' }}>{contact.name}</p>
                                  {contact.isSample && (
                                    <span
                                      className="shrink-0 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded"
                                      style={{
                                        background: 'rgba(180,83,9,0.14)',
                                        color: '#f58529',
                                        border: '1px dashed rgba(180,83,9,0.4)',
                                      }}
                                    >
                                      Sample
                                    </span>
                                  )}
                                  {(contact.role === 'peer' || contact.peerLinked) && (
                                    <span
                                      className="shrink-0 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full"
                                      style={{
                                        background: contact.role === 'peer' ? 'rgba(6,182,212,0.15)' : 'rgba(15,118,110,0.15)',
                                        color: contact.role === 'peer' ? '#0095f6' : 'var(--primary)',
                                      }}
                                    >
                                      {contact.role === 'peer' ? 'Linked' : 'Shared'}
                                    </span>
                                  )}
                                  {dueReminder && (
                                    <span
                                      className="shrink-0 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full"
                                      style={{
                                        background:
                                          dueReminder.urgency === 'overdue'
                                            ? 'rgba(244,63,94,0.15)'
                                            : 'rgba(245,158,11,0.15)',
                                        color: dueReminder.urgency === 'overdue' ? '#ed4956' : '#f58529',
                                      }}
                                    >
                                      {dueReminder.urgency === 'overdue' ? 'Overdue' : 'Due'}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                                  {dueReminder
                                    ? formatReminderLabel(dueReminder)
                                    : contact.role === 'peer'
                                      ? `From ${contact.ownerName || 'someone'} · both can edit`
                                      : contact.phone || 'No phone'}
                                </p>
                              </div>

                              {/* Balance + peek */}
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="text-right">
                                  {balance !== 0 && (
                                    <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                                      {balance > 0 ? "you'll get" : 'you owe'}
                                    </p>
                                  )}
                                  <p className="text-sm font-bold" style={{ color: balanceColor }}>
                                    {balance === 0 ? (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}>Settled</span>
                                    ) : revealed ? (
                                      `${balance > 0 ? '+' : '-'}₹${Math.abs(balance).toLocaleString('en-IN')}`
                                    ) : '•••'}
                                  </p>
                                </div>
                                {balance !== 0 && (
                                  <button
                                    onMouseDown={e => { e.stopPropagation(); setPeekingContactId(contact.id); }}
                                    onMouseUp={e => { e.stopPropagation(); setPeekingContactId(null); }}
                                    onMouseLeave={() => setPeekingContactId(null)}
                                    onTouchStart={e => { e.stopPropagation(); setPeekingContactId(contact.id); }}
                                    onTouchEnd={e => { e.stopPropagation(); setPeekingContactId(null); }}
                                    className="p-1 rounded-md transition-all select-none"
                                    title="Hold to peek"
                                    style={{ color: isPeekingThis ? 'var(--primary)' : 'var(--text-muted)' }}>
                                    {isPeekingThis
                                      ? <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.543 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
                                      : <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.29 3.29m0 0a10.05 10.05 0 015.71-1.581c4.478 0 8.268 2.943 9.543 7a9.97 9.97 0 01-1.563 3.029m-5.858-.908a3 3 0 00-4.243-4.243M9.878 9.878l-3.29-3.29" /></svg>
                                    }
                                  </button>
                                )}
                              </div>

                            </div>
                          );
                        })}

                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* ── CHAT (full screen) ─────────────────────────── */}
            {appReady && activeTab === 'ledgers' && isChatOpen && selectedContact && (() => {
              const contactBal = getContactBalance(selectedContact);

              return (
                <div className="relative flex-1 flex flex-col overflow-hidden animate-scale-in" style={{ background: 'var(--bg-base)' }}>
                  {/* Floating chat controls (no solid header/footer chrome) */}
                  <div className="absolute top-0 inset-x-0 z-20 pointer-events-none">
                    <div className="pointer-events-auto px-3 pt-3 pb-2 flex items-center gap-2">
                      <button
                        onClick={closeContactChat}
                        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 backdrop-blur-md"
                        style={{ background: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
                        aria-label="Back to friends"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 19l-7-7 7-7" />
                        </svg>
                      </button>

                      <button
                        type="button"
                        onClick={() => openContactProfile(selectedContact.id)}
                        className="min-w-0 flex-1 rounded-full px-3 py-1.5 backdrop-blur-md text-left"
                        style={{ background: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)', border: '1px solid var(--border-soft)' }}
                        aria-label={`${selectedContact.name} profile`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PersonAvatar
                            name={selectedContact.name}
                            seed={selectedContact.avatarSeed || selectedContact.id}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <p className="font-bold text-xs truncate leading-tight" style={{ color: 'var(--text-primary)' }}>
                                {selectedContact.name}
                              </p>
                              {selectedContact.isSample && (
                                <span
                                  className="shrink-0 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded"
                                  style={{
                                    background: 'rgba(180,83,9,0.14)',
                                    color: '#f58529',
                                    border: '1px dashed rgba(180,83,9,0.4)',
                                  }}
                                >
                                  Sample
                                </span>
                              )}
                              {(selectedContact.role === 'peer' || selectedContact.peerLinked) && (
                                <span className="shrink-0 text-[8px] font-bold uppercase px-1.5 py-0.5 rounded-full"
                                  style={{ background: 'rgba(0,149,246,0.18)', color: '#0095f6' }}>
                                  Both edit
                                </span>
                              )}
                            </div>
                            <p
                              className="text-[10px] font-semibold truncate leading-tight"
                              style={{
                                color:
                                  contactBal > 0 ? '#00a878' : contactBal < 0 ? '#ed4956' : 'var(--text-muted)',
                              }}
                            >
                              {contactBal === 0
                                ? 'Settled'
                                : contactBal > 0
                                  ? `Owes you ₹${contactBal.toLocaleString('en-IN')}`
                                  : `You owe ₹${Math.abs(contactBal).toLocaleString('en-IN')}`}
                            </p>
                          </div>
                        </div>
                      </button>

                      <button
                        onClick={() => setIsLedgerSearchOpen((open) => !open)}
                        className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 backdrop-blur-md"
                        style={{
                          background: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)',
                          border: '1px solid var(--border-soft)',
                          color: isLedgerSearchOpen || ledgerSearchQuery ? 'var(--primary)' : 'var(--text-muted)',
                        }}
                        aria-label="Search in chat"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                      </button>

                      {selectedContact.role !== 'peer' ? (
                        <button
                          type="button"
                          onClick={() => void handleShareChatLinkPromo()}
                          disabled={isSharingLink}
                          className="w-9 h-9 rounded-full flex items-center justify-center shrink-0 backdrop-blur-md disabled:opacity-60"
                          style={{
                            background: 'color-mix(in srgb, var(--primary) 18%, var(--bg-surface))',
                            border: '1px solid var(--border-soft)',
                            color: 'var(--primary)',
                          }}
                          aria-label="Share chat link"
                          title="Share link"
                        >
                          {isSharingLink ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Share2 className="w-4 h-4" />
                          )}
                        </button>
                      ) : null}

                      <div className="relative shrink-0">
                        <button
                          onClick={() => setIsContactMenuOpen(!isContactMenuOpen)}
                          className="w-9 h-9 rounded-full flex items-center justify-center backdrop-blur-md"
                          style={{ background: 'color-mix(in srgb, var(--bg-surface) 88%, transparent)', border: '1px solid var(--border-soft)', color: 'var(--text-muted)' }}
                          aria-label="More options"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {isLedgerSearchOpen && (
                      <div className="pointer-events-auto px-3 pb-2">
                        <div className="relative">
                          <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-muted)' }}>
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                            </svg>
                          </div>
                          <input
                            type="text"
                            autoFocus
                            placeholder="Search remarks, amount, mode…"
                            value={ledgerSearchQuery}
                            onChange={(e) => setLedgerSearchQuery(e.target.value)}
                            className="w-full pl-9 pr-9 py-2 text-xs rounded-full outline-none backdrop-blur-md"
                            style={{ background: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)', border: '1px solid var(--border-soft)', color: 'var(--text-primary)' }}
                          />
                          {ledgerSearchQuery && (
                            <button
                              type="button"
                              onClick={() => setLedgerSearchQuery('')}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full"
                              style={{ color: 'var(--text-muted)' }}
                              aria-label="Clear search"
                            >
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Full-bleed payment chat */}
                  <div
                    ref={chatScrollRef}
                    className="flex-1 overflow-y-auto scrollbar-thin px-3 pt-16 pb-36 md:px-5"
                    style={{
                      background: 'var(--bg-base)',
                      backgroundImage: 'radial-gradient(rgba(148,163,184,0.08) 1px, transparent 1px)',
                      backgroundSize: '18px 18px',
                    }}
                  >
                    {selectedContact.isSample ? (
                      <div
                        className="mb-3 rounded-xl px-3 py-2.5"
                        style={{
                          background: 'rgba(180,83,9,0.1)',
                          border: '1px dashed rgba(180,83,9,0.35)',
                        }}
                      >
                        <p className="text-[11px] font-bold" style={{ color: '#f58529' }}>
                          Sample friend — practice only
                        </p>
                        <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                          These payments are examples so you can learn the chat ledger. Not real money.
                        </p>
                      </div>
                    ) : null}
                    {filteredTransactions.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-center space-y-4">
                        <div
                          className="w-14 h-14 rounded-2xl flex items-center justify-center text-sm font-bold"
                          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', color: 'var(--text-muted)' }}
                        >
                          ₹
                        </div>
                        <div>
                          <p className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>No payments yet</p>
                          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
                            Tap Got or Gave below to add the first one
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 pb-2">
                        {chatTransactionGroups.map((group) => (
                          <div key={group.date} className="flex flex-col gap-2.5">
                            <div className="sticky top-1 z-10 flex justify-center py-1">
                              <span
                                className="px-3 py-1 rounded-full text-[10px] font-bold tracking-wide shadow-sm"
                                style={{
                                  background: 'var(--bg-surface)',
                                  color: 'var(--text-secondary)',
                                  border: '1px solid var(--border-soft)',
                                }}
                              >
                                {formatChatDateLabel(group.date)}
                              </span>
                            </div>

                            {group.items.map((tx) => {
                              const isGave = tx.type === 'gave';
                              return (
                                <div
                                  key={tx.id}
                                  className={`flex w-full ${isGave ? 'justify-end' : 'justify-start'} animate-fade-slide-up`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setDetailTx(tx)}
                                    className="max-w-[85%] rounded-2xl px-4 py-3 text-left active:opacity-90 transition-opacity"
                                    style={{
                                      background: isGave
                                        ? 'rgba(16,185,129,0.14)'
                                        : 'rgba(244,63,94,0.12)',
                                      border: `1px solid ${isGave ? 'rgba(16,185,129,0.28)' : 'rgba(244,63,94,0.28)'}`,
                                    }}
                                  >
                                    <p
                                      className="text-[11px] font-bold"
                                      style={{ color: isGave ? '#00a878' : '#ed4956' }}
                                    >
                                      {isGave ? 'You gave' : 'You got'}
                                    </p>
                                    <p
                                      className={`${compactLedgerView ? 'text-xl' : 'text-2xl'} font-bold tabular-nums mt-0.5 leading-none`}
                                      style={{ color: isGave ? '#10b981' : '#f43f5e' }}
                                    >
                                      ₹{tx.amount.toLocaleString('en-IN')}
                                    </p>
                                    {tx.remark ? (
                                      <p
                                        className="text-sm mt-2 font-medium leading-snug"
                                        style={{ color: 'var(--text-primary)' }}
                                      >
                                        {tx.remark}
                                      </p>
                                    ) : null}
                                    <p className="text-[11px] mt-2" style={{ color: 'var(--text-muted)' }}>
                                      {formatEventDate(tx.date)}
                                      {' · '}
                                      {tx.mode === 'Online Transfer' ? 'Online' : 'Cash'}
                                      {' · '}
                                      {LEDGER_CATEGORY_CONFIG[tx.category && LEDGER_CATEGORIES.includes(tx.category) ? tx.category : 'other'].label}
                                      {tx.dueDate ? ` · Due ${formatEventDate(tx.dueDate)}` : ''}
                                    </p>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Simple bottom composer */}
                  <div
                    className="absolute bottom-0 inset-x-0 z-20 px-3 pt-2"
                    style={{
                      paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
                      background: 'linear-gradient(180deg, transparent 0%, var(--bg-base) 28%)',
                    }}
                  >
                    {contactBal !== 0 ? (
                      <div className="mb-2 space-y-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenSettlement('full')}
                            className="flex-1 h-10 rounded-xl text-sm font-bold"
                            style={{
                              background: 'color-mix(in srgb, var(--emerald) 12%, var(--bg-surface))',
                              color: 'var(--emerald)',
                              border: '1px solid color-mix(in srgb, var(--emerald) 28%, transparent)',
                            }}
                          >
                            Settle ₹{Math.abs(contactBal).toLocaleString('en-IN')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenSettlement('partial')}
                            className="h-10 px-3 rounded-xl text-xs font-bold"
                            style={{
                              background: 'var(--bg-surface)',
                              color: 'var(--text-secondary)',
                              border: '1px solid var(--border-soft)',
                            }}
                          >
                            Partial
                          </button>
                        </div>
                        {contactBal < 0 ? (
                          <button
                            type="button"
                            onClick={() => handlePayViaUpi(selectedContact.id)}
                            className="w-full h-10 rounded-xl text-sm font-bold"
                            style={{
                              background: 'color-mix(in srgb, var(--primary) 12%, var(--bg-surface))',
                              color: 'var(--primary)',
                              border: '1px solid color-mix(in srgb, var(--primary) 28%, transparent)',
                            }}
                          >
                            {phoneToUpiPa(selectedContact.phone || '')
                              ? 'Pay via UPI'
                              : selectedContact.role === 'peer'
                                ? 'No mobile to pay'
                                : 'Add phone to pay'}
                          </button>
                        ) : null}
                      </div>
                    ) : null}

                    <div
                      className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl"
                      style={{
                        background: 'var(--bg-surface)',
                        border: '1px solid var(--border-soft)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenAddTx('got')}
                        className="h-12 rounded-xl text-sm font-bold active:scale-[0.98] transition-transform"
                        style={{
                          background: 'color-mix(in srgb, var(--rose) 10%, transparent)',
                          color: 'var(--rose)',
                        }}
                      >
                        Got
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenAddTx('gave')}
                        className="h-12 rounded-xl text-sm font-bold active:scale-[0.98] transition-transform"
                        style={{
                          background: 'color-mix(in srgb, var(--emerald) 10%, transparent)',
                          color: 'var(--emerald)',
                        }}
                      >
                        Gave
                      </button>
                    </div>
                  </div>

                  {/* Simplified chat menu sheet */}
                  {isContactMenuOpen && (
                    <div className="fixed inset-0 z-40 flex items-end justify-center">
                      <div
                        className="absolute inset-0"
                        style={{ background: 'rgba(10,16,14,0.45)' }}
                        onClick={() => setIsContactMenuOpen(false)}
                      />
                      <div
                        className="relative w-full max-w-md rounded-t-2xl overflow-hidden animate-slide-up"
                        style={{
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border-soft)',
                          paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
                        }}
                      >
                        <div className="flex justify-center pt-3 pb-2">
                          <div className="h-1 w-10 rounded-full" style={{ background: 'var(--border-soft)' }} />
                        </div>
                        <p className="px-5 pb-2 text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                          {selectedContact.name}
                        </p>
                        <div className="px-3 pb-2 space-y-1">
                          {contactBal < 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsContactMenuOpen(false);
                                handlePayViaUpi(selectedContact.id);
                              }}
                              className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              {phoneToUpiPa(selectedContact.phone || '')
                                ? 'Pay via UPI'
                                : 'Add phone to pay'}
                            </button>
                          ) : null}
                          {contactBal !== 0 && selectedContact.role !== 'peer' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsContactMenuOpen(false);
                                void handleWhatsAppReminder();
                              }}
                              className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              Remind on WhatsApp
                            </button>
                          ) : null}
                          {contactBal !== 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsContactMenuOpen(false);
                                void handleCopyReminder();
                              }}
                              className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              Copy reminder
                            </button>
                          ) : null}
                          {selectedContact.role !== 'peer' ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsContactMenuOpen(false);
                                  void openLedgerSharePreview('balance');
                                }}
                                className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                Share balance summary
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsContactMenuOpen(false);
                                  void openLedgerSharePreview('details');
                                }}
                                className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                Share all entries
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setIsContactMenuOpen(false);
                                  void handleCopyChatLink();
                                }}
                                className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                Copy chat link
                              </button>
                            </>
                          ) : null}
                          {selectedContact.role !== 'peer' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsContactMenuOpen(false);
                                openEditContactFor(selectedContact);
                              }}
                              className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              Edit contact
                            </button>
                          ) : null}
                          {(selectedContact.role === 'owner' || !selectedContact.role) &&
                          selectedContact.peerLinked ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsContactMenuOpen(false);
                                void handleUnlinkPeer();
                              }}
                              className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                              style={{ color: 'var(--amber)' }}
                            >
                              Unlink shared access
                            </button>
                          ) : null}
                          {selectedContact.role !== 'peer' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setIsContactMenuOpen(false);
                                void handleDeleteContact(selectedContact.id);
                              }}
                              className="w-full text-left px-3 py-3 rounded-xl text-sm font-semibold"
                              style={{ color: 'var(--rose)' }}
                            >
                              Delete contact
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  )}

                </div>
              );
            })()}

            {/* ── SHARED HUB (trips, bill split, future tools) ─ */}
            {activeTab === 'shared' && !sharedTool && (
              <SharedToolsHub
                userName={userName || 'You'}
                userAvatarSeed={userAvatarSeed || undefined}
                onOpenAccount={() => goToTab('settings')}
                onOpenTool={openSharedTool}
              />
            )}

            {activeTab === 'shared' && sharedTool === 'split' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <BillSplitViewClient
                  contacts={contacts}
                  userName={userName || 'You'}
                  onBack={backToSharedHub}
                />
              </div>
            )}

            {activeTab === 'shared' && sharedTool === 'gift' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <GiftPoolViewClient
                  contacts={contacts}
                  userName={userName || 'You'}
                  onBack={backToSharedHub}
                />
              </div>
            )}

            {activeTab === 'shared' && sharedTool === 'trips' && (
              <TripExpensesView
                contacts={contacts}
                userName={userName || 'You'}
                userAvatarSeed={userAvatarSeed || undefined}
                onOpenAccount={() => goToTab('settings')}
                onBackToHub={backToSharedHub}
                onRecordToLedger={handleRecordTripSettlement}
                onEnsureContact={handleEnsureTripContact}
                onConfirmAction={confirmAction}
                showToast={showToast}
              />
            )}

            {/* ── ACTIVITY TAB ─────────────────────────────── */}
            {appReady && (activeTab === 'activity' || activeTab === 'insights') && (
              <ActivityFeed
                contacts={contacts}
                reminders={balanceReminders}
                netBalance={stats.netBalance}
                totalCredit={stats.totalCredit}
                totalDebit={stats.totalDebit}
                showBalances={showBalances}
                userName={userName || 'You'}
                userAvatarSeed={userAvatarSeed || undefined}
                onToggleBalances={() => setShowBalances((v) => !v)}
                onOpenAccount={() => goToTab('settings')}
                onOpenContact={(id) => openContactChat(id)}
                onRemindWhatsApp={(contactId, dueLabel) => {
                  void handleWhatsAppReminder(contactId, dueLabel);
                }}
                onCopyReminder={(contactId, dueLabel) => {
                  void handleCopyReminder(contactId, dueLabel);
                }}
                onPayUpi={(contactId) => {
                  handlePayViaUpi(contactId);
                }}
                onOpenTrip={(tripId) => {
                  pushDashboardNav({ tab: 'shared', tool: 'trips', tripId, contactId: null });
                  setActiveTab('shared');
                  setSharedTool('trips');
                  setMobileView('list');
                }}
              />
            )}

            {/* ── ACCOUNT TAB ──────────────────────────────── */}
            {showBootSkeleton && activeTab === 'settings' ? <AccountPanelSkeleton /> : null}
            {appReady && activeTab === 'settings' && (
              <AccountPanel
                userName={userName}
                userEmail={userEmail}
                userPhone={userPhone}
                userId={userEmail || userPhone || userName}
                avatarSeed={userAvatarSeed || undefined}
                contactCount={ledgerSummary.contactCount}
                transactionCount={ledgerSummary.transactionCount}
                lastActivityLabel={
                  ledgerSummary.lastActivity
                    ? ledgerSummary.lastActivity.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
                    : '—'
                }
                theme={theme}
                defaultTxMode={defaultTxMode}
                showBalances={showBalances}
                compactLedgerView={compactLedgerView}
                hasContacts={contacts.length > 0}
                restoreInputRef={restoreInputRef}
                onBack={() => goToTab('ledgers')}
                onEditProfile={openEditProfile}
                onLogout={handleLogout}
                onToggleTheme={toggleTheme}
                onSetDefaultTxMode={setDefaultTxMode}
                onToggleShowBalances={() => setShowBalances((current) => !current)}
                onToggleCompactLedger={() => setCompactLedgerView((current) => !current)}
                onExportBackup={handleExportBackup}
                onExportCsv={handleExportCsv}
                onPrintPdf={handlePrintLedgerPdf}
                onRestoreClick={() => restoreInputRef.current?.click()}
                onRestoreFile={handleRestoreBackupFile}
                onCopySummary={handleCopyLedgerSummary}
                onShareApp={() => void handleShareApp()}
                onOpenSecurity={openSecurityModal}
                hasSampleData={contacts.some((c) => c.isSample)}
                onClearSample={async () => {
                  const confirmed = await confirmAction({
                    title: 'Remove sample examples?',
                    message: 'This deletes only the practice friends and sample trip. Your real data stays.',
                    confirmLabel: 'Remove samples',
                  });
                  if (confirmed) await handleClearSampleData();
                }}
                onWipeData={async () => {
                  const confirmed = await confirmAction({
                    title: 'Wipe all data?',
                    message:
                      'This permanently deletes all contacts and transactions. Download a local copy first if you may need it later.',
                    confirmLabel: 'Wipe All Data',
                    tone: 'danger',
                    extraActions: [
                      {
                        label: 'Download Excel (.csv)',
                        onClick: () => handleExportCsv(),
                      },
                      {
                        label: 'Download text (.txt)',
                        onClick: () => handleExportTxt(),
                      },
                    ],
                  });
                  if (confirmed) await handleWipeData();
                }}
              />
            )}

          </main>

          {/* Friends: thumb-reach Add friends control */}
          {appReady && activeTab === 'ledgers' && !isChatOpen && (
            <div className="pointer-events-none absolute inset-x-0 bottom-20 z-30 flex justify-end px-4 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={openAddFriends}
                className="pointer-events-auto inline-flex min-h-12 items-center gap-2.5 rounded-2xl pl-3.5 pr-4 py-2.5 text-sm font-bold active:scale-[0.97] transition-transform"
                style={{
                  background: 'linear-gradient(135deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 70%, #00376b) 100%)',
                  color: 'var(--primary-foreground)',
                  boxShadow: '0 10px 28px color-mix(in srgb, var(--primary) 38%, transparent), inset 0 1px 0 rgba(255,255,255,0.2)',
                  border: '1px solid color-mix(in srgb, var(--primary) 55%, white)',
                }}
                aria-label="Add friends"
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl"
                  style={{ background: 'rgba(255,255,255,0.16)' }}
                  aria-hidden
                >
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
                  </svg>
                </span>
                Add friends
              </button>
            </div>
          )}

          {/* App bottom nav — hidden on chat & account */}
          {!isChatOpen && activeTab !== 'settings' && (
            <nav
              className="z-40 flex h-16 shrink-0 items-stretch"
              style={{ background: 'var(--bg-glass)', backdropFilter: 'blur(20px)', borderTop: '1px solid var(--border-soft)' }}
            >
              {([
                {
                  tab: 'ledgers' as const, label: 'Friends', icon: (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={activeTab === 'ledgers' ? 2.5 : 2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                  )
                },
                {
                  tab: 'shared' as const, label: 'Shared', icon: (
                    <>
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={activeTab === 'shared' ? 2.5 : 2} d="M4 6a2 2 0 012-2h4l2 2h6a2 2 0 012 2v9a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={activeTab === 'shared' ? 2.5 : 2} d="M9 13h6M12 10v6" />
                    </>
                  )
                },
                {
                  tab: 'activity' as const, label: 'Activity', icon: (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={activeTab === 'activity' ? 2.5 : 2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                  )
                },
              ] as const).map(({ tab, label, icon }) => (
                <button key={tab} onClick={() => goToTab(tab)}
                  className="flex-1 flex flex-col items-center justify-center gap-1 py-2.5 transition-colors relative"
                  style={{ color: activeTab === tab ? 'var(--primary)' : 'var(--text-muted)' }}>
                  {activeTab === tab && (
                    <span className="absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-primary" />
                  )}
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">{icon}</svg>
                  <span className="text-[10px] font-semibold">{label}</span>
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════════
          ADD CONTACT MODAL
      ══════════════════════════════════════════════════════ */}
      {isAddContactOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.55)' }}
            onClick={() => setIsAddContactOpen(false)} />
          <div className="relative w-full max-w-md animate-slide-up rounded-t-3xl overflow-hidden"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', maxHeight: '90vh', overflowY: 'auto' }}>

            <div className="flex items-center justify-between px-5 pt-4 pb-3 shrink-0">
              <div>
                <h3 className="font-extrabold text-base" style={{ color: 'var(--text-primary)' }}>Add friends</h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>From your phone, or type one in</p>
              </div>
              <button onClick={() => setIsAddContactOpen(false)} className="p-1.5 rounded-xl" style={{ color: 'var(--text-muted)' }} aria-label="Close">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleAddContactSubmit} className="px-5 pb-5 space-y-4">
              {contactsSupported ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={isImportingContacts}
                    onClick={() => void handleImportContacts()}
                    className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl px-4 py-3.5 text-sm font-bold active:scale-[0.98] transition-transform disabled:opacity-50"
                    style={{
                      background: 'linear-gradient(135deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 70%, #00376b) 100%)',
                      color: 'var(--primary-foreground)',
                      boxShadow: '0 8px 22px color-mix(in srgb, var(--primary) 32%, transparent)',
                    }}
                  >
                    <svg className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                    {isImportingContacts ? 'Opening contacts…' : 'Add from phone'}
                  </button>
                  <p className="text-[11px] text-center" style={{ color: 'var(--text-muted)' }}>
                    Pick one friend or several — your choice
                  </p>
                </div>
              ) : (
                <p className="rounded-xl px-3 py-2.5 text-xs font-medium" style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)' }}>
                  {isMobileDevice
                    ? 'Phone import needs Chrome on Android. Add someone manually below.'
                    : 'On Android Chrome you can pick friends from your phone book. Add manually for now.'}
                </p>
              )}

              {importStatus && (
                <p
                  className="rounded-xl px-3 py-2.5 text-xs font-medium"
                  style={{
                    background:
                      importStatus.type === 'success'
                        ? 'rgba(16,185,129,0.1)'
                        : importStatus.type === 'info'
                          ? 'var(--accent)'
                          : 'rgba(237,73,86,0.1)',
                    color:
                      importStatus.type === 'success'
                        ? 'var(--emerald)'
                        : importStatus.type === 'info'
                          ? 'var(--primary)'
                          : 'var(--rose)',
                  }}
                >
                  {importStatus.message}
                </p>
              )}

              <div className="flex items-center gap-3">
                <div className="h-px flex-1" style={{ background: 'var(--border-soft)' }} />
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>or add one</span>
                <div className="h-px flex-1" style={{ background: 'var(--border-soft)' }} />
              </div>

              <AvatarPicker
                name={contactName || 'Friend'}
                value={contactAvatarSeed}
                onChange={setContactAvatarSeed}
                columns={4}
                size="sm"
                label="Avatar"
              />

              <div className="space-y-1.5">
                <label className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Name</label>
                <input type="text" required value={contactName} onChange={e => setContactName(e.target.value)}
                  className="input-field" placeholder="e.g. Aarav Sharma" />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Phone</label>
                <input type="tel" required value={contactPhone} onChange={e => setContactPhone(e.target.value)}
                  className="input-field" placeholder="+91 98765 43210" />
              </div>

              <div className="space-y-2">
                {!showAddEmail ? (
                  <button
                    type="button"
                    onClick={() => setShowAddEmail(true)}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px dashed var(--border-soft)' }}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg text-xs" style={{ background: 'var(--accent)', color: 'var(--primary)' }} aria-hidden>+</span>
                    Add email
                    <span className="ml-auto text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>optional</span>
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Email</label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddEmail(false);
                          setContactEmail('');
                        }}
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Remove
                      </button>
                    </div>
                    <input type="email" value={contactEmail} onChange={e => setContactEmail(e.target.value)}
                      className="input-field" placeholder="friend@email.com" autoFocus />
                  </div>
                )}

                {!showAddOpeningBalance ? (
                  <button
                    type="button"
                    onClick={() => setShowAddOpeningBalance(true)}
                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-colors"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px dashed var(--border-soft)' }}
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg text-xs" style={{ background: 'var(--accent)', color: 'var(--primary)' }} aria-hidden>+</span>
                    Add opening balance
                    <span className="ml-auto text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>optional</span>
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>Opening balance</label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddOpeningBalance(false);
                          setContactInitialBalance('');
                          setContactInitialType('credit');
                        }}
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="flex flex-col gap-2">
                      <div className="flex rounded-xl overflow-hidden" style={{ border: '1px solid var(--border-soft)' }}>
                        {(['credit', 'debit'] as const).map(t => (
                          <button key={t} type="button" onClick={() => setContactInitialType(t)}
                            className="flex-1 px-3 py-2 text-xs font-bold transition-all"
                            style={{
                              background: contactInitialType === t ? (t === 'credit' ? 'rgba(16,185,129,0.2)' : 'rgba(244,63,94,0.2)') : 'var(--bg-raised)',
                              color: contactInitialType === t ? (t === 'credit' ? '#1ec28f' : '#f56073') : 'var(--text-muted)',
                            }}>
                            {t === 'credit' ? 'They owe you' : 'You owe them'}
                          </button>
                        ))}
                      </div>
                      <input type="number" min="0" step="0.01" value={contactInitialBalance}
                        onChange={e => setContactInitialBalance(e.target.value)}
                        className="input-field" placeholder="₹ 0" autoFocus />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-3 pt-1">
                <button type="button" onClick={() => setIsAddContactOpen(false)}
                  className="flex-1 py-2.5 rounded-xl font-bold text-sm"
                  style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px solid var(--border-soft)' }}>
                  Cancel
                </button>
                <button type="submit" disabled={isSavingContact} className="btn-primary flex-1 disabled:opacity-60">
                  {isSavingContact ? (
                    <span className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving…
                    </span>
                  ) : (
                    'Save friend'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════
          ADD / EDIT TRANSACTION MODAL
      ══════════════════════════════════════════════════════ */}
      {isAddTransactionOpen && (() => {
        const isGot = txType === 'got';
        const accent = isGot ? '#f43f5e' : '#10b981';
        const accentSoft = isGot ? '#ed4956' : '#00a878';
        const sheetBg = 'var(--bg-surface)';

        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center">
            <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.45)' }}
              onClick={() => setIsAddTransactionOpen(false)} />
            <div className="relative w-full max-w-md animate-slide-up rounded-t-[20px] overflow-hidden"
              style={{ background: sheetBg, border: '1px solid var(--border-soft)', maxHeight: '92vh', overflowY: 'auto' }}>

              {/* Handle + header */}
              <div className="relative px-5 pt-3 pb-2" style={{ borderTop: `3px solid ${accent}` }}>
                <div className="mx-auto mb-4 h-1 w-10 rounded-full" style={{ background: 'var(--border-bright)' }} />
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em]" style={{ color: accentSoft }}>
                      {editingTransaction ? 'Edit entry' : 'New entry'}
                    </p>
                    <h3 className="mt-1 text-xl font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>
                      {editingTransaction ? 'Edit Transaction' : isGot ? 'You got money' : 'You gave money'}
                    </h3>
                    <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {isGot ? 'Someone paid you or you borrowed' : 'You lent or paid for someone'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAddTransactionOpen(false)}
                    className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)', border: '1px solid var(--border-soft)' }}
                    aria-label="Close"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              </div>

              <form onSubmit={handleTransactionSubmit} className="relative px-5 pb-6 pt-2 space-y-5">
                {/* Type toggle */}
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { val: 'got' as const, label: 'Got', hint: 'Received', arrow: '↓', color: '#ed4956', grad: 'linear-gradient(135deg, #ed4956, #c13584)' },
                    { val: 'gave' as const, label: 'Gave', hint: 'Paid out', arrow: '↑', color: '#00a878', grad: 'linear-gradient(135deg, #00a878, #007a58)' },
                  ] as const).map(({ val, label, hint, arrow, color, grad }) => {
                    const active = txType === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setTxType(val)}
                        className="flex items-center gap-3 p-3 rounded-2xl text-left transition-all active:scale-[0.98]"
                        style={{
                          background: active
                            ? `color-mix(in srgb, ${color} 16%, var(--bg-raised))`
                            : 'var(--bg-raised)',
                          border: `1px solid ${active ? `${color}55` : 'var(--border-soft)'}`,
                          boxShadow: active ? `0 8px 24px ${color}22` : 'none',
                        }}
                      >
                        <span
                          className="w-10 h-10 rounded-full flex items-center justify-center text-white text-lg font-bold"
                          style={{
                            background: active ? grad : 'var(--bg-overlay)',
                            color: active ? 'white' : 'var(--text-muted)',
                            opacity: active ? 1 : 0.7,
                          }}
                        >
                          {arrow}
                        </span>
                        <span>
                          <span className="block text-sm font-bold" style={{ color: active ? color : 'var(--text-primary)' }}>{label}</span>
                          <span className="block text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>{hint}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Amount hero */}
                <div
                  className="rounded-3xl px-4 py-5 text-center"
                  style={{
                    background: isGot ? 'rgba(244,63,94,0.08)' : 'rgba(16,185,129,0.08)',
                    border: `1px solid ${isGot ? 'rgba(244,63,94,0.2)' : 'rgba(16,185,129,0.2)'}`,
                  }}
                >
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] mb-2" style={{ color: accentSoft }}>Amount</p>
                  <div className="relative inline-flex items-center justify-center gap-1.5 w-full">
                    <span className="text-3xl font-bold" style={{ color: accentSoft }}>₹</span>
                    <input
                      type="number"
                      required
                      min="0.01"
                      step="0.01"
                      autoFocus
                      value={txAmount}
                      onChange={e => setTxAmount(e.target.value)}
                      className="w-full max-w-[220px] bg-transparent text-center text-4xl font-bold outline-none tabular-nums"
                      style={{ color: 'var(--text-primary)' }}
                      placeholder="0"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>For what?</label>
                  <input type="text" required value={txRemark} onChange={e => setTxRemark(e.target.value)}
                    className="input-field rounded-2xl" placeholder="e.g. Dinner, cab share, rent…" />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Category</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {LEDGER_CATEGORIES.map((cat) => {
                      const cfg = LEDGER_CATEGORY_CONFIG[cat];
                      const selected = txCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setTxCategory(cat)}
                          className="rounded-xl px-2 py-2 text-[11px] font-bold transition-all"
                          style={{
                            background: selected
                              ? `color-mix(in srgb, ${cfg.tone} 18%, var(--bg-raised))`
                              : 'var(--bg-raised)',
                            color: selected ? cfg.tone : 'var(--text-muted)',
                            border: `1px solid ${selected ? `${cfg.tone}55` : 'var(--border-soft)'}`,
                          }}
                        >
                          {cfg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Date</label>
                    <input type="date" required value={txDate} onChange={e => setTxDate(e.target.value)}
                      className="input-field rounded-2xl" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Mode</label>
                    <div className="grid grid-cols-2 gap-1.5 h-[42px]">
                      {([
                        { mode: 'Cash' as const, label: 'Cash' },
                        { mode: 'Online Transfer' as const, label: 'Online' },
                      ]).map(({ mode, label }) => {
                        const selected = txMode === mode;
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setTxMode(mode)}
                            title={mode}
                            className="rounded-xl text-xs font-semibold transition-all"
                            style={{
                              background: selected
                                ? `color-mix(in srgb, ${accent} 18%, var(--bg-raised))`
                                : 'var(--bg-raised)',
                              color: selected ? accentSoft : 'var(--text-muted)',
                              border: `1px solid ${selected ? `${accent}44` : 'var(--border-soft)'}`,
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                      Due date <span style={{ opacity: 0.55 }}>(Optional)</span>
                    </label>
                    {txDueDate && (
                      <button
                        type="button"
                        onClick={() => setTxDueDate('')}
                        className="text-[10px] font-bold"
                        style={{ color: '#f56073' }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    value={txDueDate}
                    onChange={(e) => setTxDueDate(e.target.value)}
                    className="input-field rounded-2xl"
                  />
                  <p className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    Shows up under Activity → Due so you can remind them in one tap.
                  </p>
                </div>

                <div className="flex gap-3 pt-1">
                  <button type="button" onClick={() => setIsAddTransactionOpen(false)}
                    className="flex-1 py-3.5 rounded-2xl font-bold text-sm"
                    style={{ background: 'var(--bg-raised)', color: 'var(--text-secondary)', border: '1px solid var(--border-soft)' }}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingTx}
                    className="flex-[1.4] py-3.5 rounded-2xl font-bold text-sm text-white active:scale-[0.98] transition-transform disabled:opacity-60 inline-flex items-center justify-center gap-2"
                    style={{
                      background: isGot ? 'var(--rose)' : 'var(--emerald)',
                    }}
                  >
                    {isSavingTx ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    {isSavingTx
                      ? 'Saving…'
                      : editingTransaction
                        ? 'Save changes'
                        : isGot
                          ? 'Record Got'
                          : 'Record Gave'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ── EDIT CONTACT MODAL ───────────────────────── */}
      {isEditContactOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }} onClick={() => setIsEditContactOpen(false)} />
          <div className="relative w-full max-w-md animate-slide-up rounded-t-3xl overflow-hidden flex flex-col max-h-[90vh]"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)' }}>

            <div className="px-5 py-4 shrink-0 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <h3 className="font-bold text-lg" style={{ color: 'var(--text-primary)' }}>Edit Contact</h3>
              <button onClick={() => setIsEditContactOpen(false)} className="w-8 h-8 rounded-full flex items-center justify-center transition-colors"
                style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}
                onMouseEnter={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-primary)'}
                onMouseLeave={e => (e.currentTarget as HTMLElement).style.color = 'var(--text-muted)'}>
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-5 overflow-y-auto scrollbar-thin">
              <form
                id="edit-contact-form"
                method="post"
                action="#"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleEditContactSubmit(e);
                }}
                className="space-y-4"
              >
                {selectedContact?.avatarLocked ? (
                  <div className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)' }}>
                    <PersonAvatar
                      name={contactName || selectedContact.name}
                      seed={selectedContact.avatarSeed || selectedContact.id}
                      size="md"
                    />
                    <p className="text-xs leading-snug" style={{ color: 'var(--text-muted)' }}>
                      This friend is on Udharwale — their account avatar is shown. You can&apos;t change it for them.
                    </p>
                  </div>
                ) : (
                  <AvatarPicker
                    name={contactName || 'Friend'}
                    value={contactAvatarSeed}
                    onChange={setContactAvatarSeed}
                    columns={4}
                    size="sm"
                    label="Avatar"
                    hint="Local look for this friend — only on your ledger."
                  />
                )}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Name <span className="text-rose-500">*</span></label>
                  <input type="text" required value={contactName} onChange={e => setContactName(e.target.value)}
                    className="input-field w-full" placeholder="e.g. Rahul Sharma" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Phone <span className="text-rose-500">*</span></label>
                  <input type="tel" required value={contactPhone} onChange={e => setContactPhone(e.target.value)}
                    className="input-field w-full" placeholder="e.g. +91 98765 43210" />
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Used for WhatsApp reminders and Pay via UPI.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Email <span style={{ opacity: 0.5 }}>(Optional)</span></label>
                  <input type="email" value={contactEmail} onChange={e => setContactEmail(e.target.value)}
                    className="input-field w-full" placeholder="e.g. rahul@example.com" />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                    Balance due date <span style={{ opacity: 0.5 }}>(Optional)</span>
                  </label>
                  <input
                    type="date"
                    value={contactDueDate}
                    onChange={(e) => setContactDueDate(e.target.value)}
                    className="input-field w-full"
                  />
                  <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Surfaces under Activity → Due while this contact still has an open balance.
                  </p>
                  {contactDueDate && (
                    <button
                      type="button"
                      onClick={() => setContactDueDate('')}
                      className="text-[11px] font-bold"
                      style={{ color: '#f56073' }}
                    >
                      Clear due date
                    </button>
                  )}
                </div>
              </form>
            </div>

            <div className="p-5 shrink-0" style={{ background: 'var(--bg-raised)', borderTop: '1px solid var(--border-soft)' }}>
              <button
                type="button"
                className="btn-primary w-full disabled:opacity-60"
                disabled={isSavingContact}
                onClick={() => void handleEditContactSubmit()}
              >
                {isSavingContact ? (
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving…
                  </span>
                ) : (
                  'Save Changes'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT PROFILE SHEET ───────────────────────── */}
      {isEditProfileOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
            onClick={() => !isSavingProfile && setIsEditProfileOpen(false)} />
          <div className="relative w-full max-w-md animate-slide-up rounded-t-3xl overflow-hidden"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}>
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--primary)' }}>Profile</p>
                <h3 className="font-extrabold text-base mt-0.5" style={{ color: 'var(--text-primary)' }}>Edit account</h3>
              </div>
              <button type="button" disabled={isSavingProfile} onClick={() => setIsEditProfileOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} aria-label="Close">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <form onSubmit={handleSaveProfile} className="p-5 space-y-4">
              <div className="flex justify-center">
                <PersonAvatar
                  name={profileName || userName || 'You'}
                  seed={profileAvatarSeed}
                  size="xl"
                />
              </div>
              <AvatarPicker
                name={profileName || userName || 'You'}
                value={profileAvatarSeed}
                onChange={setProfileAvatarSeed}
                columns={4}
                size="sm"
                label="Your avatar"
                hint="Friends who link with you will see this look."
              />
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Display name</label>
                <input type="text" required value={profileName} onChange={(e) => setProfileName(e.target.value)}
                  className="input-field rounded-2xl" placeholder="Your name" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Phone</label>
                <input type="tel" required value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)}
                  className="input-field rounded-2xl" placeholder="9876543210" />
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Used to find shared chats — and shared in reminders so friends can pay you on UPI.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Email</label>
                <input type="email" disabled value={userEmail}
                  className="input-field rounded-2xl opacity-70" />
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Email can’t be changed here.</p>
              </div>
              <button type="submit" disabled={isSavingProfile} className="btn-primary w-full py-3.5 rounded-2xl">
                {isSavingProfile ? 'Saving…' : 'Save profile'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── TRANSACTION HISTORY SHEET ─────────────────── */}
      {historyTx && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <div className="absolute inset-0" style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}
            onClick={() => setHistoryTx(null)} />
          <div className="relative w-full max-w-md animate-slide-up rounded-t-3xl overflow-hidden"
            style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)', maxHeight: '80vh' }}>
            <div className="flex items-center justify-between px-5 py-4" style={{ borderBottom: '1px solid var(--border-soft)' }}>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--primary)' }}>Change log</p>
                <h3 className="font-extrabold text-base mt-0.5" style={{ color: 'var(--text-primary)' }}>
                  ₹{historyTx.amount.toLocaleString('en-IN')} · {historyTx.remark}
                </h3>
              </div>
              <button type="button" onClick={() => setHistoryTx(null)} className="w-9 h-9 rounded-full flex items-center justify-center"
                style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }} aria-label="Close history">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3" style={{ maxHeight: '55vh' }}>
              {historyTx.deletedAt && (
                <div className="rounded-2xl p-3 text-xs" style={{ background: 'rgba(237,73,86,0.1)', border: '1px solid rgba(237,73,86,0.25)', color: '#f56073' }}>
                  Soft-deleted {new Date(historyTx.deletedAt).toLocaleString('en-IN')}
                  <button type="button" onClick={() => handleRestoreTransaction(historyTx.id)}
                    className="mt-2 w-full py-2 rounded-xl font-bold text-xs text-white"
                    style={{ background: 'linear-gradient(135deg,#00a878,#007a58)' }}>
                    Restore entry
                  </button>
                </div>
              )}
              {(historyTx.history && historyTx.history.length > 0) ? (
                [...historyTx.history].reverse().map((entry, idx) => (
                  <div key={`${entry.at}-${idx}`} className="rounded-2xl p-3" style={{ background: 'var(--bg-raised)', border: '1px solid var(--border-soft)' }}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wide" style={{ color: 'var(--primary)' }}>
                        {entry.action}
                      </span>
                      <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                        {new Date(entry.at).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <p className="text-[11px] mt-1" style={{ color: 'var(--text-secondary)' }}>
                      By user · {entry.byUserId?.slice(-6) || 'unknown'}
                    </p>
                    {entry.after && typeof entry.after === 'object' && (
                      <p className="text-[11px] mt-1.5 font-medium" style={{ color: 'var(--text-primary)' }}>
                        {(entry.after as any).type ? `${(entry.after as any).type} · ` : ''}
                        {(entry.after as any).amount != null ? `₹${Number((entry.after as any).amount).toLocaleString('en-IN')}` : ''}
                        {(entry.after as any).remark ? ` · ${(entry.after as any).remark}` : ''}
                      </p>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-center py-6" style={{ color: 'var(--text-muted)' }}>
                  No change history on this entry yet.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
