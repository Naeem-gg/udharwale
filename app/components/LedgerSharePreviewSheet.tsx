'use client';

import { Copy, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export type LedgerSharePreviewKind = 'balance' | 'details';

type Props = {
  open: boolean;
  kind: LedgerSharePreviewKind;
  contactName: string;
  text: string;
  busy?: boolean;
  onClose: () => void;
  onShare: () => Promise<void> | void;
  onCopy: () => Promise<void> | void;
};

export default function LedgerSharePreviewSheet({
  open,
  kind,
  contactName,
  text,
  busy = false,
  onClose,
  onShare,
  onCopy,
}: Props) {
  const [action, setAction] = useState<'share' | 'copy' | null>(null);

  useEffect(() => {
    if (!open) setAction(null);
  }, [open]);

  if (!open) return null;

  const title = kind === 'balance' ? 'Balance summary' : 'All entries';
  const subtitle =
    kind === 'balance'
      ? `Preview before sending to ${contactName}`
      : `Preview the full record for ${contactName}`;

  const run = async (key: 'share' | 'copy', fn: () => Promise<void> | void) => {
    setAction(key);
    try {
      await fn();
    } finally {
      setAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0"
        style={{ background: 'rgba(10,16,14,0.48)', backdropFilter: 'blur(6px)' }}
        onClick={busy || action ? undefined : onClose}
      />

      <div
        className="relative w-full max-w-md overflow-hidden flex flex-col animate-slide-up"
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-soft)',
          borderRadius: '24px 24px 0 0',
          maxHeight: '88vh',
          boxShadow: '0 -12px 40px rgba(20,32,28,0.12)',
        }}
      >
        <div className="shrink-0 px-5 pt-4 pb-3" style={{ borderBottom: '1px solid var(--border-soft)' }}>
          <div
            className="mx-auto mb-3 h-1 w-10 rounded-full sm:hidden"
            style={{ background: 'var(--border-soft)' }}
          />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p
                className="text-[10px] font-bold uppercase tracking-[0.14em]"
                style={{ color: 'var(--primary)' }}
              >
                Preview
              </p>
              <h3
                className="text-lg font-extrabold leading-tight mt-0.5"
                style={{ color: 'var(--text-primary)' }}
              >
                {title}
              </h3>
              <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
                {subtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={!!action || busy}
              className="h-9 w-9 rounded-xl inline-flex items-center justify-center shrink-0 disabled:opacity-50"
              style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
          {busy ? (
            <p className="text-sm py-8 text-center" style={{ color: 'var(--text-muted)' }}>
              Preparing message…
            </p>
          ) : (
            <pre
              className="whitespace-pre-wrap break-words rounded-2xl px-4 py-4 text-[13px] leading-[1.65] font-sans"
              style={{
                background: 'var(--bg-raised)',
                border: '1px solid var(--border-soft)',
                color: 'var(--text-primary)',
                letterSpacing: '0.01em',
              }}
            >
              {text}
            </pre>
          )}
        </div>

        <div
          className="shrink-0 px-5 pt-2 flex gap-2.5"
          style={{
            borderTop: '1px solid var(--border-soft)',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          }}
        >
          <button
            type="button"
            disabled={busy || !!action || !text}
            onClick={() => run('copy', onCopy)}
            className="flex-1 h-12 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50"
            style={{
              background: 'var(--bg-raised)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-soft)',
            }}
          >
            <Copy className="w-4 h-4" />
            {action === 'copy' ? 'Copying…' : 'Copy'}
          </button>
          <button
            type="button"
            disabled={busy || !!action || !text}
            onClick={() => run('share', onShare)}
            className="flex-[1.35] h-12 rounded-2xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 disabled:opacity-50"
            style={{
              background:
                'linear-gradient(135deg, var(--primary) 0%, color-mix(in srgb, var(--primary) 72%, #00376b) 100%)',
              boxShadow: '0 8px 20px color-mix(in srgb, var(--primary) 28%, transparent)',
            }}
          >
            <Share2 className="w-4 h-4" />
            {action === 'share' ? 'Opening…' : 'Share'}
          </button>
        </div>
      </div>
    </div>
  );
}
