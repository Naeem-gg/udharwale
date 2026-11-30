'use client';

import { forwardRef, type CSSProperties } from 'react';
import { SITE_CREATOR, SITE_HANDLE, SITE_ICON, SITE_NAME } from '@/lib/seo';
import {
  LEDGER_CATEGORIES,
  LEDGER_CATEGORY_CONFIG,
  type Transaction,
} from './types';

export function formatReceiptLongDate(dateStr: string) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function receiptShortRef(id: string) {
  const clean = id.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `UW${clean.slice(-8) || Date.now().toString(36).toUpperCase()}`;
}

export function receiptModeLabel(mode: string) {
  return mode === 'Online Transfer' ? 'Online / UPI' : 'Cash';
}

const RECEIPT_THEME_VARS = [
  '--bg-surface',
  '--bg-raised',
  '--bg-base',
  '--text-primary',
  '--text-muted',
  '--text-secondary',
  '--border-soft',
  '--primary',
  '--primary-foreground',
  '--violet-glow',
  '--shadow-elevated',
] as const;

/** Resolved paper color for PNG capture (follows current theme). */
export function getReceiptPaperColor() {
  if (typeof document === 'undefined') return '#ffffff';
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue('--bg-surface')
    .trim();
  return value || '#ffffff';
}

/** Copy theme tokens onto the node so html-to-image keeps light/dark colors. */
export function inlineReceiptThemeVars(el: HTMLElement) {
  const rootStyles = getComputedStyle(document.documentElement);
  for (const name of RECEIPT_THEME_VARS) {
    const value = rootStyles.getPropertyValue(name).trim();
    if (value) el.style.setProperty(name, value);
  }
}

type Props = {
  transaction: Transaction;
  contactName: string;
  userName: string;
  /** Fixed width for PNG capture; omit for fluid detail layout */
  width?: number | string;
  /** `card` = compact share preview; `page` = full-width in-app detail (natural height) */
  variant?: 'card' | 'page';
  className?: string;
  style?: CSSProperties;
};

