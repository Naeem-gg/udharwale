'use client';

import {
  ArrowLeft,
  History,
  Pencil,
  Share2,
  Trash2,
} from 'lucide-react';
import type { Contact, Transaction } from './types';
import TransactionReceiptCard from './TransactionReceiptCard';

type Props = {
  transaction: Transaction;
  contact: Contact;
  userName: string;
  onClose: () => void;
  onShare: () => void;
  onEdit: () => void;
  onHistory: () => void;
  onDelete: () => void;
};

export default function TransactionDetailPanel({
  transaction,
  contact,
  userName,
  onClose,
  onShare,
  onEdit,
  onHistory,
  onDelete,
}: Props) {
  const actions = [
    { key: 'share', label: 'Share', icon: Share2, color: 'var(--primary)', onClick: onShare },
    { key: 'edit', label: 'Edit', icon: Pencil, color: 'var(--text-secondary)', onClick: onEdit },
    { key: 'history', label: 'History', icon: History, color: 'var(--text-muted)', onClick: onHistory },
    { key: 'delete', label: 'Delete', icon: Trash2, color: 'var(--rose)', onClick: onDelete },
  ] as const;

  return (
    <div
      className="absolute inset-0 z-[60] flex flex-col animate-fade-slide-up"
      style={{ background: 'var(--bg-surface)', color: 'var(--text-primary)' }}
      role="dialog"
      aria-label="Transaction details"
    >
      <div
        className="shrink-0 flex items-center gap-3 px-4 pt-4 pb-3"
        style={{
          background: 'var(--bg-surface)',
          borderBottom: '1px solid var(--border-soft)',
        }}
      >
        <button
          type="button"
          onClick={onClose}
          className="h-11 w-11 rounded-full inline-flex items-center justify-center shrink-0"
          style={{
            background: 'var(--bg-raised)',
            border: '1px solid var(--border-soft)',
            color: 'var(--text-primary)',
          }}
          aria-label="Back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <p className="text-base font-bold truncate" style={{ color: 'var(--text-primary)' }}>
          Payment details
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin">
        <TransactionReceiptCard
          transaction={transaction}
          contactName={contact.name}
          userName={userName}
          width="100%"
          variant="page"
        />
      </div>

      <div
        className="shrink-0 grid grid-cols-4 gap-2 px-4 pt-3"
        style={{
          borderTop: '1px solid var(--border-soft)',
          background: 'var(--bg-surface)',
          paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom))',
        }}
      >
        {actions.map(({ key, label, icon: Icon, color, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl active:opacity-80"
          >
            <span
              className="h-11 w-11 rounded-full inline-flex items-center justify-center"
              style={{
                background: key === 'delete' ? 'rgba(237,73,86,0.1)' : 'var(--bg-raised)',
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
  );
}
