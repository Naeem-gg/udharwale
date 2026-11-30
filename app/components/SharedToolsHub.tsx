'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { ArrowRight, Calculator, Gift, Map, Sparkles } from 'lucide-react';
import type { SharedTool } from '@/lib/dashboard-nav';
import PersonAvatar from './PersonAvatar';
import CreatorCredit from './CreatorCredit';

type Props = {
  userName?: string;
  userAvatarSeed?: string;
  onOpenAccount?: () => void;
  onOpenTool: (tool: SharedTool) => void;
};

const TOOLS: {
  id: SharedTool;
  title: string;
  blurb: string;
  meta: string;
  icon: typeof Map;
  accent: string;
  soft: string;
}[] = [
  {
    id: 'trips',
    title: 'Trip expenses',
    blurb: 'Track shared spend on a trip, then settle who owes whom.',
    meta: 'Multi-day · many bills',
    icon: Map,
    accent: '#0095f6',
    soft: 'rgba(15,118,110,0.12)',
  },
  {
    id: 'split',
    title: 'Bill split',
    blurb: 'One dinner bill, who paid what, and the shortest paybacks.',
    meta: 'Quick · shareable',
    icon: Calculator,
    accent: '#f58529',
    soft: 'rgba(180,83,9,0.12)',
  },
  {
    id: 'gift',
    title: 'Gift pool',
    blurb: 'Collect for a birthday, wedding, or farewell — see the goal and who’s in.',
    meta: 'Contribute · shareable',
    icon: Gift,
    accent: '#ed4956',
    soft: 'rgba(190,24,93,0.12)',
  },
];

export default function SharedToolsHub({ onOpenAccount, onOpenTool, userName = 'You', userAvatarSeed }: Props) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden" style={{ background: 'var(--bg-base)' }}>
      <header
        className="flex shrink-0 items-center justify-between gap-3 px-4 pb-3 pt-3"
        style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-soft)' }}
      >
        <div className="flex min-w-0 items-center gap-3">
          {onOpenAccount ? (
            <button
              type="button"
              onClick={onOpenAccount}
              className="shrink-0 rounded-full"
              aria-label="Open account"
            >
              <PersonAvatar name={userName} seed={userAvatarSeed || userName || 'you'} size="md" />
            </button>
          ) : null}
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Shared
            </h1>
            <p className="truncate text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Trips, bill splits, and more
            </p>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <p className="mb-3 text-sm font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Pick a tool. New shared features will land here too.
        </p>

        <div className="space-y-3">
          {TOOLS.map((tool, index) => {
            const Icon = tool.icon;
            return (
              <motion.button
                key={tool.id}
                type="button"
                onClick={() => onOpenTool(tool.id)}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.06, duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                className="flex w-full items-start gap-3 rounded-2xl p-4 text-left"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
              >
                <span
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                  style={{ background: tool.soft, color: tool.accent }}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-base font-extrabold" style={{ color: 'var(--text-primary)' }}>
                      {tool.title}
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0" style={{ color: 'var(--text-faint)' }} />
                  </span>
                  <span className="mt-0.5 block text-sm leading-snug" style={{ color: 'var(--text-secondary)' }}>
                    {tool.blurb}
                  </span>
                  <span
                    className="mt-2 inline-flex rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide"
                    style={{ background: tool.soft, color: tool.accent }}
                  >
                    {tool.meta}
                  </span>
                </span>
              </motion.button>
            );
          })}

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2, duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-2xl border border-dashed px-4 py-4"
            style={{ borderColor: 'var(--border-soft)', background: 'transparent' }}
          >
            <div className="flex items-start gap-3">
              <span
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl"
                style={{ background: 'var(--bg-raised)', color: 'var(--text-muted)' }}
              >
                <Sparkles className="h-5 w-5" />
              </span>
              <div>
                <p className="text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>
                  More coming
                </p>
                <p className="mt-0.5 text-sm leading-snug" style={{ color: 'var(--text-muted)' }}>
                  House shares, subscriptions, and other everyday shared tools will land here next.
                </p>
              </div>
            </div>
          </motion.div>
        </div>

        <CreatorCredit withProduct className="mt-8 pb-2" />
      </div>
    </div>
  );
}
