'use client';

import React, { useRef, useState } from 'react';
import { Check, Copy, Download, Loader2, Share2, X } from 'lucide-react';
import { toPng } from 'html-to-image';
import { SITE_ICON } from '@/lib/seo';
import { Transaction } from './types';
import TransactionReceiptCard, {
  getReceiptPaperColor,
  inlineReceiptThemeVars,
  receiptShortRef,
} from './TransactionReceiptCard';

export type TransactionSharePayload = {
  transaction: Transaction;
  contactName: string;
  userName: string;
  chatLink?: string | null;
  contactPhone?: string | null;
};

type Props = {
  open: boolean;
  data: TransactionSharePayload | null;
  onClose: () => void;
  showToast?: (message: string, type: 'success' | 'error' | 'info') => void;
};

function modePhrase(mode: string) {
  return mode === 'Online Transfer' ? 'on UPI' : 'in cash';
}

/** Informal WhatsApp caption — pronouns only, always includes chat link when present. */
export function buildTransactionShareMessage({
  transaction,
  chatLink,
}: TransactionSharePayload) {
  const amount = `₹${transaction.amount.toLocaleString('en-IN')}`;
  const via = modePhrase(transaction.mode);
  const remarks = transaction.remark?.trim();
  const isGave = transaction.type === 'gave';

  let text = isGave
    ? `Hey! I paid you ${amount} ${via} and logged it in Udharwale`
    : `Hey! I got ${amount} from you ${via} and logged it in Udharwale`;

  text += '.';
  if (remarks) text += ` remark: ${remarks}`;

  if (chatLink) {
    text += `\n\nClick the link to see our chat:\n${chatLink}`;
  }

  return text;
}

export default function TransactionShareSheet({
  open,
  data,
  onClose,
  showToast = () => {},
}: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'share' | 'download' | 'copy' | null>(null);
  const [copied, setCopied] = useState(false);

  if (!open || !data) return null;

  const { transaction, contactName, userName } = data;
  const ref = receiptShortRef(transaction.id);
  const caption = buildTransactionShareMessage(data);

  const ensureLogoLoaded = () =>
    new Promise<void>((resolve) => {
      const img = new window.Image();
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = SITE_ICON;
    });

  const capturePng = async () => {
    if (!cardRef.current) throw new Error('Card not ready');
    await ensureLogoLoaded();
    inlineReceiptThemeVars(cardRef.current);
    return toPng(cardRef.current, {
      cacheBust: true,
      pixelRatio: 2,
      backgroundColor: getReceiptPaperColor(),
    });
  };

  const dataUrlToFile = async (dataUrl: string, filename: string) => {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename, { type: 'image/png' });
  };

  const handleCopyMessage = async () => {
    setBusy('copy');
    try {
      await navigator.clipboard.writeText(caption);
      setCopied(true);
      showToast('Caption copied', 'success');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast('Could not copy', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleDownload = async () => {
    setBusy('download');
    try {
      const dataUrl = await capturePng();
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `udharwale-${ref.toLowerCase()}.png`;
      a.click();
      showToast('Receipt saved', 'success');
    } catch (err) {
      console.error(err);
      showToast('Could not create image', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async () => {
    setBusy('share');
    try {
      const dataUrl = await capturePng();
      const file = await dataUrlToFile(dataUrl, `udharwale-${ref.toLowerCase()}.png`);

      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: caption, title: 'Udharwale receipt' });
      } else if (navigator.share) {
        await navigator.share({ text: caption, title: 'Udharwale receipt' });
      } else {
        await navigator.clipboard.writeText(caption);
        showToast('Caption copied (share not available)', 'info');
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      console.error(err);
      showToast('Could not share', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center">
      <div
        className="absolute inset-0"
        style={{ background: 'rgba(10,16,14,0.5)', backdropFilter: 'blur(6px)' }}
        onClick={onClose}
      />

      <div
        className="relative w-full max-w-md max-h-[92dvh] flex flex-col rounded-t-[20px] sm:rounded-[20px] overflow-hidden animate-slide-up"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
      >
        <div
          className="shrink-0 flex items-center justify-between gap-3 px-4 pt-4 pb-3"
          style={{ borderBottom: '1px solid var(--border-soft)' }}
        >
          <div className="min-w-0">
            <p className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Share receipt
            </p>
            <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Image + caption for WhatsApp
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-xl inline-flex items-center justify-center shrink-0"
            style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          <div className="flex justify-center">
            <TransactionReceiptCard
              ref={cardRef}
              transaction={transaction}
              contactName={contactName}
              userName={userName}
              width={340}
            />
          </div>

          <div
            className="rounded-2xl px-3.5 py-3"
            style={{
              background: 'var(--bg-raised)',
              border: '1px solid var(--border-soft)',
            }}
          >
            <p
              className="text-[10px] font-bold uppercase tracking-[0.12em] mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              Message caption
            </p>
            <p
              className="text-xs leading-relaxed m-0 whitespace-pre-wrap"
              style={{ color: 'var(--text-secondary)' }}
            >
              {caption}
            </p>
          </div>
        </div>

        <div
          className="shrink-0 px-4 pt-3 space-y-2"
          style={{
            borderTop: '1px solid var(--border-soft)',
            background: 'var(--bg-surface)',
            paddingBottom: 'max(0.9rem, env(safe-area-inset-bottom))',
          }}
        >
          <button
            type="button"
            onClick={handleShare}
            disabled={!!busy}
            className="w-full h-12 rounded-2xl text-sm font-bold text-white inline-flex items-center justify-center gap-2 disabled:opacity-60"
            style={{
              background: 'var(--primary)',
              boxShadow: '0 10px 24px rgba(0,149,246,0.28)',
            }}
          >
            {busy === 'share' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
            Share receipt
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!!busy}
              className="h-11 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              style={{
                background: 'var(--bg-raised)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-soft)',
              }}
            >
              {busy === 'download' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              Save
            </button>
            <button
              type="button"
              onClick={handleCopyMessage}
              disabled={!!busy}
              className="h-11 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
              style={{
                background: 'var(--bg-raised)',
                color: 'var(--text-secondary)',
                border: '1px solid var(--border-soft)',
              }}
            >
              {busy === 'copy' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : copied ? (
                <Check className="w-4 h-4" style={{ color: 'var(--emerald)' }} />
              ) : (
                <Copy className="w-4 h-4" />
              )}
              {copied ? 'Copied' : 'Copy note'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