const TransactionReceiptCard = forwardRef<HTMLDivElement, Props>(
  function TransactionReceiptCard(
    {
      transaction,
      contactName,
      userName,
      width = '100%',
      variant = 'card',
      className,
      style,
    },
    ref
  ) {
    const isPage = variant === 'page';
    const isGave = transaction.type === 'gave';
    const amountLabel = `₹${transaction.amount.toLocaleString('en-IN')}`;
    const mode = receiptModeLabel(transaction.mode);
    const category =
      LEDGER_CATEGORY_CONFIG[
        transaction.category && LEDGER_CATEGORIES.includes(transaction.category)
          ? transaction.category
          : 'other'
      ].label;
    const refId = receiptShortRef(transaction.id);
    const fromName = isGave ? userName || 'You' : contactName;
    const toName = isGave ? contactName : userName || 'You';
    const statusLabel = isGave ? 'You gave' : 'You got';

    const metaBits = [
      { label: 'Date', value: formatReceiptLongDate(transaction.date) },
      { label: 'Mode', value: mode },
      { label: 'Category', value: category },
      { label: 'Ref', value: refId },
    ];

    const padX = isPage ? 24 : 22;

    return (
      <div
        ref={ref}
        className={className}
        style={{
          width,
          background: 'var(--bg-surface)',
          borderRadius: isPage ? 0 : 22,
          overflow: 'hidden',
          fontFamily: 'Manrope, ui-sans-serif, system-ui, sans-serif',
          color: 'var(--text-primary)',
          border: isPage ? 'none' : '1px solid var(--border-soft)',
          boxShadow: isPage ? 'none' : 'var(--shadow-elevated)',
          ...style,
        }}
      >
        <div
          style={{
            background: 'var(--primary)',
            padding: isPage ? '28px 24px 24px' : '18px 20px 16px',
            color: 'var(--primary-foreground)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: isPage ? 14 : 10,
                minWidth: 0,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={SITE_ICON}
                alt=""
                width={isPage ? 44 : 36}
                height={isPage ? 44 : 36}
                style={{
                  width: isPage ? 44 : 36,
                  height: isPage ? 44 : 36,
                  borderRadius: isPage ? 12 : 10,
                  display: 'block',
                  flexShrink: 0,
                  boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
                }}
              />
              <div style={{ minWidth: 0 }}>
                <p
                  style={{
                    margin: 0,
                    fontSize: isPage ? 16 : 13,
                    fontWeight: 800,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {SITE_NAME}
                </p>
                <p
                  style={{
                    margin: isPage ? '4px 0 0' : '2px 0 0',
                    fontSize: isPage ? 11 : 10,
                    fontWeight: 600,
                    opacity: 0.85,
                  }}
                >
                  by {SITE_CREATOR} · {SITE_HANDLE}
                </p>
              </div>
            </div>
            <span
              style={{
                fontSize: 10,
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                padding: isPage ? '8px 12px' : '6px 10px',
                borderRadius: 999,
                background: 'rgba(255,255,255,0.2)',
                whiteSpace: 'nowrap',
              }}
            >
              {statusLabel}
            </span>
          </div>
        </div>

        <div
          style={{
            padding: isPage ? '28px 24px 16px' : '22px 22px 8px',
            textAlign: 'center',
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'var(--text-muted)',
            }}
          >
            Amount
          </p>
          <p
            style={{
              margin: isPage ? '12px 0 0' : '8px 0 0',
              fontSize: isPage ? 44 : 42,
              fontWeight: 800,
              letterSpacing: '-0.04em',
              lineHeight: 1,
              color: 'var(--primary)',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {amountLabel}
          </p>
          {transaction.remark?.trim() ? (
            <p
              style={{
                margin: '14px auto 0',
                maxWidth: 300,
                fontSize: 14,
                fontWeight: 600,
                lineHeight: 1.45,
                color: 'var(--text-primary)',
                wordBreak: 'break-word',
              }}
            >
              <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>remark: </span>
              {transaction.remark.trim()}
            </p>
          ) : null}
        </div>

        <div style={{ padding: isPage ? `8px ${padX}px 8px` : '16px 22px 6px' }}>
          <div
            style={{
              borderRadius: 16,
              background: 'var(--violet-glow)',
              padding: isPage ? '16px 18px' : '14px 16px',
              display: 'grid',
              gap: isPage ? 14 : 10,
            }}
          >
            <div>
              <p
                style={{
                  margin: 0,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                }}
              >
                From
              </p>
              <p
                style={{
                  margin: '6px 0 0',
                  fontSize: isPage ? 16 : 15,
                  fontWeight: 800,
                  lineHeight: 1.35,
                  wordBreak: 'break-word',
                  color: 'var(--text-primary)',
                }}
              >
                {fromName}
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 999,
                  background: 'var(--primary)',
                  color: 'var(--primary-foreground)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 14,
                  fontWeight: 800,
                  lineHeight: 1,
                }}
              >
                ↓
              </div>
            </div>
            <div>
              <p
                style={{
                  margin: 0,
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: 'var(--text-muted)',
                }}
              >
                To
              </p>
              <p
                style={{
                  margin: '6px 0 0',
                  fontSize: isPage ? 16 : 15,
                  fontWeight: 800,
                  lineHeight: 1.35,
                  wordBreak: 'break-word',
                  color: 'var(--text-primary)',
                }}
              >
                {toName}
              </p>
            </div>
          </div>
        </div>

        <div style={{ padding: isPage ? `20px ${padX}px 28px` : '14px 22px 20px' }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: isPage ? 12 : 10,
            }}
          >
            {metaBits.map((row) => (
              <div
                key={row.label}
                style={{
                  borderRadius: 12,
                  border: '1px solid var(--border-soft)',
                  padding: isPage ? '12px 14px' : '10px 12px',
                  background: 'var(--bg-raised)',
                }}
              >
                <p
                  style={{
                    margin: 0,
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                  }}
                >
                  {row.label}
                </p>
                <p
                  style={{
                    margin: '6px 0 0',
                    fontSize: isPage ? 13 : 12,
                    fontWeight: 700,
                    lineHeight: 1.35,
                    wordBreak: 'break-word',
                    color: 'var(--text-primary)',
                  }}
                >
                  {row.value}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }
);

export default TransactionReceiptCard;
