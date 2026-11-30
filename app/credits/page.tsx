import type { Metadata } from 'next';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Gift,
  HeartHandshake,
  Map,
  Scale,
  Share2,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import BrandMark from '@/app/components/BrandMark';
import CreatorCredit from '@/app/components/CreatorCredit';
import {
  SITE_CREATOR,
  SITE_HANDLE,
  SITE_NAME,
  SITE_URL,
  absoluteUrl,
} from '@/lib/seo';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const metadata: Metadata = {
  title: 'Credits & about',
  description: `What ${SITE_NAME} is, what it does, and who built it — ${SITE_CREATOR} (${SITE_HANDLE}).`,
  alternates: { canonical: absoluteUrl('/credits') },
  openGraph: {
    title: `Credits & about | ${SITE_NAME}`,
    description: `A personal khata for friends — made by ${SITE_CREATOR} (${SITE_HANDLE}).`,
    url: absoluteUrl('/credits'),
  },
};

const FEATURES = [
  {
    icon: Users,
    title: 'Friends ledger',
    body: 'Track money you gave and got with each friend. Balances stay clear without awkward notebooks.',
  },
  {
    icon: Share2,
    title: 'Shared chats',
    body: 'Share a live chat link so both sides can see the same record and settle without arguing.',
  },
  {
    icon: Map,
    title: 'Trip expenses',
    body: 'Log shared spend on a trip, then settle who owes whom when you’re home.',
  },
  {
    icon: Scale,
    title: 'Bill split',
    body: 'One dinner bill, fair shares, and the shortest path to pay each other back.',
  },
  {
    icon: Gift,
    title: 'Gift pools',
    body: 'Collect for a birthday, wedding, or farewell — see the goal and who’s put in what.',
  },
  {
    icon: HeartHandshake,
    title: 'Reminders & UPI',
    body: 'Nudge on WhatsApp, open UPI when you owe, and keep due dates where you can see them.',
  },
] as const;

export default function CreditsPage() {
  return (
    <main className="min-h-dvh" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-[42vh]"
        style={{
          background:
            'radial-gradient(ellipse 80% 60% at 50% -10%, color-mix(in srgb, var(--primary) 22%, transparent), transparent 70%)',
        }}
        aria-hidden
      />

      <div className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
        <header className="flex items-center justify-between gap-3 py-2">
          <Link
            href="/"
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'gap-1.5 px-2')}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Home
          </Link>
          <Link
            href="/dashboard"
            className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'px-2')}
          >
            Open app
          </Link>
        </header>

        <section className="flex flex-col items-center pt-8 pb-10 text-center">
          <BrandMark size={72} priority />
          <h1 className="font-branding mt-5 text-[2.35rem] leading-none tracking-tight">
            {SITE_NAME}
          </h1>
          <p className="mt-3 max-w-[18rem] text-sm font-semibold leading-snug" style={{ color: 'var(--text-secondary)' }}>
            A personal khata for friends, loans, trips, and shared bills — private and simple.
          </p>
          <CreatorCredit variant="hero" className="mt-4" />
        </section>

        <section
          className="rounded-3xl px-5 py-5"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
        >
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden />
            <h2 className="text-sm font-extrabold">What it is</h2>
          </div>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {SITE_NAME} helps you keep money between people honest and calm. You log gave and got,
            share a chat when both sides need the same picture, and use shared tools when a trip,
            dinner, or gift needs a group record — without turning friendship into a spreadsheet war.
          </p>
        </section>

        <section className="mt-8">
          <div className="mb-3 flex items-center gap-2 px-1">
            <Sparkles className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden />
            <h2 className="text-sm font-extrabold">What you can do</h2>
          </div>
          <ul className="space-y-2.5">
            {FEATURES.map(({ icon: Icon, title, body }) => (
              <li
                key={title}
                className="flex gap-3 rounded-2xl px-4 py-3.5"
                style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
              >
                <span
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: 'var(--accent)', color: 'var(--primary)' }}
                >
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold">{title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    {body}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section
          className="mt-8 rounded-3xl px-5 py-5"
          style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-soft)' }}
        >
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden />
            <h2 className="text-sm font-extrabold">How it’s built</h2>
          </div>
          <ul className="mt-3 space-y-2.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <li>
              <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                Your ledger, your account.
              </span>{' '}
              Friends and transactions stay scoped to you — not sold for ads.
            </li>
            <li>
              <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                Free to use for now.
              </span>{' '}
              Shared tools like bill split and gift pools also work as light shareable links.
            </li>
            <li>
              <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                Made for phones.
              </span>{' '}
              Install to the home screen for an app-like shell when you want it.
            </li>
          </ul>
        </section>

        <section
          className="mt-8 rounded-3xl px-5 py-6 text-center"
          style={{
            background:
              'linear-gradient(165deg, color-mix(in srgb, var(--primary) 14%, var(--bg-surface)) 0%, var(--bg-surface) 55%)',
            border: '1px solid color-mix(in srgb, var(--primary) 22%, var(--border-soft))',
          }}
        >
          <p className="text-[10px] font-bold uppercase tracking-[0.16em]" style={{ color: 'var(--primary)' }}>
            Made by
          </p>
          <p className="mt-2 text-xl font-extrabold tracking-tight">{SITE_CREATOR}</p>
          <p className="mt-1 text-sm font-bold" style={{ color: 'var(--primary)' }}>
            {SITE_HANDLE}
          </p>
          <p className="mx-auto mt-3 max-w-[16rem] text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Designed and built as a calm personal product for everyday money between people —
            not a bank, not a social network.
          </p>
        </section>

        <footer className="mt-10 space-y-4 pb-4 text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
          <div className="flex items-center justify-center gap-4">
            <Link href="/privacy-policy" className="font-semibold hover:opacity-80" style={{ color: 'var(--primary)' }}>
              Privacy
            </Link>
            <Link href="/terms-of-service" className="font-semibold hover:opacity-80" style={{ color: 'var(--primary)' }}>
              Terms
            </Link>
            <a
              href={SITE_URL}
              className="font-semibold hover:opacity-80"
              style={{ color: 'var(--primary)' }}
            >
              {SITE_NAME}
            </a>
          </div>
          <CreatorCredit withProduct />
          <p>© 2026 {SITE_NAME}</p>
        </footer>
      </div>
    </main>
  );
}
