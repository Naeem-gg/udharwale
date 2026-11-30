'use client';

import dynamic from 'next/dynamic';
import type { Contact } from './types';

function GiftLoadingShell() {
  return (
    <div className="flex flex-1 items-center justify-center" style={{ background: 'var(--bg-base)' }}>
      <p className="text-sm font-semibold" style={{ color: 'var(--text-muted)' }}>
        Loading…
      </p>
    </div>
  );
}

const GiftPoolView = dynamic(() => import('./GiftPoolView'), {
  ssr: false,
  loading: () => <GiftLoadingShell />,
});

type Props = {
  standalone?: boolean;
  contacts?: Contact[];
  userName?: string;
  onBack?: () => void;
};

export default function GiftPoolViewClient(props: Props) {
  return <GiftPoolView {...props} />;
}
